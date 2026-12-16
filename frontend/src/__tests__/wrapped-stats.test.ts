/** @jest-environment node */
import { computeStats } from "@/lib/wrapped/stats";
import type { GameRecord } from "@/lib/wrapped/fetch";
import { YEAR_START_MS } from "@/lib/wrapped/constants";

const DAY = 86_400_000;
let seq = 0;
function g(p: Partial<GameRecord> = {}): GameRecord {
  seq += 1;
  return {
    ref: `r${seq}`, url: `u${seq}`, endMs: YEAR_START_MS + DAY * 5 + seq * 60_000,
    timeClass: "blitz", rated: true, color: "white", result: "win", byMate: false,
    plies: 40, userRating: 1500, oppName: `opp${seq}`, oppRating: 1500, opening: null,
    ...p,
  };
}
const many = (n: number, p: Partial<GameRecord> = {}) => Array.from({ length: n }, () => g(p));
const NOW = YEAR_START_MS + 10 * DAY;
const run = (games: GameRecord[], tz = "Asia/Kolkata") =>
  computeStats(games, "chesscom", "me", tz, NOW);

describe("computeStats", () => {
  it("test_totals_and_perDay", () => {
    const games = [...many(15, { result: "win" }), ...many(7, { result: "loss" }), ...many(3, { result: "draw" })];
    const s = run(games);
    expect(s.totals).toEqual({ games: 25, wins: 15, losses: 7, draws: 3, perDay: 2.5 });
    expect(s.v).toBe(1);
    expect(s.year).toBe(2026);
    expect(s.username).toBe("me");
    expect(s.platform).toBe("chesscom");
  });

  it("perDay caps at the year end", () => {
    const s = computeStats(many(365), "lichess", "me", "UTC", YEAR_START_MS + 900 * DAY);
    expect(s.totals.perDay).toBe(1);
  });

  it("test_peak_uses_most_played_time_class", () => {
    const games = [
      ...many(5, { timeClass: "rapid", userRating: 1600 }),
      g({ timeClass: "rapid", userRating: 1750, endMs: Date.UTC(2026, 5, 15, 12) }),
      ...many(3, { timeClass: "bullet", userRating: 2400 }),
    ];
    const s = run(games);
    expect(s.peak).toEqual({ timeClass: "rapid", rating: 1750, date: "2026-06-15" });
  });

  it("test_opening_null_under_5_games", () => {
    const games = [
      ...many(5, { color: "white", opening: "Italian Game" }),
      ...many(2, { color: "white", opening: "Ruy Lopez" }),
      ...many(4, { color: "black", opening: "Sicilian Defense" }),
    ];
    const s = run(games);
    expect(s.openings.white).toEqual({ name: "Italian Game", games: 5, winPct: 100 });
    expect(s.openings.black).toBeNull();
  });

  it("opening winPct rounds", () => {
    const games = [
      ...many(2, { color: "white", opening: "A", result: "win" }),
      ...many(4, { color: "white", opening: "A", result: "loss" }),
    ];
    expect(run(games).openings.white).toEqual({ name: "A", games: 6, winPct: 33 });
  });

  it("test_clock_null_under_20_games", () => {
    const s = run(many(19));
    expect(s.clock).toBeNull();
    expect(s.nemesis).toBeNull();
    expect(run(many(20)).clock).not.toBeNull();
  });

  it("clock afterMidnightPct and bestHour", () => {
    // IST hours: 2 -> 5 games, 15 -> 15 games (12 wins), 20 -> 10 games (3 wins)
    const ist = (h: number) => Date.UTC(2026, 3, 1, h - 6, 30); // h:00 IST
    const games = [
      ...Array.from({ length: 5 }, () => g({ endMs: ist(2) })),
      ...Array.from({ length: 12 }, () => g({ endMs: ist(15), result: "win" })),
      ...Array.from({ length: 3 }, () => g({ endMs: ist(15), result: "loss" })),
      ...Array.from({ length: 3 }, () => g({ endMs: ist(20), result: "win" })),
      ...Array.from({ length: 7 }, () => g({ endMs: ist(20), result: "loss" })),
    ];
    const s = run(games);
    expect(s.clock).toEqual({ band: "daylight", afterMidnightPct: 17, bestHour: 15 });
  });

  it("bestHour falls back to most-played hour when no hour has 10 games", () => {
    const ist = (h: number) => Date.UTC(2026, 3, 1, h - 6, 30); // h:00 IST
    const games = [
      ...Array.from({ length: 9 }, () => g({ endMs: ist(21), result: "loss" })),
      ...Array.from({ length: 8 }, () => g({ endMs: ist(9), result: "win" })),
      ...Array.from({ length: 3 }, () => g({ endMs: ist(4), result: "win" })),
    ];
    const s = run(games);
    expect(s.clock?.bestHour).toBe(21);
    expect(s.clock?.band).toBe("primetime");
  });

  it("test_bands_in_given_tz", () => {
    // 2026-03-10 00:30 IST == 2026-03-09 19:00 UTC == 15:00 EDT
    const t = Date.UTC(2026, 2, 9, 19, 0);
    const games = many(20, { endMs: t });
    const kol = run(games, "Asia/Kolkata");
    const ny = run(games, "America/New_York");
    expect(kol.clock?.band).toBe("midnight");
    expect(kol.clock?.afterMidnightPct).toBe(100);
    expect(ny.clock?.band).toBe("daylight");
    expect(ny.clock?.afterMidnightPct).toBe(0);
    expect(ny.clock?.bestHour).toBe(15);
    expect(kol.clock?.bestHour).toBe(0);
  });

  it("peak date uses tz", () => {
    const t = Date.UTC(2026, 2, 9, 19, 0); // Mar 10 in IST, Mar 9 in NY
    const games = [g({ endMs: t, userRating: 1900 })];
    expect(run(games, "Asia/Kolkata").peak?.date).toBe("2026-03-10");
    expect(run(games, "America/New_York").peak?.date).toBe("2026-03-09");
  });

  it("test_nemesis_null_when_top_lt_3", () => {
    const games = [
      ...many(18, { result: "win" }),
      ...many(2, { result: "loss", oppName: "Rival" }),
      g({ result: "loss", oppName: "Other" }),
    ];
    expect(run(games).nemesis).toBeNull();
    const more = [...games, g({ result: "loss", oppName: "Rival" })];
    expect(run(more).nemesis).toEqual({ opponent: "Rival", losses: 3 });
  });

  it("test_streak_broken_by_draw", () => {
    const t = (i: number) => YEAR_START_MS + DAY + i * 1000;
    const results: GameRecord["result"][] = ["win", "win", "draw", "win", "win", "win", "loss", "win"];
    // supplied out of order to prove sorting by endMs
    const games = results.map((r, i) => g({ result: r, endMs: t(i) })).reverse();
    expect(run(games).streak).toBe(3);
  });

  it("bestWin picks highest-rated opponent beaten, with final fen", () => {
    const mate = "1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0";
    const games = [
      g({ result: "win", oppRating: 1600, userRating: 1500, oppName: "low", pgn: "1. e4 e5 1-0" }),
      g({ result: "win", oppRating: 1900, userRating: 1500, oppName: "High", pgn: mate, ref: "https://www.chess.com/game/live/123", endMs: Date.UTC(2026, 4, 2, 12) }),
      g({ result: "loss", oppRating: 2500, oppName: "Loss" }),
    ];
    const s = run(games);
    expect(s.bestWin).toEqual({
      opponent: "High", opponentRating: 1900, ratingGap: 400,
      gameRef: "https://www.chess.com/game/live/123",
      finalFen: "r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4",
      date: "2026-05-02",
    });
  });

  it("bestWin null when no wins", () => {
    expect(run(many(3, { result: "loss" })).bestWin).toBeNull();
  });

  it("nemesis is the opponent with >=3 losses among >=20 games", () => {
    const games = [
      ...many(17, { result: "win" }),
      ...many(3, { result: "loss", oppName: "Rival" }),
    ];
    expect(run(games).nemesis).toEqual({ opponent: "Rival", losses: 3 });
  });

  it("nemesis groups opponent names case-insensitively", () => {
    const games = [
      ...many(17, { result: "win" }),
      g({ result: "loss", oppName: "Rival" }),
      g({ result: "loss", oppName: "rival" }),
      g({ result: "loss", oppName: "RIVAL" }),
    ];
    expect(run(games).nemesis).toEqual({ opponent: "Rival", losses: 3 });
  });

  it("nemesis skips opponent names the server would reject", () => {
    const games = [
      ...many(17, { result: "win" }),
      ...many(3, { result: "loss", oppName: "bad name!" }),
    ];
    expect(run(games).nemesis).toBeNull();
  });

  it("streak sorts by endMs (unsorted input)", () => {
    const t = (i: number) => YEAR_START_MS + DAY + i * 1000;
    // chronological: W W W L -> 3; as supplied: W L W W -> 2 if not sorted
    const games = [
      g({ result: "win", endMs: t(0) }),
      g({ result: "loss", endMs: t(3) }),
      g({ result: "win", endMs: t(1) }),
      g({ result: "win", endMs: t(2) }),
    ];
    expect(run(games).streak).toBe(3);
  });

  it("bestWin ratingGap is 0 when userRating is null", () => {
    const mate = "1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0";
    const s = run([g({ result: "win", oppRating: 1800, userRating: null, oppName: "Foe", pgn: mate })]);
    expect(s.bestWin?.ratingGap).toBe(0);
    expect(s.bestWin?.opponentRating).toBe(1800);
  });

  it("opening names are sanitized to the server's rules", () => {
    const games = many(5, { color: "white", opening: "King's Gambit & Co <b>" });
    expect(run(games).openings.white?.name).toBe("King's Gambit & Co b");
    const bad = many(5, { color: "white", opening: "visit example.com" });
    expect(run(bad).openings.white).toBeNull();
  });
});
