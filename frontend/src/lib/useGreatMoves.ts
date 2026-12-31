// Finds "great" moves in the browser after the review page has its labels.
// Everything here is best effort: on any problem the move stays "best".

import { useEffect, useMemo, useState } from "react";
import { isAnalysisRunning } from "./analyze";
import { Engine } from "./engine";
import { findGreatMoves, greatCandidates, GREAT_TIMEOUT_MS, type ReviewLabel } from "./greatMoves";
import { withEngineTurn } from "./reviewEngine";
import type { GameDetail, MoveAnalysis } from "./types";

export const GREAT_CACHE_KEY = "chessint.great.v2";
// v1 verdicts depended on what the engine had searched before.
const OLD_CACHE_KEY = "chessint.great.v1";
const CACHE_LIMIT = 100;

/** [game id, fingerprint of the analysis, great row indexes]; oldest first. */
type CacheEntry = [string, string, number[]];

/** Changes when the game is re-analysed (the API has no analysed-at field). */
export function analysisFingerprint(moves: MoveAnalysis[]): string {
  let hash = 5381;
  for (const m of moves) {
    const row = `${m.move_uci}|${m.eval_before}|${m.eval_after}|${m.best_move_uci};`;
    for (let i = 0; i < row.length; i++) hash = (Math.imul(hash, 33) ^ row.charCodeAt(i)) >>> 0;
  }
  return `${moves.length}.${hash.toString(36)}`;
}

function readCache(): CacheEntry[] {
  try {
    window.localStorage.removeItem(OLD_CACHE_KEY);
    const data = JSON.parse(window.localStorage.getItem(GREAT_CACHE_KEY) ?? "[]");
    return Array.isArray(data) ? data.filter((e) => Array.isArray(e) && Array.isArray(e[2])) : [];
  } catch {
    return [];
  }
}

export function readGreatCache(gameId: string, fingerprint: string): number[] | null {
  return readCache().find((e) => e[0] === gameId && e[1] === fingerprint)?.[2] ?? null;
}

export function writeGreatCache(gameId: string, fingerprint: string, indexes: number[]): void {
  try {
    const entries = readCache().filter((e) => e[0] !== gameId);
    entries.push([gameId, fingerprint, indexes]);
    window.localStorage.setItem(GREAT_CACHE_KEY, JSON.stringify(entries.slice(-CACHE_LIMIT)));
  } catch {
    // storage unavailable or full: search again next time
  }
}

/** One engine for one game; resolves null when nothing should be shown. */
async function search(
  moves: MoveAnalysis[],
  labels: ReviewLabel[],
  signal: AbortSignal,
): Promise<{ found: Set<number>; complete: boolean } | null> {
  if (signal.aborted) return null;
  const engine = new Engine();
  const quit = () => engine.quit();
  signal.addEventListener("abort", quit);
  const started = Date.now();
  try {
    await engine.init();
    if (signal.aborted) return null;
    let complete = true;
    const found = await findGreatMoves(moves, labels, engine, {
      signal,
      timeoutMs: GREAT_TIMEOUT_MS - (Date.now() - started),
      onIncomplete: () => {
        complete = false;
      },
    });
    return signal.aborted ? null : { found, complete };
  } catch {
    return null;
  } finally {
    signal.removeEventListener("abort", quit);
    engine.quit();
  }
}

/**
 * `labels` with great moves filled in, all at once, when they are known.
 * No search starts until `ready`: until then `labels` may still change.
 */
export function useGreatMoves(game: GameDetail | null, labels: ReviewLabel[], ready = true): ReviewLabel[] {
  const [result, setResult] = useState<{ key: string; indexes: Set<number> } | null>(null);
  const fingerprint = useMemo(() => (game ? analysisFingerprint(game.moves) : ""), [game]);
  const key = game ? `${game.id}:${fingerprint}` : "";
  // A game is null while loading (and on the server), so storage is only read in the browser.
  const cached = useMemo(() => {
    const indexes = game ? readGreatCache(game.id, fingerprint) : null;
    return indexes ? new Set(indexes) : null;
  }, [game, fingerprint]);

  useEffect(() => {
    if (!game || !ready || cached) return;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saveData || isAnalysisRunning() || greatCandidates(game.moves, labels).length === 0) return;

    const controller = new AbortController();
    withEngineTurn(() => search(game.moves, labels, controller.signal)).then((done) => {
      if (!done || controller.signal.aborted) return;
      setResult({ key, indexes: done.found });
      // Partial results are shown but not kept, so a later visit can finish.
      if (done.complete) writeGreatCache(game.id, fingerprint, [...done.found]);
    });
    return () => controller.abort();
  }, [game, labels, ready, key, fingerprint, cached]);

  const found = cached ?? (result && result.key === key ? result.indexes : null);
  return useMemo(
    () => (found ? labels.map((l, i) => (l === "best" && found.has(i) ? "great" : l)) : labels),
    [found, labels],
  );
}
