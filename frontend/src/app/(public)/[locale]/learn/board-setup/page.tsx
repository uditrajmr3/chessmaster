import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import BoardSetupLesson from "@/components/lessons/BoardSetupLesson";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { localeAlternates, localizedPath, ogLocale } from "@/i18n/seo";

const B = { b: (chunks: React.ReactNode) => <strong className="text-white">{chunks}</strong> };

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "boardSetupPage" });
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: localeAlternates("/learn/board-setup", locale),
    keywords: [
      "how to set up a chessboard",
      "chess board setup",
      "chess starting position",
      "where do chess pieces go",
    ],
    openGraph: {
      title: t("metaTitle"),
      url: localizedPath("/learn/board-setup", locale),
      type: "article",
      locale: ogLocale(locale),
    },
  };
}

const H2 = "font-display mt-12 text-2xl font-semibold text-white";
const P = "mt-4 leading-relaxed text-gray-400";
const LINK = "text-accent-300 underline underline-offset-4 hover:text-accent-200";

export default async function BoardSetupPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("boardSetupPage");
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
        <BoardSetupLesson />
      </div>

      <h2 className={H2}>{t("rulesTitle")}</h2>
      <p className={P}>{t.rich("rule1", B)}</p>
      <p className={P}>{t.rich("rule2", B)}</p>

      <h2 className={H2}>{t("startTitle")}</h2>
      <p className={P}>{t.rich("startBody", B)}</p>

      <h2 className={H2}>{t("filesTitle")}</h2>
      <p className={P}>{t.rich("filesIntro", B)}</p>
      <ul className="mt-4 space-y-3 leading-relaxed text-gray-400">
        <li>{t.rich("filesItem", B)}</li>
        <li>{t.rich("ranksItem", B)}</li>
        <li>{t.rich("diagonalsItem", B)}</li>
        <li>
          {t.rich("lightDarkItem", { ...B, em: (chunks) => <em>{chunks}</em> })}
        </li>
      </ul>

      <div className="mt-14 border-t border-ink-600 pt-10">
        <p className="text-gray-400">
          {t("nextLabel")}{" "}
          <Link href="/learn/piece-moves" className={LINK}>
            {t("nextLink")}
          </Link>
        </p>
      </div>
    </main>
  );
}
