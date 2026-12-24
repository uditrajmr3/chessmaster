import type { MetadataRoute } from "next";
import { getCatalog } from "@/lib/awards/catalog";
import { routing } from "@/i18n/routing";
import { isTranslatedPath, localizedPath } from "@/i18n/seo";

const BASE = "https://chessmaster.cyou";

// Only the publicly indexable (non-authenticated) routes belong here. The
// dashboard tools live behind AuthGuard and are excluded via robots.ts.
// Absolute hreflang map for a fully translated path (en + hi + gu + x-default).
function languagesFor(path: string): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const l of routing.locales) languages[l] = `${BASE}${localizedPath(path, l)}`;
  languages["x-default"] = `${BASE}${path}`;
  return languages;
}

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();

  // Award detail URLs are generated from the catalog, not hand-listed, so the
  // sitemap never drifts from what /awards/achievements and /awards/books
  // actually render. Passports deliberately get no detail pages (249 thin
  // pages would be doorway content), so only the section URL is listed.
  const awardRoutes = [
    "/awards",
    "/awards/achievements",
    "/awards/books",
    "/awards/passports",
    "/awards/badges",
    "/awards/cheers",
    "/awards/medals",
    ...getCatalog("achievements").map((a) => `/awards/achievements/${a.slug}`),
    ...getCatalog("books").map((a) => `/awards/books/${a.slug}`),
  ].map((path) => ({
    url: `${BASE}${path}`,
    lastModified: now,
    changeFrequency: "monthly" as const,
    priority: path === "/awards" ? 0.9 : 0.6,
  }));

  const entries: MetadataRoute.Sitemap = [
    { url: `${BASE}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${BASE}/game-review`, lastModified: now, changeFrequency: "monthly", priority: 0.9 },
    { url: `${BASE}/chess-analysis`, lastModified: now, changeFrequency: "monthly", priority: 0.9 },
    { url: `${BASE}/chess-weakness-analyzer`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/chess-opening-analyzer`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/chess-rating-predictor`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/chess-opponent-scout`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/chess-com-game-review-alternative`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/learn`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/learn/board-setup`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/learn/piece-moves`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/learn/special-moves`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/learn/how-to-play-chess`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/learn/chess-notation`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/learn/glossary`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/learn/improve-middlegame`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/learn/improve-endgame`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/learn/capablanca`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/learn/capablanca/opening`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/learn/capablanca/middlegame`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/learn/capablanca/endgame`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/learn/capablanca/game`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/learn/coach`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/about`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/wrapped`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${BASE}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/data-sharing`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/refund-policy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/contact`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/register`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${BASE}/login`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
    ...awardRoutes,
  ];

  // Fully translated paths: the English entry gains hreflang alternates, and
  // each hi/gu URL gets its own entry carrying the same alternates. Everything
  // else stays English-only.
  return entries.flatMap((entry) => {
    const path = entry.url.slice(BASE.length) || "/";
    if (!isTranslatedPath(path)) return [entry];
    const alternates = { languages: languagesFor(path) };
    const localized = routing.locales
      .filter((l) => l !== routing.defaultLocale)
      .map((l) => ({ ...entry, url: `${BASE}${localizedPath(path, l)}`, alternates }));
    return [{ ...entry, alternates }, ...localized];
  });
}
