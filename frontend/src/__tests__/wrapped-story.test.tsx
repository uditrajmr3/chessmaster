import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import Story from "@/components/wrapped/Story";
import { visibleSlides } from "@/components/wrapped/slides/visible";
import { generateMetadata } from "@/app/(public)/[locale]/wrapped/[platform]/[username]/page";
import type { WrappedPayload, WrappedRecord } from "@/lib/wrapped/types";

const FEN = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3";

function payload(over: Partial<WrappedPayload> = {}): WrappedPayload {
  return {
    v: 1, platform: "lichess", username: "alice", year: 2026, tz: "Asia/Kolkata",
    totals: { games: 120, wins: 60, losses: 50, draws: 10, perDay: 0.3 },
    peak: { timeClass: "blitz", rating: 1800, date: "2026-05-01" },
    streak: 7,
    openings: {
      white: { name: "Italian Game", games: 30, winPct: 55 },
      black: { name: "Sicilian Defense", games: 25, winPct: 48 },
    },
    clock: { band: "midnight", afterMidnightPct: 22, bestHour: 23 },
    bestWin: {
      opponent: "bob", opponentRating: 2000, ratingGap: 200, gameRef: "abc",
      finalFen: FEN, date: "2026-03-03",
    },
    nemesis: { opponent: "carl", losses: 5 },
    persona: { band: "midnight", style: "sacrificer" },
    move: null,
    ...over,
  };
}
const rec = (p: WrappedPayload): WrappedRecord => ({
  payload: p, status: "stats_only", updated_at: "2026-12-01T00:00:00Z",
});

describe("visibleSlides", () => {
  it("drops slides per the spec rules", () => {
    expect(visibleSlides(payload())).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const thin = payload({
      totals: { games: 10, wins: 4, losses: 5, draws: 1, perDay: 0.1 },
      clock: null, persona: null,
    });
    const s = visibleSlides(thin);
    for (const dropped of [4, 6, 8]) expect(s).not.toContain(dropped);
    expect(s).toContain(9);
    expect(visibleSlides(payload({ totals: { games: 50, wins: 0, losses: 50, draws: 0, perDay: 1 }, bestWin: null })))
      .not.toContain(5);
    expect(visibleSlides(payload({ nemesis: null }))).not.toContain(6);
    // A colour under 5 games hides only that half of slide 3.
    const noBlack = payload({ openings: { white: payload().openings.white, black: null } });
    expect(visibleSlides(noBlack)).toContain(3);
    expect(visibleSlides(payload({ openings: { white: null, black: null } }))).not.toContain(3);
  });
});

describe("Story", () => {
  it("navigates with the arrow keys and reports slide views", () => {
    const onSlideView = jest.fn();
    render(<Story record={rec(payload())} platform="lichess" username="alice" onSlideView={onSlideView} />);
    expect(onSlideView).toHaveBeenLastCalledWith(1);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(onSlideView).toHaveBeenLastCalledWith(2);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(onSlideView).toHaveBeenLastCalledWith(3);
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(onSlideView).toHaveBeenLastCalledWith(2);
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(onSlideView).toHaveBeenLastCalledWith(1);
  });

  it("slide 7 falls back to the best-win board, with an engine overlay while hunting", () => {
    const p = payload();
    const { rerender } = render(
      <Story record={rec(p)} platform="lichess" username="alice" initialSlide={7}
        engineRunning progress={{ games: 100, engineDone: 3, engineTotal: 12 }} />,
    );
    expect(screen.getByText("Hunting for your boldest sacrifice… 3/12")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /chess position/i })).toBeInTheDocument();
    rerender(<Story record={rec(p)} platform="lichess" username="alice" initialSlide={7} />);
    expect(screen.queryByText(/Hunting/)).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: /chess position/i })).toBeInTheDocument();
    expect(screen.getByText(/Your best win ended like this/)).toBeInTheDocument();
  });

  it("speaks in the second person", () => {
    render(<Story record={rec(payload())} platform="lichess" username="alice" />);
    expect(screen.getByText(/You played/)).toBeInTheDocument();
    expect(screen.getByText(/@alice · ChessInt Wrapped 2026/)).toBeInTheDocument();
  });
});

describe("Story navigation and loading", () => {
  it("shows the Lichess wait estimate only when etaSeconds is given", () => {
    const { rerender } = render(
      <Story platform="lichess" username="alice" progress={{ games: 10, engineDone: 0, engineTotal: 0, etaSeconds: 130 }} />,
    );
    expect(screen.getByText("About 3 min left")).toBeInTheDocument();
    rerender(<Story platform="lichess" username="alice" progress={{ games: 10, engineDone: 0, engineTotal: 0, etaSeconds: 20 }} />);
    expect(screen.getByText("Less than a minute left")).toBeInTheDocument();
    rerender(<Story platform="lichess" username="alice" progress={{ games: 10, engineDone: 0, engineTotal: 0 }} />);
    expect(screen.queryByText(/min left|Less than a minute/)).not.toBeInTheDocument();
  });

  function rectOf(el: HTMLElement) {
    el.getBoundingClientRect = () => ({ left: 0, width: 200, right: 200, top: 0, bottom: 400, height: 400, x: 0, y: 0, toJSON() {} }) as DOMRect;
  }

  it("clicking the right half advances, the left half goes back, and links do not navigate", () => {
    const onSlideView = jest.fn();
    render(<Story record={rec(payload())} platform="lichess" username="alice" onSlideView={onSlideView} shareSlot={<a href="#x">dl</a>} />);
    const body = screen.getByRole("group", { name: /Slide/ });
    rectOf(body);
    fireEvent.click(body, { clientX: 150 });
    expect(onSlideView).toHaveBeenLastCalledWith(2);
    fireEvent.click(body, { clientX: 20 });
    expect(onSlideView).toHaveBeenLastCalledWith(1);
    const calls = onSlideView.mock.calls.length;
    const link = document.createElement("a");
    link.href = "#y";
    body.appendChild(link);
    fireEvent.click(link, { clientX: 150 });
    expect(onSlideView.mock.calls.length).toBe(calls);
  });

  it("ignores the click that ends a scroll gesture", () => {
    const onSlideView = jest.fn();
    render(<Story record={rec(payload())} platform="lichess" username="alice" onSlideView={onSlideView} />);
    const body = screen.getByRole("group", { name: /Slide/ });
    rectOf(body);
    fireEvent.touchStart(body, { touches: [{ clientX: 150, clientY: 300 }] });
    fireEvent.touchEnd(body, { changedTouches: [{ clientX: 150, clientY: 200 }] });
    fireEvent.click(body, { clientX: 150 });
    expect(onSlideView).toHaveBeenLastCalledWith(1);
  });

  it("removes the keydown listener on unmount", () => {
    const add = jest.spyOn(window, "addEventListener");
    const remove = jest.spyOn(window, "removeEventListener");
    const { unmount } = render(<Story record={rec(payload())} platform="lichess" username="alice" />);
    const added = add.mock.calls.filter((c) => c[0] === "keydown").map((c) => c[1]);
    expect(added.length).toBeGreaterThan(0);
    unmount();
    const removed = remove.mock.calls.filter((c) => c[0] === "keydown").map((c) => c[1]);
    for (const fn of added) expect(removed).toContain(fn);
    add.mockRestore(); remove.mockRestore();
  });
});

describe("per-user page metadata", () => {
  it("is noindex, follow", async () => {
    const md = await generateMetadata({
      params: Promise.resolve({ locale: "en", platform: "lichess", username: "alice" }),
    });
    expect(md.robots).toEqual({ index: false, follow: true });
  });
});
