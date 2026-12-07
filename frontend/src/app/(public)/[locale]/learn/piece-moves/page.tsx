import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import PieceMovesLesson from "@/components/lessons/PieceMovesLesson";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { localeAlternates, localizedPath, ogLocale } from "@/i18n/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "pieceMovesPage" });
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: localeAlternates("/learn/piece-moves", locale),
    keywords: [
      "how do chess pieces move",
      "how does the knight move",
      "chess piece movement",
      "how does the pawn move",
    ],
    openGraph: {
      title: t("metaTitle"),
      url: localizedPath("/learn/piece-moves", locale),
      type: "article",
      locale: ogLocale(locale),
    },
  };
}

export default async function PieceMovesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("pieceMovesPage");
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <p className="font-mono text-xs uppercase tracking-[0.25em] text-accent-400">
        {t("eyebrow")}
      </p>
      <h1 className="font-display mt-3 text-4xl font-semibold text-white sm:text-5xl">
        {t("title")}
      </h1>
      <p className="mt-6 text-lg leading-relaxed text-gray-400">{t("intro")}</p>

      <div className="mt-8 surface-card p-4 sm:p-6">
        <PieceMovesLesson />
      </div>

      <p className="mt-8 leading-relaxed text-gray-400">{t("captureNote")}</p>

      <div className="mt-14 border-t border-ink-600 pt-10">
        <p className="text-gray-400">
          {t("nextLabel")}{" "}
          <Link href="/learn/special-moves" className="text-accent-300 underline underline-offset-4 hover:text-accent-200">
            {t("nextLink")}
          </Link>
        </p>
      </div>
    </main>
  );
}
