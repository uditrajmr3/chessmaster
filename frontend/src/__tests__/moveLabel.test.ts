import { Chess } from "chess.js";
import { labelMoves, moverCpl } from "@/lib/moveLabel";
import type { MoveAnalysis } from "@/lib/types";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

function mv(p: Partial<MoveAnalysis>): MoveAnalysis {
  return {
    move_number: 1,
    is_player_move: true,
    fen_before: START,
    move_uci: "e2e4",
    move_san: "e4",
    eval_before: 0,
    eval_after: 0,
    best_move_uci: "d2d4",
    best_move_san: "d4",
    centipawn_loss: 0,
    classification: "good",
    game_phase: "opening",
    time_remaining: null,
    tactical_motifs: null,
    ...p,
  };
}

/** A player or opponent row with evals written from the MOVER's side. */
function row(player: boolean, before: number | null, after: number | null, p: Partial<MoveAnalysis> = {}) {
  const sign = player ? 1 : -1;
  return mv({
    is_player_move: player,
    eval_before: before === null ? null : sign * before,
    eval_after: after === null ? null : sign * after,
    ...p,
  });
}

/**
 * Rows for a real line of moves. `eval` is what the side making the first move
 * thinks, held steady so only the sacrifice rule is in play; that first move is
 * the engine's choice, the others are not.
 */
function line(fen: string, sans: string[], cp = 200, firstIsPlayer = true): MoveAnalysis[] {
  const board = new Chess(fen);
  return sans.map((san, i) => {
    const before = board.fen();
    const move = board.move(san);
    const isPlayer = i % 2 === 0 ? firstIsPlayer : !firstIsPlayer;
    const playerCp = firstIsPlayer ? cp : -cp;
    return mv({
      move_number: i + 1,
      is_player_move: isPlayer,
      fen_before: before,
      move_san: move.san,
      move_uci: move.lan,
      best_move_san: i === 0 ? move.san : null,
      best_move_uci: i === 0 ? move.lan : null,
      eval_before: playerCp,
      eval_after: playerCp,
    });
  });
}

const WHITE_SAC_FEN = "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQ1RK1 w kq - 6 5";
const WHITE_SAC = ["Bxf7+", "Kxf7", "d3", "d6", "h3", "h6"];
const BLACK_SAC_FEN = "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQ1K1R b kq - 0 5";
const BLACK_SAC = ["Bxf2", "Kxf2", "d6", "d3", "h6", "h3"];

describe("labelMoves: loss thresholds", () => {
  // Win-chance drop from a level position: about .01, .04, .07, .14, .25.
  const cases = [
    [-12, "excellent"],
    [-40, "good"],
    [-80, "inaccuracy"],
    [-150, "mistake"],
    [-300, "blunder"],
  ] as const;

  it.each(cases)("player and opponent: 0 to %i is %s", (after, label) => {
    expect(labelMoves([row(true, 0, after)])).toEqual([label]);
    expect(labelMoves([row(false, 0, after)])).toEqual([label]);
  });

  it("ignores the stored class and centipawn loss", () => {
    const m = row(false, 0, -300, { centipawn_loss: 0, classification: "excellent" });
    expect(labelMoves([m])).toEqual(["blunder"]);
  });
});

describe("labelMoves: best", () => {
  it("engine move is best even when the two searches disagree", () => {
    const m = row(true, 100, -100, { best_move_uci: "e2e4", best_move_san: "e4" });
    expect(labelMoves([m])).toEqual(["best"]);
  });

  it("checkmate is best, including mate evals", () => {
    const m = row(false, 9999, 10000, { move_san: "Qxf7#", move_uci: "h5f7" });
    expect(labelMoves([m])).toEqual(["best"]);
  });

  it("throwing away a forced mate is a blunder, keeping one is excellent", () => {
    expect(labelMoves([row(true, 10000, 0)])).toEqual(["blunder"]);
    expect(labelMoves([row(false, 10000, 9995)])).toEqual(["excellent"]);
  });
});

describe("labelMoves: miss", () => {
  it.each([true, false])("handing an error straight back is a miss (player first: %s)", (playerErrs) => {
    const moves = [row(playerErrs, 0, -300), row(!playerErrs, 300, 0)];
    expect(labelMoves(moves)).toEqual(["blunder", "miss"]);
  });

  it("is a blunder when the mover ends worse than before the opponent's error", () => {
    const moves = [row(false, 0, -300), row(true, 300, -300)];
    expect(labelMoves(moves)).toEqual(["blunder", "blunder"]);
  });

  it("needs the opponent to have erred", () => {
    const moves = [row(false, 0, 0), row(true, 300, 0)];
    expect(labelMoves(moves)[1]).toBe("blunder");
  });
});

describe("labelMoves: missing evals", () => {
  it("gives no label, and does not break the neighbour rules", () => {
    const moves = [row(false, null, -300), row(true, 300, 0), row(false, 0, null)];
    expect(labelMoves(moves)).toEqual([null, "blunder", null]);
  });
});

describe("labelMoves: brilliant", () => {
  it.each([true, false])("white gives up a piece (player: %s)", (player) => {
    expect(labelMoves(line(WHITE_SAC_FEN, WHITE_SAC, 200, player))[0]).toBe("brilliant");
  });

  it.each([true, false])("black gives up a piece (player: %s)", (player) => {
    expect(labelMoves(line(BLACK_SAC_FEN, BLACK_SAC, 200, player))[0]).toBe("brilliant");
  });

  it("is only best when the mover is not at least level, or was already winning", () => {
    expect(labelMoves(line(WHITE_SAC_FEN, WHITE_SAC, -100))[0]).toBe("best");
    expect(labelMoves(line(WHITE_SAC_FEN, WHITE_SAC, 900))[0]).toBe("best");
  });

  it("is not awarded when the game ended before we saw it play out", () => {
    expect(labelMoves(line(WHITE_SAC_FEN, WHITE_SAC.slice(0, 1)))[0]).toBe("best");
    expect(labelMoves(line(WHITE_SAC_FEN, WHITE_SAC.slice(0, 2)))[0]).toBe("best");
  });

  it("is not awarded when the material is won back two plies after the reply", () => {
    const fen = "3qk3/8/8/8/8/8/4P1P1/3QK3 w - - 0 1";
    const moves = line(fen, ["Qd7+", "Qxd7", "e3", "Ke7", "g3"]);
    expect(labelMoves(moves)[0]).toBe("brilliant"); // queen simply given away
    const wonBack = "4k3/8/4p3/3p4/8/2N5/4P1P1/3RK3 w - - 0 1";
    const later = line(wonBack, ["Nxd5", "exd5", "Rxd5", "Ke7", "g3"]);
    expect(later).toHaveLength(5); // position two plies after the reply exists
    expect(labelMoves(later)[0]).toBe("best");
  });

  it("counts a recapture made on the very last move of the game", () => {
    const fen = "8/p7/3QN1p1/3P1p2/6k1/5q1p/PP6/4K3 b - - 7 53";
    expect(labelMoves(line(fen, ["Qg3+", "Qxg3+", "Kxg3"], 700))[0]).toBe("best");
  });

  it("is not awarded for a quiet move that leaves an attacked piece to be taken", () => {
    // Real game: Qd1 with the h4 knight already hanging to the g5 pawn.
    const fen = "r2qk2r/pppb1p1p/3p1n2/6p1/QNPnp2N/6P1/PP1PPPBP/R1B1K2R w KQkq - 1 10";
    const moves = line(fen, ["Qd1", "gxh4", "Nc2", "h3", "Bxe4"], 140);
    expect(labelMoves(moves)[0]).toBe("best");
  });

  it("is not awarded when the reply is a promotion", () => {
    const fen = "4k3/8/8/8/8/8/1p4K1/7R w - - 0 1";
    const moves = line(fen, ["Rc1", "bxc1=Q", "Kf3", "Kd7", "Kg4", "Kd6"]);
    expect(labelMoves(moves)[0]).toBe("best");
  });
});

// Rows taken from real games (game / ply in the label sample).
describe("labelMoves: brilliant, real games", () => {
  it.each([
    ["51/53", "7r/2pQ1rk1/1p1p4/4b3/7q/2P1P2B/PP3PP1/R1B3KR w - - 5 27", ["Qg4+", "Qxg4", "Bxg4", "Rxh1+", "Kxh1", "Kg6"], 517],
    ["115/15", "rnb1k2r/pp1p2pp/3bpq2/2p5/4nB2/2P1P3/PP3PPP/RN1QKBNR w KQkq - 1 8", ["Nd2", "Nxd2", "Bxd6", "Nxf1", "Kxf1", "b6"], 89],
    ["133/21", "r4rk1/pp2ppbp/n1pp1np1/7q/2PP4/1P2PNPb/PB1N1PBP/R2Q1RK1 w - - 1 11", ["Nh4", "Qxd1", "Rfxd1", "Bxg2", "Nxg2", "Nd7"], 33],
  ])("game/ply %s: a trade finished one ply later is not a sacrifice", (_, fen, sans, cp) => {
    expect(labelMoves(line(fen, sans, cp))[0]).toBe("best");
  });

  it("game/ply 77/48: a queen already attacked by a cheaper piece was lost anyway", () => {
    const fen = "r1b1k3/3p3p/p2p2p1/1p6/4q3/1P4N1/P5PP/4RK2 b q - 1 24";
    const moves = line(fen, ["Qxe1+", "Kxe1", "Bb7", "h4", "Kf8", "h5"], 624);
    expect(labelMoves(moves)[0]).toBe("best");
  });

  it("game/ply 214/11: Nxf7 stays brilliant when the game stops mid-exchange", () => {
    const fen = "r1bqkb1r/ppp2ppp/2n5/3np1N1/2B5/8/PPPP1PPP/RNBQK2R w KQkq - 0 6";
    const moves = line(fen, ["Nxf7", "Kxf7", "Qf3+", "Kg8", "Bxd5+"], 93);
    expect(labelMoves(moves)[0]).toBe("brilliant");
  });
});

describe("moverCpl", () => {
  it("works from evals for both sides, clamps, and is null without them", () => {
    expect(moverCpl(row(true, 100, 20))).toBe(80);
    expect(moverCpl(row(false, 100, 20))).toBe(80);
    expect(moverCpl(row(false, 20, 100))).toBe(0);
    expect(moverCpl(row(false, 10000, -10000))).toBe(1000);
    expect(moverCpl(row(false, null, 0))).toBeNull();
  });
});
