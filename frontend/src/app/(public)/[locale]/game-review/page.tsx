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
  const t = await getTranslations({ locale, namespace: "gameReviewPage" });
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: localeAlternates("/game-review", locale),
    keywords: [
      "chess game review free",
      "chess.com game review free",
      "free game review",
      "chess game analyzer",
      "lichess game review",
      "move by move chess analysis",
    ],
    openGraph: {
      title: t("ogTitle"),
      description: t("ogDescription"),
      url: localizedPath("/game-review", locale),
      type: "article",
      locale: ogLocale(locale),
    },
  };
}

const B = { b: (chunks: React.ReactNode) => <strong className="text-white">{chunks}</strong> };
const RICH = {
  ...B,
  g: (chunks: React.ReactNode) => <span className="text-emerald-300">{chunks}</span>,
  r: (chunks: React.ReactNode) => <span className="text-rose-400">{chunks}</span>,
};

export default async function GameReviewPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("gameReviewPage");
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
      <p className="mt-6 text-lg leading-relaxed text-gray-400">{t.rich("intro", RICH)}</p>

      <div className="mt-8">
        <Link
          href="/register"
          className="inline-block rounded-lg bg-accent-500 px-6 py-3 text-sm font-semibold text-[#1a120c] hover:bg-accent-400 btn-press"
        >
          {t("cta")}
        </Link>
      </div>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        {t("classesTitle")}
      </h2>
      <p className="mt-3 leading-relaxed text-gray-400">{t("classesIntro")}</p>
      <ul className="mt-5 space-y-3">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
          <li key={n} className="surface-card p-4">
            <span className="font-display font-semibold text-white">{t(`class${n}Name`)}</span>
            <span className="text-gray-400"> — {t(`class${n}Desc`)}</span>
          </li>
        ))}
      </ul>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        {t("moreTitle")}
      </h2>
      <ul className="mt-4 space-y-3 leading-relaxed text-gray-400">
        <li>{t.rich("more1", B)}</li>
        <li>{t.rich("more2", B)}</li>
        <li>{t.rich("more3", B)}</li>
        <li>{t.rich("more4", B)}</li>
        <li>
          {t.rich("more5", B)}{" "}
          <LocaleLink href="/chess-analysis" className="text-accent-300 underline underline-offset-4 hover:text-accent-200">
            {t("more5Link")}
          </LocaleLink>
        </li>
      </ul>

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

      <RelatedTools exclude="/game-review" />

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
