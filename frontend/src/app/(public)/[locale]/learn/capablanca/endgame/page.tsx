import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { localeAlternates, localizedPath, ogLocale } from "@/i18n/seo";
import CapablancaChapter from "@/components/CapablancaChapter";
import { ENDGAME_RULES } from "@/lib/capablanca";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "capablanca" });
  return {
    title: t("endgameMetaTitle"),
    description: t("endgameMetaDescription"),
    alternates: localeAlternates("/learn/capablanca/endgame", locale),
    keywords: ["chess endgame principles", "rook endgame rules", "capablanca endgame technique"],
    openGraph: {
      title: t("endgameMetaTitle"),
      description: t("endgameMetaDescription"),
      url: localizedPath("/learn/capablanca/endgame", locale),
      locale: ogLocale(locale),
    },
  };
}

export default async function EndgameChapter({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("capablanca");
  const rules = ENDGAME_RULES.map((r) => ({
    id: r.id,
    title: t(`rules.${r.id}.title`),
    short: t(`rules.${r.id}.short`),
    body: t(`rules.${r.id}.body`),
  }));

  return (
    <CapablancaChapter
      eyebrow={t("egEyebrow")}
      title={t("egChTitle")}
      intro={t("egChIntro")}
      rules={rules}
      checklist={{
        title: t("endgameChecklistTitle"),
        items: t.raw("endgameChecklist") as string[],
      }}
      prev={{ href: "/learn/capablanca/middlegame", label: t("ch2Title") }}
      next={{ href: "/learn/capablanca/game", label: t("toGame") }}
    />
  );
}
