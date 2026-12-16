import en from "@/messages/en.json";
import hi from "@/messages/hi.json";
import gu from "@/messages/gu.json";

type Json = string | { [k: string]: Json };

function flatten(obj: Json, prefix = "", out: Record<string, string> = {}) {
  if (typeof obj === "string") out[prefix] = obj;
  else for (const [k, v] of Object.entries(obj)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  return out;
}

const cat = {
  en: flatten((en as unknown as { wrapped: Json }).wrapped),
  hi: flatten((hi as unknown as { wrapped: Json }).wrapped),
  gu: flatten((gu as unknown as { wrapped: Json }).wrapped),
};

// Whole-message ICU skeleton: every `{...}` group (arguments, plural/select syntax) in order.
const placeholders = (s: string) => (s.match(/\{[^{}]*\}|#/g) ?? []).slice().sort().join("|");

// Values that are legitimately identical in every language: only brand names, handles, platform
// names, the "Wrapped" product word, years and ICU arguments remain once those are stripped.
const NEUTRAL = /\{[^{}]*\}|ChessInt|Chess\.com|Lichess|Wrapped|@vaani\.checkmate|chessmaster\.cyou/g;
const brandOnly = (s: string) => s.replace(NEUTRAL, "").replace(/[\s\p{P}\p{S}\d]/gu, "") === "";
const BRAND_ONLY = { test: brandOnly };

describe.each(["hi", "gu"] as const)("wrapped i18n (%s)", (l) => {
  it("has exactly the English key set", () => {
    expect(Object.keys(cat[l]).sort()).toEqual(Object.keys(cat.en).sort());
    expect(Object.keys(cat.en).length).toBeGreaterThan(100);
  });

  it("keeps ICU placeholders identical to English", () => {
    const bad = Object.keys(cat.en).filter((k) => placeholders(cat[l][k]) !== placeholders(cat.en[k]));
    expect(bad).toEqual([]);
  });

  it("keeps handles and brand names untouched", () => {
    for (const k of Object.keys(cat.en)) {
      for (const tok of ["@vaani.checkmate", "ChessInt"]) {
        if (cat.en[k].includes(tok)) expect(`${k}: ${cat[l][k]}`).toContain(tok);
      }
    }
  });

  it("is actually translated (not identical to English)", () => {
    const same = Object.keys(cat.en).filter((k) => cat[l][k] === cat.en[k] && !BRAND_ONLY.test(cat.en[k]));
    expect(same).toEqual([]);
  });

  it("uses the target script", () => {
    const re = l === "hi" ? /[ऀ-ॿ]/ : /[઀-૿]/;
    const bad = Object.keys(cat.en).filter((k) => !BRAND_ONLY.test(cat.en[k]) && !re.test(cat[l][k]));
    expect(bad).toEqual([]);
  });
});
