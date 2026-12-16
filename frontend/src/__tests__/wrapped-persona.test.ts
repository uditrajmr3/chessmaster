/** @jest-environment node */
import { pickPersona, CHAMPION } from "@/lib/wrapped/persona";
import type { GameRecord } from "@/lib/wrapped/fetch";
import { YEAR_START_MS } from "@/lib/wrapped/constants";

let seq = 0;
function g(p: Partial<GameRecord> = {}): GameRecord {
  seq += 1;
  return {
    ref: `r${seq}`, url: `u${seq}`, endMs: YEAR_START_MS + 86_400_000 * 5 + seq * 60_000,
    timeClass: "blitz", rated: true, color: "white", result: "win", byMate: false,
    plies: 70, userRating: 1500, oppName: "o", oppRating: 1500, opening: null,
    ...p,
  };
}
const many = (n: number, p: Partial<GameRecord> = {}) => Array.from({ length: n }, () => g(p));
const TZ = "Asia/Kolkata";

describe("pickPersona", () => {
  it("test_persona_null_under_20", () => {
    expect(pickPersona(many(19, { timeClass: "bullet" }), TZ)).toBeNull();
    expect(pickPersona(many(20, { timeClass: "bullet" }), TZ)?.style).toBe("speedster");
  });

  it("speedster when bullet share > 0.5", () => {
    const games = [...many(11, { timeClass: "bullet" }), ...many(9, { timeClass: "blitz" })];
    expect(pickPersona(games, TZ)?.style).toBe("speedster");
    // exactly 0.5 is not enough
    const half = [...many(10, { timeClass: "bullet" }), ...many(10, { timeClass: "blitz" })];
    expect(pickPersona(half, TZ)?.style).not.toBe("speedster");
  });

  it("sacrificer: mate wins and short wins", () => {
    const games = [...many(10, { byMate: true, plies: 40 }), ...many(10, { result: "loss", plies: 70 })];
    expect(pickPersona(games, TZ)?.style).toBe("sacrificer");
  });

  it("not sacrificer when wins are mates but long", () => {
    const games = [...many(10, { byMate: true, plies: 70 }), ...many(10, { result: "loss", plies: 70 })];
    expect(pickPersona(games, TZ)?.style).not.toBe("sacrificer");
  });

  it("test_persona_precedence_speedster_beats_sacrificer", () => {
    const games = many(20, { timeClass: "bullet", byMate: true, plies: 40 });
    // sacrificer conditions alone hold:
    expect(pickPersona(games.map((x) => ({ ...x, timeClass: "blitz" as const })), TZ)?.style).toBe("sacrificer");
    expect(pickPersona(games, TZ)?.style).toBe("speedster");
  });

  it("grinder: long games and long wins", () => {
    const games = [...many(10, { plies: 130 }), ...many(10, { result: "loss", plies: 100 })];
    expect(pickPersona(games, TZ)?.style).toBe("grinder");
  });

  it("not grinder when average plies < 90", () => {
    const games = [...many(8, { plies: 125 }), ...many(12, { result: "loss", plies: 50 })];
    expect(pickPersona(games, TZ)?.style).not.toBe("grinder");
  });

  it("fortress: low loss rate, high draw rate", () => {
    const games = [...many(10, { plies: 70 }), ...many(7, { result: "draw", plies: 70 }), ...many(3, { result: "loss", plies: 70 })];
    expect(pickPersona(games, TZ)?.style).toBe("fortress");
  });

  it("allrounder is the fallback", () => {
    const games = [...many(10), ...many(2, { result: "draw" }), ...many(8, { result: "loss" })];
    expect(pickPersona(games, TZ)?.style).toBe("allrounder");
  });

  it("band follows tz", () => {
    const t = Date.UTC(2026, 2, 9, 19, 0);
    const games = many(20, { endMs: t });
    expect(pickPersona(games, "Asia/Kolkata")?.band).toBe("midnight");
    expect(pickPersona(games, "America/New_York")?.band).toBe("daylight");
  });

  it("CHAMPION maps every style", () => {
    expect(CHAMPION.sacrificer).toBe("Mikhail Tal");
    expect(CHAMPION.grinder).toBe("José Raúl Capablanca");
    expect(CHAMPION.speedster).toBe("Hikaru Nakamura");
    expect(CHAMPION.fortress).toBe("Tigran Petrosian");
    expect(CHAMPION.allrounder).toBe("Magnus Carlsen");
  });
});
