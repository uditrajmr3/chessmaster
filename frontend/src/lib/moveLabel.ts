// Move labels for the game review page (pure, no React, no network).
//
// Labels are worked out from the stored evals, not from the stored
// classification or centipawn_loss: opponent rows always store a loss of 0.
// Evals are PLAYER-POV on every row, so they are flipped for opponent moves.
// The whole game is labelled at once because several rules need neighbours.

import { Chess, type Square } from "chess.js";
import { winPct } from "./accuracy";
import type { MoveAnalysis } from "./types";

export type MoveLabel =
  | "brilliant"
  | "best"
  | "excellent"
  | "good"
  | "inaccuracy"
  | "miss"
  | "mistake"
  | "blunder";

/** null = not enough data to judge the move. */
export type Label = MoveLabel | null;

/** Labels that mean the mover went wrong in a way worth pointing out. */
export const ERROR_LABELS: readonly Label[] = ["miss", "mistake", "blunder"];

const CPL_CAP = 1000; // mate-score swings (±10000) are clamped so they don't skew averages

const PIECE_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** The mover's winning chance (0..1) for a player-POV eval. */
function chance(m: MoveAnalysis, cp: number): number {
  return winPct(m.is_player_move ? cp : -cp) / 100;
}

/** Centipawns the mover lost on this move, clamped to [0, CPL_CAP]; null without evals. */
export function moverCpl(m: MoveAnalysis): number | null {
  if (m.eval_before === null || m.eval_after === null) return null;
  const diff = m.eval_before - m.eval_after;
  return Math.min(Math.max(m.is_player_move ? diff : -diff, 0), CPL_CAP);
}

/** Material balance of a FEN from one colour's side. */
function material(fen: string, white: boolean): number {
  let sum = 0;
  for (const ch of fen.split(" ")[0]) {
    const value = PIECE_VALUE[ch.toLowerCase()];
    if (value) sum += (ch === ch.toUpperCase()) === white ? value : -value;
  }
  return sum;
}

/** Position before row `idx`, or the final position if the game ended sooner. */
function fenAtOrEnd(moves: MoveAnalysis[], idx: number): string {
  if (moves[idx]) return moves[idx].fen_before;
  const last = moves[moves.length - 1];
  try {
    const board = new Chess(last.fen_before);
    board.move(last.move_san);
    return board.fen();
  } catch {
    return last.fen_before;
  }
}

/** True if the last move of the game was a capture that could still be taken back. */
function endsMidExchange(moves: MoveAnalysis[]): boolean {
  const last = moves[moves.length - 1];
  try {
    const board = new Chess(last.fen_before);
    const move = board.move(last.move_san);
    return !!move.captured && board.moves({ verbose: true }).some((m) => m.to === move.to);
  } catch {
    return false;
  }
}

/** Did the mover give up material on purpose with the move at `i`? */
function isRealSacrifice(moves: MoveAnalysis[], i: number): boolean {
  const move = moves[i];
  const reply = moves[i + 1];
  const next = moves[i + 2];
  if (!reply || !next) return false; // game ended before we could see it play out

  const moverColor = move.fen_before.split(" ")[1];
  const white = moverColor === "w";
  const before = material(move.fen_before, white);
  if (before - material(next.fen_before, white) < 2) return false;
  // Won back after the next exchange, or one ply later when the trade takes longer.
  const wonBack = (idx: number) => material(fenAtOrEnd(moves, idx), white) >= before - 1;
  if (wonBack(i + 4)) return false;
  // A game that stops halfway through an exchange says nothing about who came out ahead.
  if ((moves[i + 5] || !endsMidExchange(moves)) && wonBack(i + 5)) return false;

  if (reply.move_uci.length > 4) return false; // promotion, not a sacrifice

  // A piece the opponent could already take, left where it was, is just hanging.
  const from = reply.move_uci.slice(0, 2);
  const to = reply.move_uci.slice(2, 4) as Square;
  try {
    const board = new Chess(move.fen_before);
    const them = white ? "b" : "w";
    if (to === move.move_uci.slice(2, 4)) {
      // Took the piece just moved. If a cheaper piece already attacked it, it was
      // lost anyway. The king is worth 0 here, so it never counts as cheaper.
      const origin = move.move_uci.slice(0, 2) as Square;
      const moved = board.get(origin);
      if (!moved) return false;
      return !board.attackers(origin, them).some((sq) => {
        const value = PIECE_VALUE[board.get(sq)!.type];
        return value > 0 && value < PIECE_VALUE[moved.type];
      });
    }
    // En passant takes a pawn that is not on the destination square.
    const taken = board.get(to) ? to : ((to[0] + from[1]) as Square);
    return !board.isAttacked(taken, them);
  } catch {
    return false;
  }
}

function labelMove(moves: MoveAnalysis[], i: number): Label {
  const m = moves[i];
  if (m.eval_before === null || m.eval_after === null) return null;

  const before = chance(m, m.eval_before);
  const after = chance(m, m.eval_after);
  const loss = Math.max(0, before - after);
  const isBest =
    (!!m.best_move_uci && m.move_uci === m.best_move_uci) ||
    (!!m.best_move_san && m.move_san === m.best_move_san) ||
    m.move_san.endsWith("#");

  if ((isBest || loss <= 0.02) && after >= 0.5 && before < 0.95 && isRealSacrifice(moves, i)) {
    return "brilliant";
  }
  // Before the loss test: before and after evals come from separate searches.
  if (isBest) return "best";

  const prev = moves[i - 1];
  if (loss >= 0.1 && prev && prev.eval_before !== null && prev.eval_after !== null) {
    const theirBefore = chance(prev, prev.eval_before);
    const gift = theirBefore - chance(prev, prev.eval_after);
    // The opponent slipped, we gave it straight back, and are no worse off than before.
    if (gift >= 0.1 && after >= 1 - theirBefore - 0.05) return "miss";
  }

  if (loss <= 0.02) return "excellent";
  if (loss <= 0.05) return "good";
  if (loss <= 0.1) return "inaccuracy";
  if (loss <= 0.2) return "mistake";
  return "blunder";
}

/** One label per row, in the same order as `moves` (the whole game). */
export function labelMoves(moves: MoveAnalysis[]): Label[] {
  return moves.map((_, i) => labelMove(moves, i));
}
