import type { Metadata } from "next";
import Link from "next/link";
import { Link as LocaleLink } from "@/i18n/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { localeAlternates, localizedPath, ogLocale } from "@/i18n/seo";
import RelatedTools from "@/components/seo/RelatedTools";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "chessAnalysisPage" });
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: localeAlternates("/chess-analysis", locale),
    keywords: [
      "chess analysis",
      "free chess analysis",
      "analyze chess games",
      "chess.com analysis",
      "lichess analysis",
      "chess game analyzer",
      "stockfish analysis",
    ],
    openGraph: {
      title: t("ogTitle"),
      description: t("ogDescription"),
      url: localizedPath("/chess-analysis", locale),
      type: "article",
      locale: ogLocale(locale),
    },
  };
}

const B = { b: (chunks: React.ReactNode) => <strong className="text-white">{chunks}</strong> };

export default async function ChessAnalysisPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("chessAnalysisPage");
  const tc = await getTranslations("common");

  const faq = [1, 2, 3, 4, 5].map((n) => ({ q: t(`faq${n}Q`), a: t(`faq${n}A`) }));
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faq.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />

      <p className="font-mono text-xs uppercase tracking-[0.25em] text-accent-400">
        {t("eyebrow")}
      </p>
      <h1 className="font-display mt-3 text-4xl font-semibold text-white sm:text-5xl">
        {t("title")}
      </h1>
      <p className="mt-6 text-lg leading-relaxed text-gray-400">{t.rich("intro", B)}</p>

      <div className="mt-8">
        <Link
          href="/register"
          className="inline-block rounded-lg bg-accent-500 px-6 py-3 text-sm font-semibold text-[#1a120c] hover:bg-accent-400 btn-press"
        >
          {t("cta")}
        </Link>
      </div>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        {t("cardsTitle")}
      </h2>
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="surface-card p-6">
            <h3 className="font-display text-lg font-semibold text-white">{t(`card${n}Title`)}</h3>
            <p className="mt-2 text-sm leading-relaxed text-gray-400">{t(`card${n}Body`)}</p>
          </div>
        ))}
      </div>

      <p className="mt-8 leading-relaxed text-gray-400">
        {t("singleGame")}{" "}
        <LocaleLink href="/game-review" className="text-accent-300 underline underline-offset-4 hover:text-accent-200">
          {t("singleGameLink")}
        </LocaleLink>
      </p>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        {t("howTitle")}
      </h2>
      <ol className="mt-4 list-decimal space-y-2 pl-5 leading-relaxed text-gray-400 marker:text-accent-400">
        <li>{t("how1")}</li>
        <li>{t("how2")}</li>
        <li>{t("how3")}</li>
      </ol>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        {t("faqTitle")}
      </h2>
      <div className="mt-4 space-y-4">
        {faq.map((f) => (
          <div key={f.q} className="surface-card p-5">
            <h3 className="font-display font-semibold text-white">{f.q}</h3>
            <p className="mt-2 leading-relaxed text-gray-400">{f.a}</p>
          </div>
        ))}
      </div>

      <RelatedTools exclude="/chess-analysis" />

      <div className="mt-14 border-t border-ink-600 pt-10 text-center">
        <h2 className="font-display text-2xl font-semibold text-white">
          {t("closingTitle")}
        </h2>
        <Link
          href="/register"
          className="mt-6 inline-block rounded-lg bg-accent-500 px-6 py-3 text-sm font-semibold text-[#1a120c] hover:bg-accent-400 btn-press"
        >
          {tc("getStartedFree")}
        </Link>
      </div>
    </main>
  );
}
