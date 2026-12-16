import type { Metadata } from "next";
import { routing } from "./routing";

// Public paths whose body is fully translated in hi + gu. Only these get
// self-referencing locale canonicals, hreflang alternates, and hi/gu sitemap
// entries. Every other public path keeps canonical -> its English URL.
// Single source of truth: add a path here only once its body is translated.
export const TRANSLATED_PATHS: readonly string[] = [
  "/",
  "/learn",
  "/learn/how-to-play-chess",
  "/learn/chess-notation",
  "/learn/glossary",
  "/learn/improve-middlegame",
  "/learn/improve-endgame",
  "/learn/capablanca",
  "/learn/capablanca/opening",
  "/learn/capablanca/middlegame",
  "/learn/capablanca/endgame",
  "/learn/capablanca/game",
  "/learn/coach",
  "/awards",
  "/awards/medals",
  "/game-review",
  "/chess-analysis",
  "/about",
  "/learn/board-setup",
  "/learn/piece-moves",
  "/learn/special-moves",
  "/wrapped",
];

export function isTranslatedPath(path: string): boolean {
  return TRANSLATED_PATHS.includes(path);
}

// "/learn" + "hi" -> "/hi/learn"; "/" + "hi" -> "/hi"; any path + "en" -> path.
export function localizedPath(path: string, locale: string): string {
  if (locale === routing.defaultLocale) return path;
  return `/${locale}${path === "/" ? "" : path}`;
}

export const OG_LOCALE: Record<string, string> = {
  en: "en_US",
  hi: "hi_IN",
  gu: "gu_IN",
};

export function ogLocale(locale: string): string {
  return OG_LOCALE[locale] ?? OG_LOCALE.en;
}

export function localeAlternates(
  path: string,
  locale: string,
): Metadata["alternates"] {
  if (!isTranslatedPath(path)) return { canonical: path };
  const languages: Record<string, string> = {};
  for (const l of routing.locales) languages[l] = localizedPath(path, l);
  languages["x-default"] = path;
  return { canonical: localizedPath(path, locale), languages };
}
