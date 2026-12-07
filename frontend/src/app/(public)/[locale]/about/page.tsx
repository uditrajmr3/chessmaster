import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { localeAlternates } from "@/i18n/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "aboutPage" });
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: localeAlternates("/about", locale),
  };
}

// Self-contained Person/AboutPage structured data so the About page reinforces
// the Udit Raj entity (sameAs → uditraj.site) independent of the root layout.
const aboutJsonLd = {
  "@context": "https://schema.org",
  "@type": "AboutPage",
  name: "About ChessInt",
  url: "https://chessmaster.cyou/about",
  about: {
    "@type": "Person",
    name: "Udit Raj",
    url: "https://uditraj.site",
    sameAs: ["https://uditraj.site", "https://evileye.uditraj.site"],
  },
};

const B = {
  b: (chunks: React.ReactNode) => <strong className="text-white">{chunks}</strong>,
  em: (chunks: React.ReactNode) => <em>{chunks}</em>,
};

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("aboutPage");
  const tc = await getTranslations("common");
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(aboutJsonLd) }}
      />

      <p className="font-mono text-xs tracking-[0.25em] text-accent-400 uppercase">
        {t("eyebrow")}
      </p>
      <h1 className="font-display mt-3 text-4xl font-semibold text-white">
        {t("title")}
      </h1>

      <p className="mt-6 text-gray-400 leading-relaxed">{t.rich("intro", B)}</p>

      <h2 className="font-display mt-12 text-2xl font-semibold text-white">
        {t("whatTitle")}
      </h2>
      <ul className="mt-4 space-y-3 text-gray-400 leading-relaxed">
        {[1, 2, 3, 4, 5].map((n) => (
          <li key={n}>{t.rich(`what${n}`, B)}</li>
        ))}
      </ul>

      <h2 className="font-display mt-12 text-2xl font-semibold text-white">
        {t("whoTitle")}
      </h2>
      <p className="mt-4 text-gray-400 leading-relaxed">
        {t.rich("who", {
          author: (chunks) => (
            <a
              href="https://uditraj.site"
              rel="author"
              className="text-accent-300 underline underline-offset-4 hover:text-accent-200"
            >
              {chunks}
            </a>
          ),
          evil: (chunks) => (
            <a
              href="https://evileye.uditraj.site"
              rel="noopener"
              className="text-accent-300 underline underline-offset-4 hover:text-accent-200"
            >
              {chunks}
            </a>
          ),
          site: (chunks) => (
            <a
              href="https://uditraj.site"
              rel="author"
              className="text-accent-300 underline underline-offset-4 hover:text-accent-200"
            >
              {chunks}
            </a>
          ),
        })}
      </p>

      <div className="mt-12 flex flex-wrap gap-3">
        <Link
          href="/register"
          className="rounded-lg bg-accent-500 px-5 py-2.5 text-sm font-semibold text-[#1a120c] hover:bg-accent-400 btn-press"
        >
          {tc("getStartedFree")}
        </Link>
        <Link
          href="/login"
          className="rounded-lg border border-ink-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-ink-700"
        >
          {tc("signIn")}
        </Link>
      </div>
    </main>
  );
}
