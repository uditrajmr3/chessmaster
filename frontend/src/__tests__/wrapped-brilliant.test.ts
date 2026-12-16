/** @jest-environment node */
import { readFileSync } from "fs";
import { join } from "path";
import { Chess } from "chess.js";
import {
  findCandidates, pickMoveOfYear, fallbackFromBestWin,
  type Candidate,
} from "@/lib/wrapped/brilliant";
import type { GameRecord } from "@/lib/wrapped/fetch";
import { YEAR_START_MS } from "@/lib/wrapped/constants";

let seq = 0;
function pgnOf(sans: string[]): string {
  const c = new Chess();
  for (const s of sans) c.move(s);
  return c.pgn();
}
function g(sans: string[] | null, p: Partial<GameRecord> = {}): GameRecord {
  seq += 1;
  return {
    ref: `https://www.chess.com/game/live/${seq}`, url: `https://www.chess.com/game/live/${seq}`,
    endMs: YEAR_START_MS + 86_400_000 * 5 + seq * 60_000,
    timeClass: "blitz", rated: true, color: "white", result: "win", byMate: false,
    plies: sans ? sans.length : 40, userRating: 1500, oppName: `opp${seq}`, oppRating: 1500, opening: null,
    ...(sans ? { pgn: pgnOf(sans) } : {}),
    ...p,
  };
}

// White sacs the queen on f7 (Qxf7+ Kxf7): net material -8, never recovered.
const SAC = ["e4", "e5", "Qh5", "Nc6", "Qxf7+", "Kxf7", "Bc4+", "d5"];
// Black sacs the queen on h3 (Qxh3 gxh3).
const SAC_BLACK = ["a3", "e5", "h3", "Qh4", "a4", "Qxh3", "gxh3", "a6", "b3"];
// Even knight/bishop trade: Bxf6 Qxf6.
const TRADE = ["d4", "d5", "Nc3", "Nf6", "Bg5", "e6", "Bxf6", "Qxf6", "e3", "Nc6"];
// Nxd4 Nxd4 Qxd4 — the knight is won back immediately.
const RECOVERED = ["e4", "e5", "Nf3", "Nc6", "Nc3", "Nf6", "d4", "exd4", "Nxd4", "Nxd4", "Qxd4", "Bb4"];

describe("findCandidates", () => {
  it("test_queen_sac_found_as_candidate", () => {
    const pgn = readFileSync(join(__dirname, "fixtures", "erigaisi-prohaszka-2024.pgn"), "utf8");
    const rec = g(null, { pgn, color: "white" });
    const cands = findCandidates([rec]);
    const sac = cands.find((c) => c.san === "Qxh6+");
    expect(sac).toBeDefined();
    expect(sac!.ply).toBe(62); // 32.Qxh6+ is white's 32nd move: 0-based index 62
    expect(sac!.uci.slice(2, 4)).toBe("h6");
    expect(sac!.fenBefore.split(" ")[1]).toBe("w");
    expect(sac!.fenAfter.split(" ")[1]).toBe("b");
    const c = new Chess(sac!.fenBefore);
    expect(c.move("Qxh6+").san).toBe("Qxh6+");
  });

  it("test_simple_trade_not_candidate", () => {
    expect(findCandidates([g(TRADE)])).toEqual([]);
  });

  it("test_recovered_material_not_candidate", () => {
    expect(findCandidates([g(RECOVERED)])).toEqual([]);
  });

  it("finds a black-side sacrifice with the right ply", () => {
    const cands = findCandidates([g(SAC_BLACK, { color: "black" })]);
    expect(cands.map((c) => c.san)).toEqual(["Qxh3"]);
    expect(cands[0].ply).toBe(5); // a3 e5 h3 Qh4 a4 Qxh3: 0-based index 5
  });

  it("ignores games without pgn and non-wins", () => {
    expect(findCandidates([g(null), g(SAC, { result: "loss" })])).toEqual([]);
  });

  it("test_caps_30_by_opp_rating", () => {
    const wins = Array.from({ length: 40 }, (_, i) => g(SAC, { oppRating: 1000 + i }));
    const cands = findCandidates(wins);
    expect(cands).toHaveLength(30);
    const ratings = cands.map((c) => c.game.oppRating);
    expect(ratings[0]).toBe(1039);
    expect(Math.min(...(ratings as number[]))).toBe(1010);
    expect([...ratings].sort((a, b) => (b as number) - (a as number))).toEqual(ratings);
  });
});

/** Mock engine: white-POV eval + best move looked up by FEN. */
function mockEngine(table: Record<string, { cp: number | null; best: string | null }>) {
  const calls: string[] = [];
  return {
    calls,
    analyse: jest.fn(async (fen: string) => {
      calls.push(fen);
      const e = table[fen];
      if (!e) throw new Error("unexpected fen " + fen);
      return { scoreCp: e.cp, bestMoveUci: e.best };
    }),
  };
}

describe("pickMoveOfYear", () => {
  it("test_brilliant_when_engine_agrees_and_eval_up", async () => {
    const [c] = findCandidates([g(SAC, { oppRating: 1700 })]);
    const eng = mockEngine({
      [c.fenBefore]: { cp: 0, best: c.uci },
      [c.fenAfter]: { cp: 450, best: "a2a3" },
    });
    const progress: Array<[number, number]> = [];
    const m = await pickMoveOfYear([c], eng, { onProgress: (d, t) => progress.push([d, t]) });
    expect(m).toMatchObject({
      kind: "brilliant", ply: c.ply, san: "Qxf7+", fenBefore: c.fenBefore,
      opponent: c.game.oppName, opponentRating: 1700, timeClass: "blitz", gameRef: c.game.ref,
    });
    expect(m!.archive).toMatch(/^\d{4}\/\d{2}$/);
    expect(progress[progress.length - 1]).toEqual([1, 1]);
    expect(eng.calls).toEqual([c.fenBefore, c.fenAfter]);
  });

  it("converts white-POV evals to the user POV for black", async () => {
    const [c] = findCandidates([g(SAC_BLACK, { color: "black" })]);
    const eng = mockEngine({
      [c.fenBefore]: { cp: -200, best: c.uci },
      [c.fenAfter]: { cp: -500, best: "a2a3" },
    });
    const m = await pickMoveOfYear([c], eng);
    expect(m!.kind).toBe("brilliant");
  });

  it("accepts a non-best move within 20cp of the best line", async () => {
    const [c] = findCandidates([g(SAC)]);
    const eng = mockEngine({
      [c.fenBefore]: { cp: 300, best: "h5h7" },
      [c.fenAfter]: { cp: 285, best: "a2a3" },
    });
    expect((await pickMoveOfYear([c], eng))!.kind).toBe("brilliant");
  });

  it("test_fallback_kind_move_when_none_brilliant", async () => {
    const [a] = findCandidates([g(SAC, { oppRating: 1800 })]);
    const eng = mockEngine({
      [a.fenBefore]: { cp: 0, best: "zzzz" },
      [a.fenAfter]: { cp: 50, best: null },   // after < 100: not brilliant
    });
    const m = await pickMoveOfYear([a], eng);
    expect(m!.kind).toBe("move");
    expect(m!.opponentRating).toBe(1800);
  });

  it("picks the largest swing among non-brilliant candidates", async () => {
    const [a] = findCandidates([g(SAC, { oppRating: 1800 })]);
    const [b] = findCandidates([g(SAC_BLACK, { color: "black", oppRating: 1600 })]);
    const eng = mockEngine({
      [a.fenBefore]: { cp: 0, best: "zzzz" }, [a.fenAfter]: { cp: 60, best: null },   // swing 60
      [b.fenBefore]: { cp: -10, best: "zzzz" }, [b.fenAfter]: { cp: -80, best: null }, // swing 70 user POV
    });
    const m = await pickMoveOfYear([a, b], eng);
    expect(m).toMatchObject({ kind: "move", opponentRating: 1600 });
  });

  it("prefers max eval gain among brilliant, tiebreak on opp rating", async () => {
    const [a] = findCandidates([g(SAC, { oppRating: 1800 })]);
    const [b] = findCandidates([g(SAC_BLACK, { color: "black", oppRating: 1600 })]);
    const eng = mockEngine({
      [a.fenBefore]: { cp: 0, best: a.uci }, [a.fenAfter]: { cp: 300, best: null },
      [b.fenBefore]: { cp: 0, best: b.uci }, [b.fenAfter]: { cp: -300, best: null },
    });
    expect((await pickMoveOfYear([a, b], eng))!.opponentRating).toBe(1800);
  });

  it("test_budget_stops_new_evals", async () => {
    const [a] = findCandidates([g(SAC)]);
    const [b] = findCandidates([g(SAC_BLACK, { color: "black" })]);
    let clock = 0;
    const eng = mockEngine({
      [a.fenBefore]: { cp: 0, best: a.uci }, [a.fenAfter]: { cp: 400, best: null },
      [b.fenBefore]: { cp: 0, best: b.uci }, [b.fenAfter]: { cp: -400, best: null },
    });
    const slow = { analyse: async (fen: string, d: number) => { clock += 30_000; return eng.analyse(fen); } };
    const m = await pickMoveOfYear([a, b], slow, { budgetMs: 45_000, now: () => clock });
    expect(eng.calls).toEqual([a.fenBefore, a.fenAfter]); // second candidate never started
    expect(m).not.toBeNull();
  });

  it("test_engine_throw_returns_null_not_throw", async () => {
    const [a] = findCandidates([g(SAC)]);
    const eng = { analyse: jest.fn().mockRejectedValue(new Error("worker died")) };
    await expect(pickMoveOfYear([a], eng)).resolves.toBeNull();
  });

  it("returns best-so-far if the engine dies after some evaluations", async () => {
    const [a] = findCandidates([g(SAC)]);
    const [b] = findCandidates([g(SAC_BLACK, { color: "black" })]);
    const eng = mockEngine({
      [a.fenBefore]: { cp: 0, best: a.uci }, [a.fenAfter]: { cp: 400, best: null },
    }); // b's fens are unknown -> mock throws
    const m = await pickMoveOfYear([a, b], eng);
    expect(m).toMatchObject({ kind: "brilliant", san: "Qxf7+" });
  });

  it("returns null for no candidates and skips null scores", async () => {
    expect(await pickMoveOfYear([], { analyse: jest.fn() })).toBeNull();
    const [a] = findCandidates([g(SAC)]);
    const eng = mockEngine({ [a.fenBefore]: { cp: null, best: null }, [a.fenAfter]: { cp: null, best: null } });
    expect(await pickMoveOfYear([a], eng)).toBeNull();
  });
});

describe("fallbackFromBestWin", () => {
  it("returns kind move with the last move of the best win", () => {
    const win = g(["e4", "e5", "Qh5", "Nc6", "Bc4", "Nf6", "Qxf7#"], { oppRating: 1900, oppName: "bob" });
    const bw = {
      opponent: "bob", opponentRating: 1900, ratingGap: 400, gameRef: win.ref,
      finalFen: "x", date: "2026-02-03",
    };
    const m = fallbackFromBestWin(bw, [win]);
    expect(m).toMatchObject({
      kind: "move", gameRef: win.ref, ply: 6, san: "Qxf7#", opponent: "bob",
      opponentRating: 1900, date: "2026-02-03", timeClass: "blitz",
    });
    expect(new Chess(m!.fenBefore).move("Qxf7#").san).toBe("Qxf7#");
  });

  it("returns the 0-based ply for a black winner's last move", () => {
    const win = g(["f3", "e5", "g4", "Qh4#"], { color: "black", oppName: "carol" });
    const m = fallbackFromBestWin(
      { opponent: "carol", opponentRating: 1500, ratingGap: 0, gameRef: win.ref, finalFen: "x", date: "2026-03-04" },
      [win],
    );
    expect(m).toMatchObject({ kind: "move", ply: 3, san: "Qh4#" });
    expect(new Chess(m!.fenBefore).move("Qh4#").san).toBe("Qh4#");
  });

  it("returns null for null best win or missing game", () => {
    expect(fallbackFromBestWin(null, [])).toBeNull();
    expect(fallbackFromBestWin(
      { opponent: "a", opponentRating: 1, ratingGap: 0, gameRef: "nope", finalFen: "x", date: "2026-01-01" }, [],
    )).toBeNull();
  });
});

/** Mirrors backend/app/services/wrapped_verify.py: 0-based ply, parity by user color. */
describe("ply contract with the server verifier", () => {
  function mainlineSans(pgn: string): string[] {
    const c = new Chess();
    c.loadPgn(pgn);
    return c.history();
  }
  function assertContract(cands: Candidate[]) {
    for (const cand of cands) {
      expect((cand.ply % 2 === 0) === (cand.game.color === "white")).toBe(true);
      expect(mainlineSans(cand.game.pgn!)[cand.ply]).toBe(cand.san);
    }
  }

  it("holds for every Erigaisi fixture candidate (white user)", () => {
    const pgn = readFileSync(join(__dirname, "fixtures", "erigaisi-prohaszka-2024.pgn"), "utf8");
    const cands = findCandidates([g(null, { pgn, color: "white" })]);
    expect(cands.length).toBeGreaterThan(0);
    assertContract(cands);
  });

  it("holds for a black-user sacrifice candidate", () => {
    const cands = findCandidates([g(SAC_BLACK, { color: "black" })]);
    expect(cands.length).toBeGreaterThan(0);
    assertContract(cands);
  });

  it("holds for fallbackFromBestWin output (white and black winners)", () => {
    const white = g(["e4", "e5", "Qh5", "Nc6", "Bc4", "Nf6", "Qxf7#"]);
    const black = g(["f3", "e5", "g4", "Qh4#"], { color: "black" });
    for (const win of [white, black]) {
      const m = fallbackFromBestWin(
        { opponent: "x", opponentRating: 1, ratingGap: 0, gameRef: win.ref, finalFen: "x", date: "2026-01-01" },
        [win],
      );
      expect(m).not.toBeNull();
      expect((m!.ply % 2 === 0) === (win.color === "white")).toBe(true);
      expect(mainlineSans(win.pgn!)[m!.ply]).toBe(m!.san);
    }
  });
});
