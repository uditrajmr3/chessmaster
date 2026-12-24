import fs from "fs";
import path from "path";
import { localeAlternates, TRANSLATED_PATHS, localizedPath } from "../seo";
import sitemap from "@/app/sitemap";

const BASE = "https://chessmaster.cyou";

describe("localeAlternates", () => {
  it("gives a translated path a self-referencing canonical and hreflang set", () => {
    expect(localeAlternates("/learn", "en")).toEqual({
      canonical: "/learn",
      languages: { en: "/learn", hi: "/hi/learn", gu: "/gu/learn", "x-default": "/learn" },
    });
    const hi = localeAlternates("/learn", "hi") as { canonical: string; languages: Record<string, string> };
    expect(hi.canonical).toBe("/hi/learn");
    expect(hi.languages.gu).toBe("/gu/learn");
    expect((localeAlternates("/awards/medals", "gu") as { canonical: string }).canonical).toBe(
      "/gu/awards/medals",
    );
  });

  it("handles the root path without a trailing slash segment", () => {
    expect(localeAlternates("/", "en")).toEqual({
      canonical: "/",
      languages: { en: "/", hi: "/hi", gu: "/gu", "x-default": "/" },
    });
    expect((localeAlternates("/", "hi") as { canonical: string }).canonical).toBe("/hi");
  });

  it("leaves untranslated paths canonical to English with no hreflang", () => {
    expect(localeAlternates("/chess-weakness-analyzer", "hi")).toEqual({
      canonical: "/chess-weakness-analyzer",
    });
    expect(localeAlternates("/chess-opponent-scout", "gu")).toEqual({
      canonical: "/chess-opponent-scout",
    });
    expect(localeAlternates("/chess-com-game-review-alternative", "hi")).toEqual({
      canonical: "/chess-com-game-review-alternative",
    });
  });

  it("localizedPath builds prefixed urls", () => {
    expect(localizedPath("/", "gu")).toBe("/gu");
    expect(localizedPath("/learn", "en")).toBe("/learn");
  });
});

describe("sitemap hreflang", () => {
  const entries = sitemap();
  const urls = entries.map((e) => e.url);

  it("lists hi/gu urls for translated paths only", () => {
    expect(urls).toContain(`${BASE}/hi/learn`);
    expect(urls).toContain(`${BASE}/gu/awards/medals`);
    expect(urls).toContain(`${BASE}/hi`);
    expect(urls).toContain(`${BASE}/hi/game-review`);
    expect(urls).toContain(`${BASE}/gu/chess-analysis`);
    expect(urls).toContain(`${BASE}/hi/about`);
    expect(urls).not.toContain(`${BASE}/hi/chess-weakness-analyzer`);
    expect(urls).not.toContain(`${BASE}/gu/chess-opponent-scout`);
    expect(urls).toContain(`${BASE}/chess-com-game-review-alternative`);
    expect(urls).not.toContain(`${BASE}/hi/chess-com-game-review-alternative`);
    expect(urls).not.toContain(`${BASE}/gu/chess-com-game-review-alternative`);
  });

  it("attaches absolute alternates to every translated entry", () => {
    const en = entries.find((e) => e.url === `${BASE}/learn`)!;
    expect(en.alternates?.languages).toEqual({
      en: `${BASE}/learn`,
      hi: `${BASE}/hi/learn`,
      gu: `${BASE}/gu/learn`,
      "x-default": `${BASE}/learn`,
    });
    const gu = entries.find((e) => e.url === `${BASE}/gu/learn`)!;
    expect(gu.alternates?.languages).toEqual(en.alternates?.languages);
    expect(entries.find((e) => e.url === `${BASE}/chess-weakness-analyzer`)?.alternates).toBeUndefined();
  });

  it("emits every target path in en + hi + gu", () => {
    for (const p of TRANSLATED_PATHS) {
      for (const l of ["en", "hi", "gu"]) {
        expect(urls).toContain(`${BASE}${localizedPath(p, l)}`);
      }
    }
  });
});

describe("page meta message keys", () => {
  const msgs = Object.fromEntries(
    ["en", "hi", "gu"].map((l) => [
      l,
      JSON.parse(fs.readFileSync(path.join(__dirname, `../../messages/${l}.json`), "utf8")),
    ]),
  );
  const KEYS: Record<string, string[]> = {
    landing: ["metaTitle", "metaDescription", "metaOgDescription"],
    learn: ["metaTitle", "metaDescription", "coachPageMetaTitle", "coachPageMetaDescription"],
    howToPlay: ["metaTitle", "metaDescription", "metaOgDescription"],
    chessNotation: ["metaTitle", "metaDescription"],
    glossary: ["metaTitle", "metaDescription"],
    improveMiddlegame: ["metaTitle", "metaDescription"],
    improveEndgame: ["metaTitle", "metaDescription"],
    capablanca: [
      "metaTitle", "metaDescription",
      "openingMetaTitle", "openingMetaDescription",
      "middlegameMetaTitle", "middlegameMetaDescription",
      "endgameMetaTitle", "endgameMetaDescription",
      "gameMetaTitle", "gameMetaDescription",
    ],
    awards: [
      "metaTitle", "metaDescription", "metaOgTitle", "metaOgDescription",
      "medalsMetaTitle", "medalsMetaDescription", "medalsMetaOgTitle", "medalsMetaOgDescription",
    ],
    gameReviewPage: ["metaTitle", "metaDescription", "ogTitle", "ogDescription"],
    chessAnalysisPage: ["metaTitle", "metaDescription", "ogTitle", "ogDescription"],
    aboutPage: ["metaTitle", "metaDescription"],
    boardSetupPage: ["metaTitle", "metaDescription"],
    pieceMovesPage: ["metaTitle", "metaDescription"],
    specialMovesPage: ["metaTitle", "metaDescription", "ogTitle"],
  };
  const cases = Object.entries(KEYS).flatMap(([ns, ks]) => ks.map((k) => [ns, k] as const));

  it.each(cases)("%s.%s exists in en/hi/gu", (ns, k) => {
    for (const l of ["en", "hi", "gu"]) {
      const v = msgs[l][ns]?.[k];
      expect(typeof v).toBe("string");
      expect(v.trim().length).toBeGreaterThan(0);
    }
    expect(msgs.hi[ns][k]).toMatch(/[ऀ-ॿ]/);
    expect(msgs.gu[ns][k]).toMatch(/[઀-૿]/);
  });
});
