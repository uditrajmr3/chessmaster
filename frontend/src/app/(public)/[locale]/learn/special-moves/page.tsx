import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import SpecialMovesLesson from "@/components/lessons/SpecialMovesLesson";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { localeAlternates, localizedPath, ogLocale } from "@/i18n/seo";

const B = { b: (chunks: React.ReactNode) => <strong className="text-white">{chunks}</strong> };

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "specialMovesPage" });
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: localeAlternates("/learn/special-moves", locale),
    keywords: [
      "castling chess",
      "en passant",
      "pawn promotion",
      "special chess moves",
      "how does castling work",
    ],
    openGraph: {
      title: t("ogTitle"),
      url: localizedPath("/learn/special-moves", locale),
      type: "article",
      locale: ogLocale(locale),
    },
  };
}

export default async function SpecialMovesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("specialMovesPage");
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <p className="font-mono text-xs uppercase tracking-[0.25em] text-accent-400">
        {t("eyebrow")}
      </p>
      <h1 className="font-display mt-3 text-4xl font-semibold text-white sm:text-5xl">
        {t("title")}
      </h1>
      <p className="mt-6 text-lg leading-relaxed text-gray-400">
        {t.rich("intro", { w: (chunks) => <span className="text-white">{chunks}</span> })}
      </p>

      <div className="mt-8 surface-card p-4 sm:p-6">
        <SpecialMovesLesson />
      </div>

      <p className="mt-8 leading-relaxed text-gray-400">{t.rich("summary", B)}</p>

      <div className="mt-14 border-t border-ink-600 pt-10">
        <p className="text-gray-400">
          {t.rich("backTo", {
            link: (chunks) => (
              <Link href="/learn" className="text-accent-300 underline underline-offset-4 hover:text-accent-200">
                {chunks}
              </Link>
            ),
          })}
        </p>
      </div>
    </main>
  );
}
