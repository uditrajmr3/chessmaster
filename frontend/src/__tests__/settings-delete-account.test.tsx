import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

const mockReplace = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock("next-intl", () => ({ useTranslations: () => (k: string) => k }));
jest.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { email: "a@b.com", has_own_api_key: false }, refresh: jest.fn() }),
}));
jest.mock("@/lib/pendingPlatform", () => ({ readPendingPlatform: () => null }));
jest.mock("@/components/insight/ShowNumbers", () => ({ useShowNumbers: () => [false, jest.fn()] }));
jest.mock("@/lib/api", () => ({ api: { deleteAccount: jest.fn(), updateMe: jest.fn() } }));

import SettingsPage from "@/app/(app)/settings/page";
import { api } from "@/lib/api";

const del = api.deleteAccount as jest.Mock;

beforeEach(() => jest.clearAllMocks());

test("confirms with password then redirects to landing", async () => {
  del.mockResolvedValue(undefined);
  render(<SettingsPage />);
  fireEvent.click(screen.getByText("deleteButton"));
  const confirm = screen.getByText("deleteConfirm");
  expect(confirm).toBeDisabled();
  fireEvent.change(screen.getByLabelText("deletePasswordLabel"), { target: { value: "pw" } });
  fireEvent.click(confirm);
  await waitFor(() => expect(del).toHaveBeenCalledWith("pw"));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/"));
});

test("shows error and does not redirect on failure", async () => {
  del.mockRejectedValue(new Error("Incorrect password."));
  render(<SettingsPage />);
  fireEvent.click(screen.getByText("deleteButton"));
  fireEvent.change(screen.getByLabelText("deletePasswordLabel"), { target: { value: "bad" } });
  fireEvent.click(screen.getByText("deleteConfirm"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect password.");
  expect(mockReplace).not.toHaveBeenCalled();
});
