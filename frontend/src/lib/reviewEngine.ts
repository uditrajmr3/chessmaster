// The engine behind the game review's "try it" cards: one search at a time,
// shared by the cards on the page and never running alongside the Great search.

import { useEffect, useState } from "react";
import { Engine, type EvalResult } from "./engine";

export const REVIEW_DEPTH = 14;
export const REVIEW_IDLE_MS = 60_000;

let turn: Promise<unknown> = Promise.resolve();

/** Runs engine jobs of the review page one after another. */
export function withEngineTurn<T>(job: () => Promise<T>): Promise<T> {
  const run = turn.then(job);
  turn = run.catch(() => {});
  return run;
}

export interface ReviewEngine {
  /**
   * Score one move of a position. Null when the engine could not answer, or
   * when `isCurrent` says nobody wants the answer by the time its turn comes.
   * Never rejects.
   */
  search(fen: string, moveUci: string, isCurrent: () => boolean): Promise<EvalResult | null>;
}

/** The worker is created on first need and quit after a minute without work. */
export function createReviewEngine(): ReviewEngine & { dispose(): void } {
  let engine: Engine | null = null;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let stop: (() => void) | null = null;
  let generation = 0;

  const quit = () => {
    clearTimeout(idle);
    engine?.quit();
    engine = null;
  };

  return {
    search(fen, moveUci, isCurrent) {
      const born = generation;
      return withEngineTurn(async () => {
        if (born !== generation || !isCurrent()) return null;
        clearTimeout(idle);
        // A terminated worker never answers, so dispose() has to free the turn.
        const stopped = new Promise<null>((resolve) => {
          stop = () => resolve(null);
        });
        try {
          if (!engine) {
            engine = new Engine();
            const ready = engine.init().then(() => true);
            ready.catch(() => {});
            if (!(await Promise.race([ready, stopped]))) return null;
          }
          const search = engine!.analyseOnly(fen, REVIEW_DEPTH, [moveUci]);
          search.catch(() => {});
          return await Promise.race([search, stopped]);
        } catch {
          quit();
          return null;
        } finally {
          stop = null;
          if (engine) idle = setTimeout(quit, REVIEW_IDLE_MS);
        }
      });
    },
    dispose() {
      generation++;
      stop?.();
      quit();
    },
  };
}

export function useReviewEngine(): ReviewEngine {
  const [engine] = useState(createReviewEngine);
  useEffect(() => () => engine.dispose(), [engine]);
  return engine;
}
