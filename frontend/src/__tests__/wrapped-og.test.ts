/** @jest-environment node */
import { isValidUsername, loadOgRecord, ogText } from "@/lib/wrapped/og";
import type { WrappedRecord } from "@/lib/wrapped/types";

function rec(games: unknown, persona: { band: string; style: string } | null): WrappedRecord {
  return {
    payload: { totals: { games }, persona },
    status: "ok",
    updated_at: "2026-12-01T00:00:00Z",
  } as unknown as WrappedRecord;
}

const FALLBACK = { headline: "ChessInt Wrapped 2026", sub: "See your chess year" };

describe("ogText", () => {
  it("test_og_text_with_record", () => {
    expect(ogText(rec(5419, { band: "midnight", style: "speedster" }), "hikaru")).toEqual({
      headline: "@hikaru · 5,419 games in 2026",
      sub: "The Midnight Speedster",
    });
  });

  it("test_og_text_without_record", () => {
    expect(ogText(null, "hikaru")).toEqual(FALLBACK);
  });

  it("test_og_text_all_persona_combos_are_english", () => {
    const bands = ["midnight", "sunrise", "daylight", "primetime"];
    const styles = ["sacrificer", "grinder", "speedster", "fortress", "allrounder"];
    let n = 0;
    for (const band of bands) for (const style of styles) {
      const sub = ogText(rec(10, { band, style }), "x1").sub;
      expect(sub).toMatch(/^The [A-Z][a-z]+ [A-Z][a-z]+$/);
      n++;
    }
    expect(n).toBe(20);
  });

  it("test_og_text_unknown_persona_keys_fall_back", () => {
    expect(ogText(rec(5, { band: "nope", style: "grinder" }), "x1").sub).toBe(FALLBACK.sub);
    expect(ogText(rec(5, { band: "midnight", style: "nope" }), "x1").sub).toBe(FALLBACK.sub);
    expect(ogText(rec(5, { band: "constructor", style: "toString" }), "x1").sub).toBe(FALLBACK.sub);
  });

  it("test_og_text_persona_null_falls_back", () => {
    expect(ogText(rec(7, null), "newbie")).toEqual({
      headline: "@newbie · 7 games in 2026",
      sub: "See your chess year",
    });
  });

  it("test_og_text_pluralizes", () => {
    expect(ogText(rec(1, null), "newbie").headline).toBe("@newbie · 1 game in 2026");
    expect(ogText(rec(0, null), "newbie").headline).toBe("@newbie · 0 games in 2026");
  });

  it("test_og_text_bad_games_fall_back", () => {
    expect(ogText(rec(NaN, null), "abc")).toEqual(FALLBACK);
    expect(ogText(rec(Infinity, null), "abc")).toEqual(FALLBACK);
    expect(ogText(rec(-3, null), "abc")).toEqual(FALLBACK);
    expect(ogText(rec("12", null), "abc")).toEqual(FALLBACK);
    expect(ogText(rec(12.9, null), "abc").headline).toBe("@abc · 12 games in 2026");
  });

  it("test_og_text_missing_payload", () => {
    expect(ogText({ status: "ok" } as unknown as WrappedRecord, "abc")).toEqual(FALLBACK);
    expect(ogText({ payload: {} } as unknown as WrappedRecord, "abc")).toEqual(FALLBACK);
  });

  it("test_og_text_sanitizes_username", () => {
    const t = ogText(rec(30, { band: "sunrise", style: "grinder" }), "ब<b>ob_1-x");
    expect(t.headline).toBe("@bob_1-x · 30 games in 2026");
  });

  it("test_og_text_sanitized_name_too_short_falls_back", () => {
    expect(ogText(rec(30, null), "ब<b>")).toEqual(FALLBACK);
  });
});

describe("isValidUsername", () => {
  it.each([["../", false], ["a?b", false], ["a b", false], ["a", false], ["a".repeat(51), false],
    ["ab", true], ["a".repeat(50), true], ["Mixed_Case-1", true]])("%s -> %s", (u, ok) => {
    expect(isValidUsername(u as string)).toBe(ok);
  });
});

describe("loadOgRecord", () => {
  const okRes = (body: unknown, status = 200) =>
    ({ status, json: async () => body }) as unknown as Response;

  it("test_invalid_platform_or_username_no_fetch", async () => {
    const f = jest.fn();
    expect(await loadOgRecord("twitch", "hikaru", f as unknown as typeof fetch)).toBeNull();
    expect(await loadOgRecord("lichess", "../", f as unknown as typeof fetch)).toBeNull();
    expect(await loadOgRecord("lichess", "a", f as unknown as typeof fetch)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it("test_fetch_throws_returns_null", async () => {
    const f = jest.fn().mockRejectedValue(new Error("boom"));
    expect(await loadOgRecord("lichess", "hikaru", f)).toBeNull();
  });

  it("test_non_200_returns_null", async () => {
    const f = jest.fn().mockResolvedValue(okRes({}, 404));
    expect(await loadOgRecord("lichess", "hikaru", f)).toBeNull();
  });

  it("test_url_lowercased_and_backend_base", async () => {
    const f = jest.fn().mockResolvedValue(okRes({ status: "ok" }));
    const prev = process.env.BACKEND_URL;
    process.env.BACKEND_URL = "http://backend.test:9";
    try {
      expect(await loadOgRecord("chesscom", "HiKaRu", f)).toEqual({ status: "ok" });
    } finally {
      if (prev === undefined) delete process.env.BACKEND_URL; else process.env.BACKEND_URL = prev;
    }
    expect(f.mock.calls[0][0]).toBe("http://backend.test:9/api/public/wrapped/chesscom/hikaru");
  });
});
