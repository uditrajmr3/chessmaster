// "Great" = the only good move in the position (pure, no React).
//
// Cheap checks pick candidates from the stored rows; each survivor gets one
// engine search that excludes the move played. Row evals are PLAYER-POV on
// every row, engine scores are WHITE-POV: both are turned into the MOVER's
// winning chance before they are compared.

import { Chess, type Square } from "chess.js";
import { winPct } from "./accuracy";
import type { Engine } from "./engine";
import type { Label } from "./moveLabel";
import type { MoveAnalysis } from "./types";

export type ReviewLabel = Label | "great" | "book";

export type GreatEngine = Pick<Engine, "analyseExcluding">;

const DEPTH = 14;
export const GREAT_TIMEOUT_MS = 15_000;

const MIN_AFTER = 0.35; // the mover is not simply lost
const MAX_SECOND = 0.9; // another move would not have won anyway
const MIN_GAP = 0.15;

const PIECE_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** The mover's winning chance (0..1) after the move, from a player-POV eval. */
function chanceAfter(m: MoveAnalysis): number {
  return winPct(m.is_player_move ? m.eval_after! : -m.eval_after!) / 100;
}

/** Everything about one row that can be decided without the engine. */
function isCandidate(moves: MoveAnalysis[], i: number): boolean {
  const m = moves[i];
  if (m.eval_before === null || m.eval_after === null) return false;
  const playedBest =
    (!!m.best_move_uci && m.move_uci === m.best_move_uci) ||
    (!!m.best_move_san && m.move_san === m.best_move_san);
  if (!playedBest || chanceAfter(m) < MIN_AFTER) return false;

  try {
    const board = new Chess(m.fen_before);
    if (board.inCheck() || board.moves().length < 2) return false;
    const move = board.move(m.move_san);
    if (board.isCheckmate()) return false;
    if (!move.captured) {
      // Stepping a piece away from a pawn attack is routine. `board` has moved on, so look before.
      const before = new Chess(m.fen_before);
      const theirs = before.attackers(move.from, board.turn());
      return !("nbrq".includes(move.piece) && theirs.some((s) => before.get(s)?.type === "p"));
    }

    const prev = moves[i - 1];
    if (prev) {
      const theirs = new Chess(prev.fen_before).move(prev.move_san);
      if (theirs.captured && theirs.to === move.to) return false; // recapture
    }

    const taken = PIECE_VALUE[move.captured];
    // The king is never the cheaper capturer.
    const capturer = move.piece === "k" ? Infinity : PIECE_VALUE[move.piece];
    if (taken > capturer) return false;
    // `board` is now after the move, with the opponent to reply.
    if (taken >= 3 && !board.isAttacked(move.to as Square, board.turn())) return false;
    return true;
  } catch {
    return false;
  }
}

/** Row indexes worth an engine search. `labels` are the labels from labelMoves. */
export function greatCandidates(moves: MoveAnalysis[], labels: ReviewLabel[]): number[] {
  // Only "best" rows: brilliant keeps its own label.
  return moves.map((_, i) => i).filter((i) => labels[i] === "best" && isCandidate(moves, i));
}

/** Is the gap to the second-best move big enough? `secondCp` is WHITE-POV. */
function isOnlyGoodMove(m: MoveAnalysis, secondCp: number): boolean {
  const whiteToMove = m.fen_before.split(" ")[1] === "w";
  const second = winPct(whiteToMove ? secondCp : -secondCp) / 100;
  return second < MAX_SECOND && chanceAfter(m) - second >= MIN_GAP;
}

export interface FindGreatOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  depth?: number;
  /** Called when some candidates were left unchecked (abort, timeout, engine failure). */
  onIncomplete?: () => void;
}

/**
 * Row indexes of the great moves, searched one at a time. Never rejects for an
 * engine failure: whatever was established before it is returned.
 */
export async function findGreatMoves(
  moves: MoveAnalysis[],
  labels: ReviewLabel[],
  engine: GreatEngine,
  opts: FindGreatOptions = {},
): Promise<Set<number>> {
  const { signal, timeoutMs = GREAT_TIMEOUT_MS, depth = DEPTH, onIncomplete } = opts;
  const found = new Set<number>();

  let giveUp = () => {};
  const stopped = new Promise<null>((resolve) => {
    giveUp = () => resolve(null);
  });
  const timer = setTimeout(giveUp, timeoutMs);
  signal?.addEventListener("abort", giveUp);

  try {
    for (const i of greatCandidates(moves, labels)) {
      if (signal?.aborted) {
        onIncomplete?.();
        break;
      }
      const m = moves[i];
      const search = engine.analyseExcluding(m.fen_before, depth, m.move_uci);
      // A search cannot be cancelled; an abandoned one rejects later on its own.
      search.catch(() => {});
      const result = await Promise.race([search, stopped]);
      if (result === null) {
        onIncomplete?.();
        break;
      }
      if (result.scoreCp !== null && isOnlyGoodMove(m, result.scoreCp)) found.add(i);
    }
  } catch {
    onIncomplete?.();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", giveUp);
  }
  return found;
}
