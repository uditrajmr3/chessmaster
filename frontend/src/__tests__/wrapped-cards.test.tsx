import React from "react";
import { render, screen, waitFor, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import Card from "@/components/wrapped/Card";
import ShareCards from "@/components/wrapped/ShareCards";
import { visibleSlides } from "@/components/wrapped/slides/visible";
import { CARD_COLORS, cardFilename, downloadAll, downloadCard } from "@/lib/wrapped/cards";
import { track } from "@/lib/wrapped/analytics";
import type { WrappedPayload, WrappedRecord } from "@/lib/wrapped/types";

const mockToBlob = jest.fn();
jest.mock("html-to-image", () => ({ toBlob: (...a: unknown[]) => mockToBlob(...a) }));

const FEN = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3";
const payload: WrappedPayload = {
  v: 1, platform: "lichess", username: "alice", year: 2026, tz: "Asia/Kolkata",
  totals: { games: 120, wins: 60, losses: 50, draws: 10, perDay: 0.3 },
  peak: { timeClass: "blitz", rating: 1800, date: "2026-05-01" },
  streak: 7,
  openings: {
    white: { name: "Italian Game", games: 30, winPct: 55 },
    black: { name: "Sicilian Defense", games: 25, winPct: 48 },
  },
  clock: { band: "midnight", afterMidnightPct: 22, bestHour: 23 },
  bestWin: { opponent: "bob", opponentRating: 2000, ratingGap: 200, gameRef: "abc", finalFen: FEN, date: "2026-03-03" },
  nemesis: { opponent: "carl", losses: 5 },
  persona: { band: "midnight", style: "sacrificer" },
  move: null,
};
const record: WrappedRecord = { payload, status: "stats_only", updated_at: "2026-12-01T00:00:00Z" };

function setEnv(opts: { canShare?: (d: unknown) => boolean; share?: jest.Mock; fine: boolean }) {
  Object.defineProperty(navigator, "canShare", { configurable: true, value: opts.canShare });
  Object.defineProperty(navigator, "share", { configurable: true, value: opts.share });
  window.matchMedia = jest.fn().mockReturnValue({ matches: opts.fine }) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  mockToBlob.mockReset().mockResolvedValue(new Blob(["x"], { type: "image/png" }));
  URL.createObjectURL = jest.fn(() => "blob:x");
  URL.revokeObjectURL = jest.fn();
  document.body.innerHTML = "";
  Object.defineProperty(document, "fonts", { configurable: true, value: { ready: Promise.resolve() } });
});

describe("Card", () => {
  it("renders each visible slide with a distinct colour and the footer", () => {
    const seen = new Set<string>();
    for (const id of visibleSlides(payload)) {
      const { container, unmount } = render(<Card slide={id} record={record} />);
      const el = container.firstElementChild as HTMLElement;
      expect(el.style.width).toBe("1080px");
      expect(el.style.height).toBe("1920px");
      expect(el.textContent).toContain("chessmaster.cyou/wrapped");
      expect(el.textContent).toContain("@vaani.checkmate");
      seen.add(el.style.backgroundColor);
      unmount();
    }
    expect(seen.size).toBe(visibleSlides(payload).length);
    expect(new Set(CARD_COLORS).size).toBe(CARD_COLORS.length);
  });
});

describe("Card date", () => {
  it("formats the peak date, not the raw ISO string", () => {
    const { container } = render(<Card slide={2} record={record} />);
    expect(container.textContent).not.toContain("2026-05-01");
    expect(container.textContent).toMatch(/May/);
  });
});

describe("track", () => {
  it("is a no-op without consent and fires with it", () => {
    const gtag = jest.fn();
    (window as unknown as { gtag: unknown }).gtag = gtag;
    document.cookie = "ci_consent=; Max-Age=0; Path=/";
    track("wrapped_start");
    expect(gtag).not.toHaveBeenCalled();
    document.cookie = "ci_consent=accepted; Path=/";
    track("wrapped_card_download", { slide: 3, method: "share" });
    expect(gtag).toHaveBeenCalledWith("event", "wrapped_card_download", { slide: 3, method: "share" });
    document.cookie = "ci_consent=; Max-Age=0; Path=/";
    delete (window as unknown as { gtag?: unknown }).gtag;
  });
});

describe("downloadCard", () => {
  const node = () => document.createElement("div");

  it("passes pixelRatio 1 and names the file wrapped-<user>-<slide>.png", async () => {
    setEnv({ fine: true });
    const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const name = cardFilename("alice", 3);
    expect(name).toBe("wrapped-alice-3.png");
    await downloadCard(node(), name);
    expect(mockToBlob).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ pixelRatio: 1 }));
    const a = click.mock.instances[0] as unknown as HTMLAnchorElement;
    expect(a.download).toBe("wrapped-alice-3.png");
    click.mockRestore();
  });

  it("shares the file when canShare accepts it", async () => {
    const share = jest.fn().mockResolvedValue(undefined);
    setEnv({ canShare: () => true, share, fine: true });
    expect(await downloadCard(node(), "wrapped-a-1.png")).toBe("shared");
    expect((share.mock.calls[0][0].files[0] as File).name).toBe("wrapped-a-1.png");
  });

  it("downloads on a pointer:fine device without share support", async () => {
    setEnv({ fine: true });
    const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    expect(await downloadCard(node(), "a.png")).toBe("downloaded");
    click.mockRestore();
  });

  it("shows the long-press overlay on touch devices, never an anchor download", async () => {
    setEnv({ fine: false });
    const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    expect(await downloadCard(node(), "a.png", { hint: "Long-press to save", close: "Close" })).toBe("image-shown");
    expect(click).not.toHaveBeenCalled();
    expect(document.body.querySelector("img")).not.toBeNull();
    expect(document.body.textContent).toContain("Long-press to save");
    (document.body.querySelector("button") as HTMLButtonElement).click();
    expect(document.body.querySelector("img")).toBeNull();
    click.mockRestore();
  });

  it("stops on share-sheet cancel without falling through", async () => {
    const share = jest.fn().mockRejectedValue(Object.assign(new Error("x"), { name: "AbortError" }));
    setEnv({ canShare: () => true, share, fine: false });
    expect(await downloadCard(node(), "a.png")).toBe("cancelled");
    expect(document.body.querySelector("img")).toBeNull();
  });

  it("downloadAll shares all files in one call on touch, and stops sequence on cancel", async () => {
    const share = jest.fn().mockResolvedValue(undefined);
    setEnv({ canShare: () => true, share, fine: false });
    const items = [1, 2, 3].map((s) => ({ node: node(), filename: `w-${s}.png`, slide: s }));
    const res = await downloadAll(items);
    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0][0].files).toHaveLength(3);
    expect(res.map((r) => r.result)).toEqual(["shared", "shared", "shared"]);

    const cancel = jest.fn().mockRejectedValue(Object.assign(new Error("x"), { name: "AbortError" }));
    setEnv({ canShare: () => true, share: cancel, fine: false });
    const res2 = await downloadAll(items);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(res2.map((r) => r.result)).toEqual(["cancelled", "cancelled", "cancelled"]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});

describe("save fallbacks, overlay and pre-render", () => {
  const node = () => document.createElement("div");
  const notAllowed = () => Object.assign(new Error("x"), { name: "NotAllowedError" });

  it("sanitises the username in filenames", () => {
    expect(cardFilename("a/b..c d", 2)).toBe("wrapped-abc d-2.png".replace(" ", ""));
  });

  it("NotAllowedError falls back to the overlay on touch and a download on desktop", async () => {
    setEnv({ canShare: () => true, share: jest.fn().mockRejectedValue(notAllowed()), fine: false });
    expect(await downloadCard(node(), "w-1.png")).toBe("image-shown");
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    document.body.innerHTML = "";
    const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    setEnv({ canShare: () => true, share: jest.fn().mockRejectedValue(notAllowed()), fine: true });
    expect(await downloadCard(node(), "w-1.png")).toBe("downloaded");
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  it("downloadAll on touch without multi-file share shows exactly one overlay with every image", async () => {
    setEnv({ canShare: (d) => (d as { files: File[] }).files.length === 1, share: jest.fn(), fine: false });
    const items = [1, 2, 3].map((n) => ({ node: node(), filename: `w-${n}.png`, slide: n }));
    const res = await downloadAll(items, { hint: "h", close: "Close", hintAll: "Long-press each card to save" });
    expect(res.map((r) => r.result)).toEqual(["image-shown", "image-shown", "image-shown"]);
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(document.querySelectorAll("img")).toHaveLength(3);
    expect(document.body.textContent).toContain("Long-press each card to save");
  });

  it("overlay is a modal dialog; Escape closes it, revokes URLs, restores overflow and focus", async () => {
    setEnv({ fine: false });
    fireEvent.keyDown(document, { key: "Escape" }); // close any stale overlay from earlier tests
    const trigger = document.createElement("button");
    document.body.appendChild(trigger);
    trigger.focus();
    document.body.style.overflow = "auto";
    await downloadCard(node(), "w-4.png", { hint: "h", close: "Close", label: "Cards", alt: (n) => `Wrapped card ${n}` });
    const dlg = document.querySelector('[role="dialog"]')!;
    expect(dlg.getAttribute("aria-modal")).toBe("true");
    expect(dlg.getAttribute("aria-label")).toBe("Cards");
    expect(dlg.querySelector("img")!.getAttribute("alt")).toBe("Wrapped card 4");
    expect(document.activeElement).toBe(dlg.querySelector("button"));
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:x");
    expect(document.body.style.overflow).toBe("auto");
    expect(document.activeElement).toBe(trigger);
    document.body.style.overflow = "";
  });

  it("awaits document.fonts.ready before rendering", async () => {
    let release!: () => void;
    Object.defineProperty(document, "fonts", { configurable: true, value: { ready: new Promise<void>((r) => { release = r; }) } });
    setEnv({ fine: true });
    const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const p = downloadCard(node(), "a.png");
    await new Promise((r) => setTimeout(r, 20));
    expect(mockToBlob).not.toHaveBeenCalled();
    release();
    await p;
    expect(mockToBlob).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  it("ShareCards pre-renders, then shares from the cache synchronously on tap", async () => {
    const share = jest.fn().mockResolvedValue(undefined);
    setEnv({ canShare: () => true, share, fine: false });
    const rec = { ...record, updated_at: "2026-12-02T00:00:00Z" };
    render(<ShareCards record={rec} platform="lichess" username="alice" />);
    const n = visibleSlides(payload).filter((x) => x !== 9).length;
    await waitFor(() => expect(screen.getByText("downloadAll")).toBeInTheDocument());
    expect(mockToBlob).toHaveBeenCalledTimes(n);
    mockToBlob.mockClear();
    act(() => { fireEvent.click(screen.getByText("downloadAll")); });
    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0][0].files).toHaveLength(n);
    act(() => { fireEvent.click(screen.getAllByLabelText("downloadOne")[0]); });
    expect(share).toHaveBeenCalledTimes(2);
    expect(mockToBlob).not.toHaveBeenCalled();
  });
});
