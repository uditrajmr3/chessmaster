/** @jest-environment jsdom */
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderHook, waitFor } from "@testing-library/react";
import { Chess } from "chess.js";
import { Engine } from "@/lib/engine";
import {
  applyBook,
  bookPlies,
  hashPosition,
  loadOpeningBook,
  positionKey,
  withBook,
} from "@/lib/openingBook";
import { badgePosition, BADGE_SIZE } from "@/lib/moveBadge";
import { greatCandidates, type ReviewLabel } from "@/lib/greatMoves";
import { useGreatMoves } from "@/lib/useGreatMoves";
import type { GameDetail, MoveAnalysis } from "@/lib/types";

jest.mock("@/lib/engine", () => ({ Engine: jest.fn() }));
jest.mock("@/lib/analyze", () => ({ isAnalysisRunning: jest.fn(() => false) }));

/** Rows for a game, with only the fields bookPlies reads. */
function game(sans: string[], start?: string) {
  const board = start ? new Chess(start) : new Chess();
  return sans.map((s) => {
    const row = { fen_before: board.fen(), move_san: s };
    board.move(s);
    return row;
  });
}
function bookOf(...lines: string[][]): Set<string> {
  const out = new Set<string>();
  for (const line of lines) {
    const board = new Chess();
    for (const s of line) {
      board.move(s);
      out.add(hashPosition(positionKey(board.fen())));
    }
  }
  return out;
}

const DATA = readFileSync(path.join(__dirname, "../../public/data/opening-book-v1.txt"), "utf8");

describe("opening book data", () => {
  it("pins the hash shared with the build script", () => {
    expect(positionKey(new Chess().fen())).toBe("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq");
    expect(hashPosition("")).toBe("ztntfp5h");
    expect(hashPosition(positionKey(new Chess().fen()))).toBe("s9umv7ct");
  });

  it("is sorted, unique and has the 1.e4 position", () => {
    const hashes = DATA.split(" ");
    expect(hashes).toHaveLength(7981);
    expect(new Set(hashes).size).toBe(7981);
    expect([...hashes].sort()).toEqual(hashes);
    expect(bookPlies(game(["e4"]), new Set(hashes))).toBe(1);
  });
});

describe("bookPlies", () => {
  const book = bookOf(["d4", "Nf6", "c4", "e6"], ["c4"], ["c4", "Nf6"]);

  it("counts from the standard start and stops where the game leaves the book", () => {
    expect(bookPlies(game(["d4", "Nf6", "c4", "e6"]), book)).toBe(4);
    expect(bookPlies(game(["d4", "Nf6", "h4", "e6"]), book)).toBe(2);
    expect(bookPlies([], book)).toBe(0);
  });

  it("is 0 for a game that does not start from the standard position", () => {
    const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPP1/RNBQKBNR w KQkq - 0 1";
    expect(bookPlies(game(["d4"], start), book)).toBe(0);
  });

  it("follows a transposition", () => {
    expect(bookPlies(game(["c4", "Nf6", "d4", "e6"]), book)).toBe(4);
  });
});

describe("applyBook", () => {
  it("replaces best, excellent and good inside the book only", () => {
    const labels: ReviewLabel[] = ["best", "excellent", "good", null, "best"];
    expect(applyBook(labels, 4)).toEqual(["book", "book", "book", null, "best"]);
  });

  it("leaves errors and brilliant alone", () => {
    const labels: ReviewLabel[] = ["inaccuracy", "miss", "mistake", "blunder", "brilliant"];
    expect(applyBook(labels, 5)).toEqual(labels);
  });
});

describe("withBook", () => {
  const moves = game(["e4"]);
  const labels: ReviewLabel[] = ["best"];

  it("leaves the labels as they are while loading or after a failed load", () => {
    expect(withBook(labels, moves, undefined)).toBe(labels);
    expect(withBook(labels, moves, null)).toBe(labels);
    expect(withBook(labels, moves, bookOf(["e4"]))).toEqual(["book"]);
  });
});

describe("loading", () => {
  const realFetch = global.fetch;
  afterAll(() => {
    global.fetch = realFetch;
  });

  it("resolves null on failure, retries next time, then loads once", async () => {
    const fetchMock = jest.fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ ok: false, text: async () => "<html>" })
      .mockResolvedValue({ ok: true, text: async () => "a b" });
    global.fetch = fetchMock;
    expect(await loadOpeningBook()).toBeNull();
    expect(await loadOpeningBook()).toBeNull();
    expect(await loadOpeningBook()).toEqual(new Set(["a", "b"]));
    await loadOpeningBook();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe("great search and the book", () => {
  const fen = new Chess().fen();
  const move: MoveAnalysis = {
    move_number: 1, is_player_move: true, fen_before: fen, move_uci: "e2e4", move_san: "e4",
    eval_before: 50, eval_after: 50, best_move_uci: "e2e4", best_move_san: "e4",
    centipawn_loss: 0, classification: "best", game_phase: "opening",
    time_remaining: null, tactical_motifs: null,
  };
  const g = { id: "book-wait", moves: [move] } as GameDetail;
  const labels: ReviewLabel[] = ["best"];

  it("never picks a book move", () => {
    expect(greatCandidates([move], labels)).toEqual([0]);
    expect(greatCandidates([move], applyBook(labels, 1))).toEqual([]);
  });

  it("waits until the book has settled, then starts once", async () => {
    window.localStorage.clear();
    const EngineMock = Engine as unknown as jest.Mock;
    EngineMock.mockImplementation(() => ({
      init: jest.fn(async () => {}),
      quit: jest.fn(),
      analyseExcluding: jest.fn(async () => ({ scoreCp: -300, bestMoveUci: null })),
    }));
    const hook = renderHook(({ ready }) => useGreatMoves(g, labels, ready), { initialProps: { ready: false } });
    expect(EngineMock).not.toHaveBeenCalled();
    hook.rerender({ ready: true });
    await waitFor(() => expect(hook.result.current).toEqual(["great"]));
    expect(EngineMock).toHaveBeenCalledTimes(1);
  });
});

describe("badgePosition", () => {
  const right = (col: number) => (col + 1) * 12.5 - BADGE_SIZE - 0.3;

  it.each([
    ["a8", "white", 0, 0],
    ["h8", "white", 7, 0],
    ["h1", "white", 7, 7],
    ["a8", "black", 7, 7],
    ["h8", "black", 0, 7],
    ["h1", "black", 0, 0],
  ] as const)("%s seen as %s is column %i, row %i", (square, orientation, col, row) => {
    const p = badgePosition(square, orientation);
    expect(p.left).toBeCloseTo(right(col));
    expect(p.top).toBeCloseTo(row * 12.5 + 0.3);
  });

  it("stays on the board and off the piece's centre", () => {
    expect(badgePosition("h8", "white").left + BADGE_SIZE).toBeLessThanOrEqual(100);
    expect(BADGE_SIZE + 0.3).toBeLessThan(6.25);
  });
});
