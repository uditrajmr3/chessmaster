/** @jest-environment node */
import { ogText } from "@/lib/wrapped/og";
import type { WrappedRecord } from "@/lib/wrapped/types";

function rec(games: number, persona: { band: string; style: string } | null): WrappedRecord {
  return {
    payload: { totals: { games }, persona },
    status: "ok",
    updated_at: "2026-12-01T00:00:00Z",
  } as unknown as WrappedRecord;
}

describe("ogText", () => {
  it("test_og_text_with_record", () => {
    expect(ogText(rec(5419, { band: "midnight", style: "speedster" }), "hikaru")).toEqual({
      headline: "@hikaru · 5,419 games in 2026",
      sub: "The Midnight Speedster",
    });
  });

  it("test_og_text_without_record", () => {
    expect(ogText(null, "hikaru")).toEqual({
      headline: "ChessInt Wrapped 2026",
      sub: "See your chess year",
    });
  });

  it("test_og_text_uses_english_persona_regardless_of_locale", () => {
    // Pure helper takes no locale: output is always the English title.
    const r = rec(100, { band: "primetime", style: "allrounder" });
    expect(ogText(r, "x1").sub).toBe("The Primetime Allrounder");
    expect(ogText(r, "x1").sub).toMatch(/^[\x20-\x7E]+$/);
  });

  it("test_og_text_persona_null_falls_back", () => {
    expect(ogText(rec(7, null), "newbie")).toEqual({
      headline: "@newbie · 7 games in 2026",
      sub: "See your chess year",
    });
  });

  it("test_og_text_sanitizes_username", () => {
    const t = ogText(rec(30, { band: "sunrise", style: "grinder" }), "ब<b>ob_1-x");
    expect(t.headline).toBe("@bob_1-x · 30 games in 2026");
  });
});
