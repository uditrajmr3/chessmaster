import type { Platform, TimeClass } from "./types";
import {
  ETA_AFTER_GAMES, LICHESS_GAMES_PER_SEC, USERNAME_RE, YEAR_END_MS, YEAR_START_MS,
} from "./constants";

export interface GameRecord {
  ref: string; url: string; endMs: number; timeClass: TimeClass; rated: boolean;
  color: "white" | "black"; result: "win" | "loss" | "draw"; byMate: boolean;
  plies: number; userRating: number | null; oppName: string; oppRating: number | null;
  opening: string | null;
  pgn?: string; // kept ONLY for wins
}
export type FetchProgress = { phase: "fetch"; games: number; etaSeconds?: number };

export class WrappedNotFound extends Error {}
export class WrappedRateLimited extends Error {}
export class WrappedInvalidUsername extends Error {}

export interface FetchOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  now?: () => number;
}

// Lichess streams newest first, so the oldest createdAt seen so far tells how
// much of the year window is covered and lets us extrapolate the total.
export function lichessEtaSeconds(
  games: number, oldestCreatedAt: number | null, now: number,
): number | undefined {
  if (games <= ETA_AFTER_GAMES || oldestCreatedAt == null || !Number.isFinite(oldestCreatedAt)) {
    return undefined;
  }
  const top = Math.min(now, YEAR_END_MS);
  const span = top - YEAR_START_MS;
  if (!(span > 0)) return undefined;
  const raw = (top - oldestCreatedAt) / span;
  if (!(raw > 0)) return undefined;
  const covered = Math.min(1, raw);
  const estTotal = games / covered;
  return Math.max(0, Math.round((estTotal - games) / LICHESS_GAMES_PER_SEC));
}

// Cheap ply count: strip headers, comments, variations, move numbers, results.
export function countPlies(pgn: string): number {
  const movetext = pgn
    .split("\n")
    .filter((l) => !l.startsWith("["))
    .join(" ")
    .replace(/\{[^}]*\}/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\$\d+/g, " ")
    .replace(/\d+\.+/g, " ")
    .replace(/1\/2-1\/2|1-0|0-1|\*/g, " ");
  return movetext.split(/\s+/).filter(Boolean).length;
}

const TC_CHESSCOM: Record<string, TimeClass> = {
  bullet: "bullet", blitz: "blitz", rapid: "rapid", daily: "daily",
};
const TC_LICHESS: Record<string, TimeClass> = {
  ultraBullet: "bullet", bullet: "bullet", blitz: "blitz", rapid: "rapid",
  classical: "classical", correspondence: "daily",
};
// Lichess statuses that, without a winner, are genuine draws. Anything else
// without a winner (unknownFinish, cheat, variantEnd, created, started) is dropped.
const LICHESS_DRAW_STATUSES = new Set([
  "draw", "stalemate", "timeout", "outoftime", "insufficientMaterialClaim",
]);
const DRAW_CODES = new Set([
  "agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient",
]);

function titleCase(w: string): string {
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
}

const TRAILING_CONNECTORS = new Set(["with", "and", "or", "of", "the", "in", "to", "vs"]);

export function chesscomOpening(eco: unknown): string | null {
  if (typeof eco !== "string") return null;
  const slug = eco.split("?")[0].split("/").filter(Boolean).pop();
  if (!slug) return null;
  const words: string[] = [];
  for (const t of slug.split("-")) {
    if (/^\d/.test(t)) break;
    if (t) words.push(titleCase(t));
  }
  while (words.length && TRAILING_CONNECTORS.has(words[words.length - 1].toLowerCase())) words.pop();
  const name = words.join(" ").slice(0, 80);
  return name || null;
}

function lichessOpening(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const n = name.split(":")[0].trim().slice(0, 80);
  return n || null;
}

type Fetch = typeof fetch;

function toChesscom(g: any, user: string): GameRecord | null {
  if (!g || g.rules !== "chess") return null;
  const endMs = Number(g.end_time) * 1000;
  if (!(endMs >= YEAR_START_MS && endMs < YEAR_END_MS)) return null;
  const timeClass = TC_CHESSCOM[g.time_class];
  if (!timeClass) return null;
  const white = g.white ?? {}, black = g.black ?? {};
  let color: "white" | "black";
  if (String(white.username).toLowerCase() === user) color = "white";
  else if (String(black.username).toLowerCase() === user) color = "black";
  else return null;
  const me = color === "white" ? white : black;
  const opp = color === "white" ? black : white;
  const pgn = typeof g.pgn === "string" ? g.pgn : "";
  const plies = countPlies(pgn);
  if (plies < 2) return null;
  const result = me.result === "win" ? "win" : DRAW_CODES.has(me.result) ? "draw" : "loss";
  const rec: GameRecord = {
    ref: String(g.url), url: String(g.url), endMs, timeClass, rated: !!g.rated,
    color, result,
    byMate: me.result === "checkmated" || opp.result === "checkmated",
    plies,
    userRating: typeof me.rating === "number" ? me.rating : null,
    oppName: String(opp.username ?? ""),
    oppRating: typeof opp.rating === "number" ? opp.rating : null,
    opening: chesscomOpening(g.eco),
  };
  if (result === "win" && pgn) rec.pgn = pgn;
  return rec;
}

function toLichess(g: any, user: string): GameRecord | null {
  if (!g || g.variant !== "standard") return null;
  if (g.status === "aborted" || g.status === "noStart") return null;
  const w = g.players?.white?.user, b = g.players?.black?.user;
  if (!w || !b) return null;
  const wid = String(w.id ?? w.name).toLowerCase();
  const bid = String(b.id ?? b.name).toLowerCase();
  let color: "white" | "black";
  if (wid === user) color = "white";
  else if (bid === user) color = "black";
  else return null;
  const timeClass = TC_LICHESS[g.speed];
  if (!timeClass) return null;
  const me = g.players[color], opp = g.players[color === "white" ? "black" : "white"];
  const pgn = typeof g.pgn === "string" ? g.pgn : "";
  const plies = countPlies(pgn);
  if (plies < 2) return null;
  let result: "win" | "loss" | "draw";
  if (g.winner) result = g.winner === color ? "win" : "loss";
  else if (LICHESS_DRAW_STATUSES.has(g.status)) result = "draw";
  else return null;
  const endMs = Number(g.lastMoveAt ?? g.createdAt);
  if (!(endMs >= YEAR_START_MS && endMs < YEAR_END_MS)) return null;
  const id = String(g.id);
  const rec: GameRecord = {
    ref: id, url: `https://lichess.org/${id}`,
    endMs, timeClass, rated: !!g.rated,
    color, result, byMate: g.status === "mate", plies,
    userRating: typeof me.rating === "number" ? me.rating : null,
    oppName: String(opp.user.name ?? opp.user.id),
    oppRating: typeof opp.rating === "number" ? opp.rating : null,
    opening: lichessOpening(g.opening?.name),
  };
  if (result === "win" && pgn) rec.pgn = pgn;
  return rec;
}

function archiveMonths(now: number): string[] {
  const d = new Date(now);
  const cur = d.getUTCFullYear() * 12 + d.getUTCMonth();
  const out: string[] = [];
  for (let i = 2026 * 12 + 11; i >= 2025 * 12 + 11; i--) {
    if (i > cur) continue;
    out.push(`${Math.floor(i / 12)}/${String((i % 12) + 1).padStart(2, "0")}`);
  }
  return out;
}

async function fetchChesscom(
  user: string, onProgress: (p: FetchProgress) => void, f: Fetch,
  signal: AbortSignal | undefined, now: () => number,
): Promise<GameRecord[]> {
  const u = encodeURIComponent(user);
  const base = `https://api.chess.com/pub/player/${u}`;
  signal?.throwIfAborted();
  const prof = await f(base, { signal });
  if (prof.status === 404 || prof.status === 410) throw new WrappedNotFound(user);
  if (prof.status === 429) throw new WrappedRateLimited(user);
  if (!prof.ok) throw new Error(`chess.com profile ${prof.status}`);
  const games: GameRecord[] = [];
  for (const ym of archiveMonths(now())) {
    signal?.throwIfAborted();
    const res = await f(`${base}/games/${ym}`, { signal });
    if (res.status === 404) continue;
    if (res.status === 429) throw new WrappedRateLimited(user);
    if (!res.ok) throw new Error(`chess.com archive ${ym} ${res.status}`);
    const data = await res.json();
    for (const g of data?.games ?? []) {
      const rec = toChesscom(g, user);
      if (rec) games.push(rec);
    }
    onProgress({ phase: "fetch", games: games.length });
  }
  return games;
}

async function fetchLichess(
  user: string, onProgress: (p: FetchProgress) => void, f: Fetch,
  signal: AbortSignal | undefined, now: () => number,
): Promise<GameRecord[]> {
  const u = encodeURIComponent(user);
  const url =
    `https://lichess.org/api/games/user/${u}?since=${YEAR_START_MS}&until=${YEAR_END_MS}` +
    `&opening=true&clocks=false&evals=false&pgnInJson=true`;
  signal?.throwIfAborted();
  const res = await f(url, { headers: { Accept: "application/x-ndjson" }, signal });
  if (res.status === 404) throw new WrappedNotFound(user);
  if (res.status === 429) throw new WrappedRateLimited(user);
  if (!res.ok) throw new Error(`lichess ${res.status}`);
  if (!res.body) throw new Error("lichess: no response body");

  const games: GameRecord[] = [];
  const decoder = new TextDecoder();
  const reader = res.body.getReader();
  let buf = "";
  let oldestCreatedAt: number | null = null;

  const handleLine = (line: string) => {
    const t = line.trim();
    if (!t) return;
    let obj: any;
    try { obj = JSON.parse(t); } catch { return; }
    const c = Number(obj?.createdAt);
    if (Number.isFinite(c) && (oldestCreatedAt === null || c < oldestCreatedAt)) oldestCreatedAt = c;
    const rec = toLichess(obj, user);
    if (rec) games.push(rec);
  };

  const report = () => {
    const p: FetchProgress = { phase: "fetch", games: games.length };
    const eta = lichessEtaSeconds(games.length, oldestCreatedAt, now());
    if (eta !== undefined) p.etaSeconds = eta;
    onProgress(p);
  };

  let finished = false;
  try {
    for (;;) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const l of lines) handleLine(l);
      report();
    }
    finished = true;
    buf += decoder.decode();
    if (buf) handleLine(buf);
    report();
  } finally {
    if (!finished) {
      try { await reader.cancel(); } catch { /* already closed */ }
    }
  }
  return games;
}

export async function fetchYear(
  platform: Platform, username: string,
  onProgress: (p: FetchProgress) => void,
  fetchImpl?: typeof fetch, opts: FetchOptions = {},
): Promise<GameRecord[]> {
  const name = username.trim();
  if (!USERNAME_RE.test(name)) throw new WrappedInvalidUsername(name);
  const user = name.toLowerCase();
  const impl = fetchImpl ?? opts.fetchImpl;
  const f: Fetch = impl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const now = opts.now ?? (() => Date.now());
  return platform === "chesscom"
    ? fetchChesscom(user, onProgress, f, opts.signal, now)
    : fetchLichess(user, onProgress, f, opts.signal, now);
}
