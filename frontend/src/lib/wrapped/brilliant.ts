import { Chess } from "chess.js";
import type { Engine } from "../engine";
import type { GameRecord } from "./fetch";
import { localDate } from "./time";
import type { MoveOfYear, WrappedPayload } from "./types";

export interface Candidate {
  game: GameRecord;
  ply: number; // 0-based index into the mainline move list of the user's move
  san: string;
  fenBefore: string;
  fenAfter: string;
  uci: string;
}

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const MAX_CANDIDATES = 30;
const MIN_DROP = 2;
const RECOVERY_TOLERANCE = 1;
const BRILLIANT_AFTER_CP = 100;
const BEST_MOVE_TOLERANCE_CP = 20;

function loadMoves(pgn: string | undefined) {
  if (!pgn) return null;
  try {
    const c = new Chess();
    c.loadPgn(pgn);
    return c.history({ verbose: true });
  } catch {
    return null;
  }
}

/**
 * Candidates are user moves after which the user's NET material (user minus
 * opponent, P1 N3 B3 R5 Q9) has dropped by >= 2 once the opponent's actual reply
 * is played, and has not recovered to within 1 of the starting level two plies
 * after that reply. Net material is used so an even trade is not a "sacrifice".
 */
export function findCandidates(wins: GameRecord[]): Candidate[] {
  const out: Candidate[] = [];
  for (const game of wins) {
    if (game.result !== "win") continue;
    const moves = loadMoves(game.pgn);
    if (!moves) continue;
    const n = moves.length;
    const userParity = game.color === "white" ? 0 : 1;

    // net[i] = user-minus-opponent material after i plies (incrementally).
    const net: number[] = new Array(n + 1);
    net[0] = 0;
    for (let i = 0; i < n; i++) {
      const m = moves[i];
      let gain = m.captured ? VALUE[m.captured] : 0;
      if (m.promotion) gain += VALUE[m.promotion] - 1;
      net[i + 1] = net[i] + (i % 2 === userParity ? gain : -gain);
    }

    for (let i = userParity; i + 1 < n; i += 2) {
      const before = net[i];
      if (before - net[i + 2] < MIN_DROP) continue;
      if (net[Math.min(i + 4, n)] >= before - RECOVERY_TOLERANCE) continue;
      const m = moves[i];
      out.push({
        game, ply: i, san: m.san, fenBefore: m.before, fenAfter: m.after,
        uci: m.from + m.to + (m.promotion ?? ""),
      });
    }
  }
  const rating = (c: Candidate) => c.game.oppRating ?? -1;
  return out.sort((a, b) => rating(b) - rating(a)).slice(0, MAX_CANDIDATES);
}

function archiveOf(game: GameRecord): string | null {
  if (!game.url.includes("chess.com")) return null;
  const d = new Date(game.endMs);
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function toMove(
  kind: MoveOfYear["kind"], game: GameRecord, ply: number, san: string, fenBefore: string, date: string,
): MoveOfYear {
  return {
    kind, gameRef: game.ref, ply, san, fenBefore, opponent: game.oppName,
    opponentRating: game.oppRating, date, timeClass: game.timeClass, archive: archiveOf(game),
  };
}

export interface PickOptions {
  budgetMs?: number;
  depth?: number;
  now?: () => number;
  onProgress?: (done: number, total: number) => void;
  tz?: string; // IANA zone for the move's date; defaults to UTC
}

interface Evaluated { cand: Candidate; gain: number; brilliant: boolean }

export async function pickMoveOfYear(
  cands: Candidate[],
  engine: Pick<Engine, "analyse">,
  opts: PickOptions = {},
): Promise<MoveOfYear | null> {
  const { budgetMs = 45_000, depth = 12, now = Date.now, onProgress, tz = "UTC" } = opts;
  const start = now();
  const evaluated: Evaluated[] = [];

  for (let i = 0; i < cands.length; i++) {
    if (now() - start >= budgetMs) break;
    const cand = cands[i];
    try {
      // Sequential on purpose: one engine worker.
      const before = await engine.analyse(cand.fenBefore, depth);
      const after = await engine.analyse(cand.fenAfter, depth);
      if (before.scoreCp == null || after.scoreCp == null) {
        onProgress?.(i + 1, cands.length);
        continue;
      }
      const sign = cand.game.color === "white" ? 1 : -1;
      const b = before.scoreCp * sign;
      const a = after.scoreCp * sign;
      const agrees = before.bestMoveUci === cand.uci || a >= b - BEST_MOVE_TOLERANCE_CP;
      evaluated.push({ cand, gain: a - b, brilliant: agrees && a >= BRILLIANT_AFTER_CP });
    } catch {
      break; // engine failure: keep whatever was evaluated so far
    }
    onProgress?.(i + 1, cands.length);
  }

  if (evaluated.length === 0) return null;
  const better = (x: Evaluated, y: Evaluated) =>
    x.gain !== y.gain ? x.gain > y.gain : (x.cand.game.oppRating ?? -1) > (y.cand.game.oppRating ?? -1);
  const pool = evaluated.some((e) => e.brilliant) ? evaluated.filter((e) => e.brilliant) : evaluated;
  const best = pool.reduce((acc, e) => (better(e, acc) ? e : acc));
  const { cand } = best;
  return toMove(
    best.brilliant ? "brilliant" : "move", cand.game, cand.ply, cand.san, cand.fenBefore,
    localDate(cand.game.endMs, tz),
  );
}

/** Last move of the best win, as a plain "move" (no engine needed). */
export function fallbackFromBestWin(
  bestWin: WrappedPayload["bestWin"], wins: GameRecord[],
): MoveOfYear | null {
  if (!bestWin) return null;
  const game = wins.find((w) => w.ref === bestWin.gameRef);
  const moves = loadMoves(game?.pgn);
  if (!game || !moves || moves.length === 0) return null;
  const last = moves[moves.length - 1];
  return toMove("move", game, moves.length - 1, last.san, last.before, bestWin.date);
}
