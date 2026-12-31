import { renderHook, waitFor } from "@testing-library/react";
import { Chess } from "chess.js";
import { Engine } from "@/lib/engine";
import { findGreatMoves, greatCandidates, type ReviewLabel } from "@/lib/greatMoves";
import {
  GREAT_CACHE_KEY,
  readGreatCache,
  useGreatMoves,
  writeGreatCache,
} from "@/lib/useGreatMoves";
import { isAnalysisRunning } from "@/lib/analyze";
import type { GameDetail, MoveAnalysis } from "@/lib/types";

jest.mock("@/lib/engine", () => ({ Engine: jest.fn() }));
jest.mock("@/lib/analyze", () => ({ isAnalysisRunning: jest.fn(() => false) }));

const START = new Chess().fen();
const BLACK = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

/** A row where the engine's best move was played; `moverCp` is from the mover's side. */
function row(fen: string, san: string, isPlayer = true, moverCp = 50, extra: Partial<MoveAnalysis> = {}): MoveAnalysis {
  const uci = new Chess(fen).move(san).lan;
  const cp = isPlayer ? moverCp : -moverCp;
  return {
    move_number: 1, is_player_move: isPlayer, fen_before: fen, move_uci: uci, move_san: san,
    eval_before: cp, eval_after: cp, best_move_uci: uci, best_move_san: san,
    centipawn_loss: 0, classification: "best", game_phase: "opening",
    time_remaining: null, tactical_motifs: null, ...extra,
  };
}
const best = (n: number): ReviewLabel[] => Array(n).fill("best");
const cands = (...moves: MoveAnalysis[]) => greatCandidates(moves, best(moves.length));

/** Engine whose second-best line is worth `moverCp` to the side to move. */
function engineWith(moverCp: number | null) {
  return {
    analyseExcluding: jest.fn(async (fen: string) => ({
      scoreCp: moverCp === null ? null : fen.split(" ")[1] === "w" ? moverCp : -moverCp,
      bestMoveUci: null,
    })),
  };
}

describe("greatCandidates", () => {
  it("accepts a quiet best move for both movers", () => {
    expect(cands(row(START, "e4"))).toEqual([0]);
    expect(cands(row(BLACK, "e5", false))).toEqual([0]);
  });

  it("needs the label best, the engine best move and both evals", () => {
    const m = row(START, "e4");
    expect(greatCandidates([m], ["brilliant"])).toEqual([]);
    expect(greatCandidates([m], ["excellent"])).toEqual([]);
    expect(cands({ ...m, best_move_uci: "d2d4", best_move_san: "d4" })).toEqual([]);
    expect(cands({ ...m, eval_before: null })).toEqual([]);
    expect(cands({ ...m, eval_after: null })).toEqual([]);
  });

  it("rejects a mover who stands too badly, for both row POVs", () => {
    expect(cands(row(START, "e4", true, -300))).toEqual([]);
    expect(cands(row(BLACK, "e5", false, -300))).toEqual([]);
  });

  it("rejects mate, check and forced moves", () => {
    const mate = "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1";
    expect(cands(row(mate, "Rd8#"))).toEqual([]);
    expect(cands(row("4k3/8/8/8/8/8/4r3/4K3 w - - 0 1", "Kxe2"))).toEqual([]);
    expect(cands(row("7k/8/8/8/8/8/1r6/K7 w - - 0 1", "Kxb2"))).toEqual([]);
    expect(cands(row("7k/8/8/8/8/8/2r5/K7 w - - 0 1", "Kb1"))).toEqual([]);
  });

  it("rejects a piece stepping away from a pawn attack, both colours", () => {
    expect(cands(row("r1bqk2r/2ppbppp/p1n2n2/1p2p3/B3P3/5N2/PPPP1PPP/RNBQR1K1 w kq - 0 7", "Bb3"))).toEqual([]);
    expect(cands(row("rn1qkbnr/ppp2ppp/3p4/4p2b/2B1P1P1/5N1P/PPPP1P2/RNBQK2R b KQkq - 0 5", "Bg6"))).toEqual([]);
    // attacked by a queen, not a pawn
    expect(cands(row("rnb2bnr/2pp1kpp/p7/1p2p3/3PP3/2P2N2/PP3PqP/RNBQK2R w KQ - 0 8", "Rg1"))).toEqual([0]);
    // a capture by a pawn-attacked piece is judged as a capture
    const fen = "4k3/8/8/3p4/1p6/2N5/8/4K3 w - - 0 1";
    expect(new Chess(fen).attackers("c3", "b")).toEqual(["b4"]);
    expect(cands(row(fen, "Nxd5"))).toEqual([0]);
  });

  it("rejects a recapture", () => {
    const first = "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
    const after = new Chess(first);
    after.move("exd5");
    const moves = [row(first, "exd5"), row(after.fen(), "Qxd5", false)];
    expect(greatCandidates(moves, ["excellent", "best"])).toEqual([]);
    // Same move without the capture before it is not a recapture.
    expect(cands(moves[1])).toEqual([0]);
  });

  it("rejects obvious captures, both colours", () => {
    // pawn takes a defended knight: worth more than the capturer
    expect(cands(row("4k3/8/4p3/3n4/4P3/8/8/4K3 w - - 0 1", "exd5"))).toEqual([]);
    expect(cands(row("4k3/8/8/3p4/4N3/5P2/8/4K3 b - - 0 1", "dxe4", false))).toEqual([]);
    // queen takes an undefended knight
    expect(cands(row("4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1", "Qxd5"))).toEqual([]);
    // queen takes a defended knight, or an undefended pawn: not obvious
    expect(cands(row("4k3/8/4p3/3n4/8/8/8/3QK3 w - - 0 1", "Qxd5"))).toEqual([0]);
    expect(cands(row("4k3/8/8/3p4/8/8/8/3QK3 w - - 0 1", "Qxd5"))).toEqual([0]);
    // the king is never the cheaper piece
    expect(cands(row("4k3/8/8/8/8/8/3p4/4K2R w K - 0 1", "Kxd2"))).toEqual([]); // in check
    expect(cands(row("4k3/8/8/8/8/3p4/3K4/7R w - - 0 1", "Kxd3"))).toEqual([0]);
  });
});

describe("findGreatMoves", () => {
  // +0.5 pawns after; the sign of the second-best score decides the verdict.
  it.each([
    ["white", true, START, "e4"],
    ["black", true, BLACK, "e5"],
    ["white", false, START, "e4"],
    ["black", false, BLACK, "e5"],
  ])("converts POV for a %s mover (player row: %s)", async (_c, isPlayer, fen, san) => {
    const moves = [row(fen, san, isPlayer)];
    expect([...(await findGreatMoves(moves, best(1), engineWith(-200)))]).toEqual([0]);
    expect([...(await findGreatMoves(moves, best(1), engineWith(200)))]).toEqual([]);
  });

  it("applies the gap and still-winning thresholds", async () => {
    const run = async (after: number, second: number) =>
      (await findGreatMoves([row(START, "e4", true, after)], best(1), engineWith(second))).size;
    expect(await run(50, -50)).toBe(0); // gap .09
    expect(await run(1500, 700)).toBe(0); // second best still winning (.93)
    expect(await run(1500, 300)).toBe(1);
  });

  it("ignores a search with no score", async () => {
    expect((await findGreatMoves([row(START, "e4")], best(1), engineWith(null))).size).toBe(0);
  });

  const two = [row(START, "e4"), row(START, "d4")];
  const good = { scoreCp: -300, bestMoveUci: null };

  it("stops on abort and keeps what it knows", async () => {
    const controller = new AbortController();
    const onIncomplete = jest.fn();
    const engine = {
      analyseExcluding: jest
        .fn()
        .mockResolvedValueOnce(good)
        .mockImplementationOnce(() => {
          controller.abort();
          return new Promise(() => {});
        }),
    };
    const found = await findGreatMoves(two, best(2), engine, { signal: controller.signal, onIncomplete });
    expect([...found]).toEqual([0]);
    expect(onIncomplete).toHaveBeenCalledTimes(1);
  });

  it("starts nothing when already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const engine = engineWith(-300);
    await findGreatMoves(two, best(2), engine, { signal: controller.signal });
    expect(engine.analyseExcluding).not.toHaveBeenCalled();
  });

  it("stops at the time limit", async () => {
    const onIncomplete = jest.fn();
    const engine = {
      analyseExcluding: jest.fn().mockResolvedValueOnce(good).mockReturnValueOnce(new Promise(() => {})),
    };
    const found = await findGreatMoves(two, best(2), engine, { timeoutMs: 30, onIncomplete });
    expect([...found]).toEqual([0]);
    expect(onIncomplete).toHaveBeenCalledTimes(1);
  });

  it("swallows an engine failure", async () => {
    const onIncomplete = jest.fn();
    const engine = { analyseExcluding: jest.fn().mockResolvedValueOnce(good).mockRejectedValueOnce(new Error("x")) };
    expect([...(await findGreatMoves(two, best(2), engine, { onIncomplete }))]).toEqual([0]);
    expect(onIncomplete).toHaveBeenCalledTimes(1);
  });
});

describe("cache", () => {
  beforeEach(() => window.localStorage.clear());

  it("round-trips and misses after re-analysis", () => {
    writeGreatCache("g", "a", [1, 3]);
    expect(readGreatCache("g", "a")).toEqual([1, 3]);
    expect(readGreatCache("g", "b")).toBeNull();
  });

  it("keeps the latest 100 games", () => {
    for (let i = 0; i < 105; i++) writeGreatCache(`g${i}`, "a", []);
    expect(JSON.parse(window.localStorage.getItem(GREAT_CACHE_KEY)!)).toHaveLength(100);
    expect(readGreatCache("g4", "a")).toBeNull();
    expect(readGreatCache("g104", "a")).toEqual([]);
  });

  it("tolerates bad or unavailable storage", () => {
    window.localStorage.setItem(GREAT_CACHE_KEY, "{nope");
    expect(readGreatCache("g", "a")).toBeNull();
    const spy = jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    const set = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(readGreatCache("g", "a")).toBeNull();
    expect(() => writeGreatCache("g", "a", [1])).not.toThrow();
    spy.mockRestore();
    set.mockRestore();
  });
});

describe("useGreatMoves", () => {
  const game = { id: "g1", moves: [row(START, "e4")] } as GameDetail;
  const labels = best(1);
  const EngineMock = Engine as unknown as jest.Mock;
  let engine: { init: jest.Mock; quit: jest.Mock; analyseExcluding: jest.Mock };

  beforeEach(() => {
    window.localStorage.clear();
    (isAnalysisRunning as jest.Mock).mockReturnValue(false);
    engine = { init: jest.fn(async () => {}), quit: jest.fn(), ...engineWith(-300) };
    EngineMock.mockReset();
    EngineMock.mockImplementation(() => engine);
  });

  it("promotes best to great, quits, and uses the cache next time", async () => {
    const first = renderHook(() => useGreatMoves(game, labels));
    await waitFor(() => expect(first.result.current).toEqual(["great"]));
    expect(engine.quit).toHaveBeenCalled();
    first.unmount();
    const second = renderHook(() => useGreatMoves(game, labels));
    expect(second.result.current).toEqual(["great"]);
    expect(EngineMock).toHaveBeenCalledTimes(1);
  });

  it("does not load the engine without candidates, during analysis or with data saver", () => {
    renderHook(() => useGreatMoves(game, ["good"] as ReviewLabel[]));
    (isAnalysisRunning as jest.Mock).mockReturnValue(true);
    renderHook(() => useGreatMoves(game, labels));
    (isAnalysisRunning as jest.Mock).mockReturnValue(false);
    Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true });
    renderHook(() => useGreatMoves(game, labels));
    delete (navigator as unknown as { connection?: unknown }).connection;
    expect(EngineMock).not.toHaveBeenCalled();
  });

  it("keeps best and caches nothing when the engine fails to start", async () => {
    engine.init.mockRejectedValue(new Error("no wasm"));
    const hook = renderHook(() => useGreatMoves(game, labels));
    await waitFor(() => expect(engine.quit).toHaveBeenCalled());
    expect(hook.result.current).toEqual(["best"]);
    expect(window.localStorage.getItem(GREAT_CACHE_KEY)).toBeNull();
  });

  it("quits on unmount and on game change", async () => {
    engine.analyseExcluding.mockReturnValue(new Promise(() => {}));
    const hook = renderHook(({ g }) => useGreatMoves(g, labels), { initialProps: { g: game } });
    await waitFor(() => expect(engine.analyseExcluding).toHaveBeenCalled());
    hook.rerender({ g: { ...game, id: "g2" } });
    expect(engine.quit).toHaveBeenCalled();
    // The second game's search takes its turn after the first one has let go.
    await waitFor(() => expect(engine.analyseExcluding).toHaveBeenCalledTimes(2));
    engine.quit.mockClear();
    hook.unmount();
    expect(engine.quit).toHaveBeenCalled();
    expect(window.localStorage.getItem(GREAT_CACHE_KEY)).toBeNull();
  });
});
