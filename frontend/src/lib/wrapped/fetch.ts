import type { Platform, TimeClass } from "./types";
import { USERNAME_RE, YEAR_END_MS, YEAR_START_MS } from "./constants";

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

const LICHESS_GAMES_PER_SEC = 25;
const ETA_AFTER_GAMES = 1500;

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
const DRAW_CODES = new Set([
  "agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient",
]);

function titleCase(w: string): string {
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
}

function chesscomOpening(eco: unknown): string | null {
  if (typeof eco !== "string") return null;
  const slug = eco.split("?")[0].split("/").filter(Boolean).pop();
  if (!slug) return null;
  const words: string[] = [];
  for (const t of slug.split("-")) {
    if (/^\d/.test(t)) break;
    if (t) words.push(titleCase(t));
  }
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
  const result = !g.winner ? "draw" : g.winner === color ? "win" : "loss";
  const id = String(g.id);
  const rec: GameRecord = {
    ref: id, url: `https://lichess.org/${id}`,
    endMs: Number(g.lastMoveAt ?? g.createdAt), timeClass, rated: !!g.rated,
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
): Promise<GameRecord[]> {
  const u = encodeURIComponent(user);
  const base = `https://api.chess.com/pub/player/${u}`;
  const prof = await f(base);
  if (prof.status === 404 || prof.status === 410) throw new WrappedNotFound(user);
  if (!prof.ok) throw new Error(`chess.com profile ${prof.status}`);
  const games: GameRecord[] = [];
  for (const ym of archiveMonths(Date.now())) {
    const res = await f(`${base}/games/${ym}`);
    if (res.status === 404) continue;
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
): Promise<GameRecord[]> {
  const u = encodeURIComponent(user);
  const url =
    `https://lichess.org/api/games/user/${u}?since=${YEAR_START_MS}&until=${YEAR_END_MS}` +
    `&opening=true&clocks=false&evals=false&pgnInJson=true`;
  const res = await f(url, { headers: { Accept: "application/x-ndjson" } });
  if (res.status === 404) throw new WrappedNotFound(user);
  if (res.status === 429) throw new WrappedRateLimited(user);
  if (!res.ok) throw new Error(`lichess ${res.status}`);
  if (!res.body) throw new Error("lichess: no response body");

  const games: GameRecord[] = [];
  const decoder = new TextDecoder();
  const reader = res.body.getReader();
  let buf = "";
  let total: number | null | undefined; // undefined = not asked yet

  const handleLine = (line: string) => {
    const t = line.trim();
    if (!t) return;
    let obj: unknown;
    try { obj = JSON.parse(t); } catch { return; }
    const rec = toLichess(obj, user);
    if (rec) games.push(rec);
  };

  const report = async () => {
    const p: FetchProgress = { phase: "fetch", games: games.length };
    if (games.length > ETA_AFTER_GAMES) {
      if (total === undefined) {
        total = null;
        try {
          const r = await f(`https://lichess.org/api/user/${u}`);
          if (r.ok) {
            const n = (await r.json())?.count?.all;
            if (typeof n === "number") total = n;
          }
        } catch { /* ETA is optional */ }
      }
      if (total != null) {
        p.etaSeconds = Math.max(0, Math.round((total - games.length) / LICHESS_GAMES_PER_SEC));
      }
    }
    onProgress(p);
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const l of lines) handleLine(l);
    await report();
  }
  buf += decoder.decode();
  if (buf) handleLine(buf);
  await report();
  return games;
}

export async function fetchYear(
  platform: Platform, username: string,
  onProgress: (p: FetchProgress) => void, fetchImpl?: typeof fetch,
): Promise<GameRecord[]> {
  const name = username.trim();
  if (!USERNAME_RE.test(name)) throw new WrappedInvalidUsername(name);
  const user = name.toLowerCase();
  const f = fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  return platform === "chesscom"
    ? fetchChesscom(user, onProgress, f)
    : fetchLichess(user, onProgress, f);
}
