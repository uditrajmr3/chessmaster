/**
 * Stockfish WASM engine wrapper.
 *
 * Spawns a Web Worker that loads Stockfish (served from /stockfish/stockfish.js)
 * and communicates via the UCI protocol.
 *
 * POV CONVENTION — all evals stored/returned are WHITE POV centipawns:
 *   - UCI `score cp N` is relative to the SIDE TO MOVE.
 *     If it is black's turn we negate N to get white POV.
 *   - UCI `score mate K` maps to ±10000. The sign of K in UCI means
 *     positive = the side-to-move wins. After converting to white POV:
 *       white-to-move  mate +K → +10000,  mate -K → -10000
 *       black-to-move  mate +K → -10000,  mate -K → +10000
 *   This matches the server's convention (centipawn-loss is computed
 *   from consecutive white-POV evals, and mate is capped at ±10000).
 */

import { Chess } from "chess.js";

export interface EvalResult {
  scoreCp: number | null;
  bestMoveUci: string | null;
  /** The engine's expected continuation (UCI), when it reported one. */
  pv?: string[];
}

/** Minimal subset of the Worker API we depend on, for easy mocking in tests. */
export interface WorkerLike {
  postMessage(msg: string): void;
  onmessage: ((ev: { data: string }) => void) | null;
  onerror?: ((ev: unknown) => void) | null;
  terminate(): void;
}

/** Factory type — return something that behaves like a Worker. */
export type WorkerFactory = () => WorkerLike;

/**
 * Default factory: constructs the real Stockfish Web Worker.
 * The single-threaded build must be present at
 * /stockfish/stockfish-18-lite-single.js at runtime (it loads its sibling
 * .wasm by name). Populate it with `npm run fetch-stockfish` — see
 * frontend/public/stockfish/README.md.
 */
const STOCKFISH_WORKER_URL = "/stockfish/stockfish-18-lite-single.js";

function defaultWorkerFactory(): WorkerLike {
  return new Worker(STOCKFISH_WORKER_URL) as unknown as WorkerLike;
}

/**
 * Parse the side-to-move character from a FEN string.
 * FEN field 2 is 'w' or 'b'.
 */
function sideToMove(fen: string): "w" | "b" {
  const parts = fen.trim().split(/\s+/);
  const side = parts[1];
  if (side === "b") return "b";
  return "w"; // default to white (handles startpos-like shorthand)
}

/** Convert a UCI score line token pair into a white-POV centipawn value. */
function parseScore(
  type: "cp" | "mate",
  value: number,
  stm: "w" | "b"
): number {
  let whitePov: number;
  if (type === "cp") {
    // UCI cp is side-to-move relative; negate for black.
    whitePov = stm === "b" ? -value : value;
  } else {
    // mate K: positive K means the side-to-move mates.
    const mateCp = value > 0 ? 10000 : -10000;
    whitePov = stm === "b" ? -mateCp : mateCp;
  }
  return whitePov;
}

export class Engine {
  private worker: WorkerLike | null = null;
  private readonly workerFactory: WorkerFactory;

  constructor(workerFactory: WorkerFactory = defaultWorkerFactory) {
    this.workerFactory = workerFactory;
  }

  /**
   * Initialise the engine: send `uci` and wait for `uciok`,
   * then send `isready` and wait for `readyok`.
   */
  init(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const worker = this.workerFactory();
      this.worker = worker;

      let stage: "uci" | "ready" = "uci";
      let settled = false;

      // Reject after 10 s if the engine never responds (e.g. binary missing).
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error("Engine init timed out — is /stockfish/stockfish.js present?"));
        }
      }, 10_000);

      worker.onmessage = (ev: { data: string }) => {
        const line = ev.data.trim();
        if (stage === "uci" && line === "uciok") {
          stage = "ready";
          worker.postMessage("isready");
        } else if (stage === "ready" && line === "readyok") {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            worker.onmessage = null;
            resolve();
          }
        }
      };

      // A worker script that cannot load never answers: fail at once.
      worker.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          reject(new Error("Engine failed to load"));
        }
      };

      worker.postMessage("uci");
    });
  }

  /**
   * Core search: send a position + a `go ...` command, collect the last score
   * (white-POV cp) and the final bestmove. `fresh` clears the hash first, so
   * the answer does not depend on what was searched before.
   */
  private search(fen: string, goCmd: string, fresh = false): Promise<EvalResult> {
    if (!this.worker) {
      return Promise.reject(new Error("Engine not initialised — call init() first"));
    }

    return new Promise<EvalResult>((resolve, reject) => {
      const worker = this.worker!;
      const stm = sideToMove(fen);
      let lastScore: number | null = null;
      let pv: string[] | null = null;
      let clearing = fresh;
      const go = () => {
        worker.postMessage(`position fen ${fen}`);
        worker.postMessage(goCmd);
      };
      let settled = false;

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          worker.onmessage = null;
          reject(new Error(`search() timed out for fen=${fen} (${goCmd})`));
        }
      }, 30_000);

      worker.onmessage = (ev: { data: string }) => {
        const line = ev.data.trim();

        if (clearing) {
          if (line === "readyok" && !settled) {
            clearing = false;
            go();
          }
          return;
        }

        if (line.startsWith("info ")) {
          const pvMatch = line.match(/\bpv (.+)$/);
          if (pvMatch && !/\b(lower|upper)bound\b/.test(line)) pv = pvMatch[1].split(/\s+/);
          const cpMatch = line.match(/\bscore cp (-?\d+)/);
          const mateMatch = line.match(/\bscore mate (-?\d+)/);
          if (cpMatch) {
            lastScore = parseScore("cp", parseInt(cpMatch[1], 10), stm);
          } else if (mateMatch) {
            lastScore = parseScore("mate", parseInt(mateMatch[1], 10), stm);
          }
        }

        if (line.startsWith("bestmove ") && !settled) {
          settled = true;
          clearTimeout(timeout);
          worker.onmessage = null;
          const parts = line.split(/\s+/);
          const bestMoveUci = parts[1] === "(none)" || !parts[1] ? null : parts[1];
          resolve({ scoreCp: lastScore, bestMoveUci, ...(pv ? { pv } : {}) });
        }
      };

      if (fresh) {
        worker.postMessage("ucinewgame");
        worker.postMessage("isready");
      } else {
        go();
      }
    });
  }

  /**
   * Evaluate a position to a fixed depth. Resolves with the last white-POV
   * score seen and the best move. (Used by full-game analysis.)
   */
  analyse(fen: string, depth: number): Promise<EvalResult> {
    return this.search(fen, `go depth ${depth}`);
  }

  /**
   * Evaluate a position as if `excludeUci` were not allowed: the score is that
   * of the best OTHER move (white-POV cp). Null score when there is no other
   * move (an empty `searchmoves` would search everything).
   */
  analyseExcluding(fen: string, depth: number, excludeUci: string): Promise<EvalResult> {
    const others = new Chess(fen)
      .moves({ verbose: true })
      .map((m) => m.lan)
      .filter((uci) => uci !== excludeUci);
    if (!others.length) return Promise.resolve({ scoreCp: null, bestMoveUci: null });
    return this.analyseOnly(fen, depth, others);
  }

  /** Evaluate only the given moves (UCI), from a cleared hash. */
  analyseOnly(fen: string, depth: number, moves: string[]): Promise<EvalResult> {
    return this.search(fen, `go depth ${depth} searchmoves ${moves.join(" ")}`, true);
  }

  /**
   * Pick a move for interactive play. Prefer a time budget (`movetime`, ms) so
   * weakened bots feel responsive; falls back to a depth.
   */
  bestMove(fen: string, opts: { depth?: number; movetime?: number } = {}): Promise<EvalResult> {
    const goCmd = opts.movetime ? `go movetime ${opts.movetime}` : `go depth ${opts.depth ?? 12}`;
    return this.search(fen, goCmd);
  }

  /**
   * Return the top-N candidate moves (MultiPV), best first, each with its
   * side-to-move-relative score. Used to weaken bots humanly: pick a slightly
   * worse — but still engine-vetted — move rather than a random blunder.
   * Scores here are RAW UCI (relative to the side to move; higher = better for
   * the mover), which is what we want for ranking.
   */
  topMoves(
    fen: string,
    opts: { depth?: number; movetime?: number; multipv?: number } = {}
  ): Promise<{ uci: string; score: number }[]> {
    if (!this.worker) {
      return Promise.reject(new Error("Engine not initialised — call init() first"));
    }
    const multipv = opts.multipv ?? 3;
    return new Promise((resolve, reject) => {
      const worker = this.worker!;
      const best: Record<number, { uci: string; score: number }> = {};
      let settled = false;
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          worker.onmessage = null;
          reject(new Error(`topMoves() timed out for fen=${fen}`));
        }
      }, 30_000);

      worker.onmessage = (ev: { data: string }) => {
        const line = ev.data.trim();
        if (line.startsWith("info ") && line.includes(" multipv ")) {
          const mpv = line.match(/\bmultipv (\d+)/);
          const cp = line.match(/\bscore cp (-?\d+)/);
          const mate = line.match(/\bscore mate (-?\d+)/);
          const pv = line.match(/\bpv (\S+)/);
          if (mpv && pv) {
            const k = parseInt(mpv[1], 10);
            let score: number;
            if (cp) score = parseInt(cp[1], 10);
            else if (mate) score = parseInt(mate[1], 10) > 0 ? 100000 : -100000;
            else score = 0;
            best[k] = { uci: pv[1], score };
          }
        }
        if (line.startsWith("bestmove ") && !settled) {
          settled = true;
          clearTimeout(timeout);
          worker.onmessage = null;
          const arr = Object.values(best).sort((a, b) => b.score - a.score);
          resolve(arr);
        }
      };

      worker.postMessage(`setoption name MultiPV value ${multipv}`);
      worker.postMessage(`position fen ${fen}`);
      worker.postMessage(opts.movetime ? `go movetime ${opts.movetime}` : `go depth ${opts.depth ?? 10}`);
    });
  }

  /**
   * Set engine strength for beginner-appropriate bots. `elo` uses Stockfish's
   * built-in UCI_LimitStrength (valid roughly ≥1320); for weaker play pass a
   * low `skill` (0–20) with limitStrength false. Resolves once applied
   * (waits for readyok) so the next search uses the new settings.
   */
  configure(options: {
    limitStrength?: boolean;
    elo?: number;
    skill?: number;
  }): Promise<void> {
    if (!this.worker) {
      return Promise.reject(new Error("Engine not initialised — call init() first"));
    }
    return new Promise<void>((resolve, reject) => {
      const worker = this.worker!;
      let settled = false;
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          worker.onmessage = null;
          reject(new Error("configure() timed out"));
        }
      }, 10_000);

      worker.onmessage = (ev: { data: string }) => {
        if (ev.data.trim() === "readyok" && !settled) {
          settled = true;
          clearTimeout(timeout);
          worker.onmessage = null;
          resolve();
        }
      };

      if (options.limitStrength !== undefined) {
        worker.postMessage(`setoption name UCI_LimitStrength value ${options.limitStrength}`);
      }
      if (options.elo !== undefined) {
        worker.postMessage(`setoption name UCI_Elo value ${options.elo}`);
      }
      if (options.skill !== undefined) {
        worker.postMessage(`setoption name Skill Level value ${options.skill}`);
      }
      worker.postMessage("isready");
    });
  }

  /** Terminate the underlying worker. */
  quit(): void {
    if (this.worker) {
      this.worker.postMessage("quit");
      this.worker.terminate();
      this.worker = null;
    }
  }
}
