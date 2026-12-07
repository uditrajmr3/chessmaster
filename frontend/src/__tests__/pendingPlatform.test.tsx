/**
 * Quick-scan pending handle: owned by the signup email, expires, and is not retried after a rejection.
 * Uses the real AuthProvider + Settings page with a mocked api.
 */
import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

const mockGetMe = jest.fn();
const mockUpdateMe = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => "/settings",
}));

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

jest.mock("@/lib/api", () => ({
  API_BASE: "http://localhost:8000/api",
  AuthError: class AuthError extends Error {},
  api: {
    getMe: (...a: unknown[]) => mockGetMe(...a),
    updateMe: (...a: unknown[]) => mockUpdateMe(...a),
    startSync: jest.fn(),
  },
}));

jest.mock("@/lib/analyze", () => ({ runAnalysis: jest.fn() }));
jest.mock("@/lib/useDataRefresh", () => ({ emitDataRefresh: jest.fn() }));

import { AuthProvider, useAuth } from "@/lib/auth";
import SettingsPage from "@/app/(app)/settings/page";
import {
  PENDING_PLATFORM_TTL_MS,
  readPendingPlatform,
  savePendingPlatform,
} from "@/lib/pendingPlatform";

const KEY = "chessint_pending_platform";

const user = {
  id: "u1",
  email: "Owner@Example.com",
  is_verified: true,
  is_active: true,
  lichess_username: null,
  chesscom_username: null,
  has_own_api_key: false,
  is_premium: false,
  premium_active: false,
};

function Probe() {
  const { loading, refresh } = useAuth();
  return (
    <div>
      <span>{loading ? "loading" : "ready"}</span>
      <button onClick={() => refresh()}>refresh</button>
    </div>
  );
}

function renderApp() {
  return render(
    <AuthProvider>
      <Probe />
      <SettingsPage />
    </AuthProvider>
  );
}

const stored = () => window.localStorage.getItem(KEY);

describe("pending quick-scan platform", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    mockGetMe.mockResolvedValue(user);
  });

  it("save lowercases and trims the email, and ignores an empty email", () => {
    savePendingPlatform("lichess", " Magnus ", "  Owner@Example.COM ");
    expect(JSON.parse(stored()!)).toMatchObject({
      platform: "lichess",
      username: "Magnus",
      email: "owner@example.com",
    });
    window.localStorage.clear();
    savePendingPlatform("lichess", "Magnus", "  ");
    expect(stored()).toBeNull();
  });

  it("email mismatch: no updateMe, no prefill, entry left for its owner", async () => {
    savePendingPlatform("lichess", "Magnus", "someone-else@example.com");
    renderApp();
    await waitFor(() => expect(screen.getByText("ready")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByLabelText(/email address/i)).toHaveValue("Owner@Example.com"));
    expect(mockUpdateMe).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/lichess username/i)).toHaveValue("");
    expect(stored()).not.toBeNull();
  });

  it("expired entry: no updateMe and entry removed", async () => {
    savePendingPlatform("lichess", "Magnus", "owner@example.com");
    const entry = JSON.parse(stored()!);
    entry.savedAt = Date.now() - PENDING_PLATFORM_TTL_MS - 1000;
    window.localStorage.setItem(KEY, JSON.stringify(entry));
    renderApp();
    await waitFor(() => expect(screen.getByText("ready")).toBeInTheDocument());
    expect(mockUpdateMe).not.toHaveBeenCalled();
    expect(stored()).toBeNull();
  });

  it("legacy entry without email is removed", async () => {
    window.localStorage.setItem(KEY, JSON.stringify({ platform: "lichess", username: "Magnus" }));
    renderApp();
    await waitFor(() => expect(screen.getByText("ready")).toBeInTheDocument());
    expect(mockUpdateMe).not.toHaveBeenCalled();
    expect(stored()).toBeNull();
    expect(readPendingPlatform("owner@example.com")).toBeNull();
  });

  it("matching email: updateMe called once and entry cleared", async () => {
    savePendingPlatform("lichess", "Magnus", "owner@example.com");
    mockUpdateMe.mockResolvedValue({ ...user, lichess_username: "Magnus" });
    renderApp();
    await waitFor(() => expect(screen.getByText("ready")).toBeInTheDocument());
    expect(mockUpdateMe).toHaveBeenCalledTimes(1);
    expect(mockUpdateMe).toHaveBeenCalledWith({ lichess_username: "Magnus" });
    expect(stored()).toBeNull();
  });

  it("updateMe rejects: entry marked attempted, no re-PATCH on next refresh, settings still prefills", async () => {
    savePendingPlatform("chesscom", "Hikaru", "owner@example.com");
    mockUpdateMe.mockRejectedValue(new Error("rejected"));
    renderApp();
    await waitFor(() => expect(screen.getByText("ready")).toBeInTheDocument());
    expect(mockUpdateMe).toHaveBeenCalledTimes(1);
    expect(JSON.parse(stored()!).attempted).toBe(true);
    await waitFor(() => expect(screen.getByLabelText(/chess\.com username/i)).toHaveValue("Hikaru"));

    screen.getByText("refresh").click();
    await waitFor(() => expect(mockGetMe).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByText("ready")).toBeInTheDocument());
    expect(mockUpdateMe).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByLabelText(/chess\.com username/i)).toHaveValue("Hikaru"));
  });

  it("already linked platform: entry cleared without updateMe", async () => {
    savePendingPlatform("lichess", "Magnus", "owner@example.com");
    mockGetMe.mockResolvedValue({ ...user, lichess_username: "Existing" });
    renderApp();
    await waitFor(() => expect(screen.getByText("ready")).toBeInTheDocument());
    expect(mockUpdateMe).not.toHaveBeenCalled();
    expect(stored()).toBeNull();
  });
});
