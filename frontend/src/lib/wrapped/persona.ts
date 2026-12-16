import type { GameRecord } from "./fetch";
import type { Band, Style } from "./types";
import { bandOfHour, localHour } from "./time";

export const CHAMPION: Record<Style, string> = {
  sacrificer: "Mikhail Tal",
  grinder: "José Raúl Capablanca",
  speedster: "Hikaru Nakamura",
  fortress: "Tigran Petrosian",
  allrounder: "Magnus Carlsen",
};

// Thresholds, tuned later (Task 14).
export const MIN_GAMES = 20;
export const SPEEDSTER_BULLET_SHARE = 0.5; // strictly greater
export const SACRIFICER_MATE_WIN_SHARE = 0.25; // of wins
export const SACRIFICER_SHORT_WIN_SHARE = 0.35; // of wins
export const SHORT_WIN_PLIES = 60; // plies < this
export const GRINDER_AVG_PLIES = 90;
export const GRINDER_LONG_WIN_SHARE = 0.3; // of wins
export const LONG_WIN_PLIES = 120; // plies >= this
export const FORTRESS_MAX_LOSS_RATE = 0.35;
export const FORTRESS_MIN_DRAW_RATE = 0.12;

export function styleOf(games: GameRecord[]): Style {
  const n = games.length;
  const wins = games.filter((g) => g.result === "win");
  const w = wins.length || 1;
  const bullet = games.filter((g) => g.timeClass === "bullet").length / n;
  if (bullet > SPEEDSTER_BULLET_SHARE) return "speedster";
  const mateWin = wins.filter((g) => g.byMate).length / w;
  const shortWin = wins.filter((g) => g.plies < SHORT_WIN_PLIES).length / w;
  if (mateWin >= SACRIFICER_MATE_WIN_SHARE && shortWin >= SACRIFICER_SHORT_WIN_SHARE) return "sacrificer";
  const avgPlies = games.reduce((a, g) => a + g.plies, 0) / n;
  const longWin = wins.filter((g) => g.plies >= LONG_WIN_PLIES).length / w;
  if (avgPlies >= GRINDER_AVG_PLIES && longWin >= GRINDER_LONG_WIN_SHARE) return "grinder";
  const loss = games.filter((g) => g.result === "loss").length / n;
  const draw = games.filter((g) => g.result === "draw").length / n;
  if (loss <= FORTRESS_MAX_LOSS_RATE && draw >= FORTRESS_MIN_DRAW_RATE) return "fortress";
  return "allrounder";
}

export function topBand(games: GameRecord[], tz: string): Band {
  const counts: Record<Band, number> = { midnight: 0, sunrise: 0, daylight: 0, primetime: 0 };
  for (const g of games) counts[bandOfHour(localHour(g.endMs, tz))] += 1;
  const order: Band[] = ["midnight", "sunrise", "daylight", "primetime"];
  return order.reduce((best, b) => (counts[b] > counts[best] ? b : best), order[0]);
}

export function pickPersona(games: GameRecord[], tz: string): { band: Band; style: Style } | null {
  if (games.length < MIN_GAMES) return null;
  return { band: topBand(games, tz), style: styleOf(games) };
}
