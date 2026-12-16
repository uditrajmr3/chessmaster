import { Chess } from "chess.js";
import type { GameRecord } from "./fetch";
import { YEAR_END_MS, YEAR_START_MS } from "./constants";
import { localDate, localHour } from "./time";
import { MIN_GAMES, pickPersona, topBand } from "./persona";
import { isValidUsername, sanitizeOpeningName } from "./sanitize";
import type { OpeningStat, Platform, TimeClass, WrappedPayload } from "./types";

const DAY_MS = 86_400_000;
const MIN_OPENING_GAMES = 5;
const MIN_HOUR_GAMES = 10;
const MIN_NEMESIS_LOSSES = 3;

function winPct(wins: number, n: number): number {
  return Math.round((wins / n) * 100);
}

function openingFor(games: GameRecord[]): OpeningStat | null {
  if (games.length < MIN_OPENING_GAMES) return null;
  const by = new Map<string, GameRecord[]>();
  for (const g of games) {
    if (!g.opening) continue;
    const l = by.get(g.opening);
    if (l) l.push(g);
    else by.set(g.opening, [g]);
  }
  let best: [string, GameRecord[]] | null = null;
  for (const e of by) if (!best || e[1].length > best[1].length) best = e;
  if (!best) return null;
  const [rawName, list] = best;
  const name = sanitizeOpeningName(rawName);
  if (!name) return null;
  return {
    name, games: list.length,
    winPct: winPct(list.filter((g) => g.result === "win").length, list.length),
  };
}

function finalFen(pgn: string | undefined): string | null {
  if (!pgn) return null;
  try {
    const c = new Chess();
    c.loadPgn(pgn);
    return c.fen();
  } catch {
    return null;
  }
}

export function computeStats(
  games: GameRecord[], platform: Platform, username: string, tz: string, now: number = Date.now(),
): Omit<WrappedPayload, "move"> {
  const n = games.length;
  const wins = games.filter((g) => g.result === "win").length;
  const losses = games.filter((g) => g.result === "loss").length;
  const draws = n - wins - losses;

  const elapsed = Math.min(now, YEAR_END_MS) - YEAR_START_MS;
  const days = Math.max(1, Math.ceil(elapsed / DAY_MS));
  const perDay = Math.round((n / days) * 10) / 10;

  // Peak: most-played time class, then max rating within it.
  let peak: WrappedPayload["peak"] = null;
  const tcCount = new Map<TimeClass, number>();
  for (const g of games) tcCount.set(g.timeClass, (tcCount.get(g.timeClass) ?? 0) + 1);
  let topTc: TimeClass | null = null;
  for (const [tc, c] of tcCount) if (topTc === null || c > (tcCount.get(topTc) ?? 0)) topTc = tc;
  if (topTc) {
    let top: GameRecord | null = null;
    for (const g of games) {
      if (g.timeClass !== topTc || g.userRating == null) continue;
      if (!top || g.userRating > (top.userRating as number)) top = g;
    }
    if (top) peak = { timeClass: topTc, rating: top.userRating as number, date: localDate(top.endMs, tz) };
  }

  // Streak by end time.
  let streak = 0, run = 0;
  for (const g of [...games].sort((a, b) => a.endMs - b.endMs)) {
    run = g.result === "win" ? run + 1 : 0;
    if (run > streak) streak = run;
  }

  // Clock.
  let clock: WrappedPayload["clock"] = null;
  if (n >= MIN_GAMES) {
    const hours = Array.from({ length: 24 }, () => ({ games: 0, wins: 0 }));
    for (const g of games) {
      const h = hours[localHour(g.endMs, tz)];
      h.games += 1;
      if (g.result === "win") h.wins += 1;
    }
    const after = hours.slice(0, 5).reduce((a, h) => a + h.games, 0);
    let bestHour = -1, bestRate = -1;
    hours.forEach((h, i) => {
      if (h.games < MIN_HOUR_GAMES) return;
      const r = h.wins / h.games;
      if (r > bestRate) { bestRate = r; bestHour = i; }
    });
    if (bestHour < 0) {
      let max = -1;
      hours.forEach((h, i) => { if (h.games > max) { max = h.games; bestHour = i; } });
    }
    clock = { band: topBand(games, tz), afterMidnightPct: Math.round((after / n) * 100), bestHour };
  }

  // Best win: highest-rated opponent beaten that has a replayable PGN.
  let bestWin: WrappedPayload["bestWin"] = null;
  const wonRated = games
    .filter((g) => g.result === "win" && g.oppRating != null)
    .sort((a, b) => (b.oppRating as number) - (a.oppRating as number));
  for (const g of wonRated) {
    if (!isValidUsername(g.oppName)) continue;
    const fen = finalFen(g.pgn);
    if (!fen) continue;
    const opp = g.oppRating as number;
    bestWin = {
      opponent: g.oppName, opponentRating: opp,
      ratingGap: opp - (g.userRating ?? opp),
      gameRef: g.ref, finalFen: fen, date: localDate(g.endMs, tz),
    };
    break;
  }

  // Nemesis.
  let nemesis: WrappedPayload["nemesis"] = null;
  if (n >= MIN_GAMES) {
    const lost = new Map<string, { name: string; c: number }>();
    for (const g of games) {
      if (g.result !== "loss" || !isValidUsername(g.oppName)) continue;
      const k = g.oppName.toLowerCase();
      const e = lost.get(k);
      if (e) e.c += 1;
      else lost.set(k, { name: g.oppName, c: 1 });
    }
    let top: { name: string; c: number } | null = null;
    for (const e of lost.values()) if (!top || e.c > top.c) top = e;
    if (top && top.c >= MIN_NEMESIS_LOSSES) nemesis = { opponent: top.name, losses: top.c };
  }

  return {
    v: 1, platform, username, year: 2026, tz,
    totals: { games: n, wins, losses, draws, perDay },
    peak, streak,
    openings: {
      white: openingFor(games.filter((g) => g.color === "white")),
      black: openingFor(games.filter((g) => g.color === "black")),
    },
    clock, bestWin, nemesis,
    persona: pickPersona(games, tz),
  };
}
