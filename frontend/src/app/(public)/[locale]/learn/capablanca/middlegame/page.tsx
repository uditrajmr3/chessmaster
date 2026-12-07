import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { localeAlternates, localizedPath, ogLocale } from "@/i18n/seo";
import CapablancaChapter from "@/components/CapablancaChapter";
import { MIDDLEGAME_RULES } from "@/lib/capablanca";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "capablanca" });
  return {
    title: t("middlegameMetaTitle"),
    description: t("middlegameMetaDescription"),
    alternates: localeAlternates("/learn/capablanca/middlegame", locale),
    keywords: ["chess middlegame strategy", "positional chess principles", "capablanca middlegame"],
    openGraph: {
      title: t("middlegameMetaTitle"),
      description: t("middlegameMetaDescription"),
      url: localizedPath("/learn/capablanca/middlegame", locale),
      locale: ogLocale(locale),
    },
  };
}

export default async function MiddlegameChapter({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("capablanca");
  const rules = MIDDLEGAME_RULES.map((r) => ({
    id: r.id,
    title: t(`rules.${r.id}.title`),
    short: t(`rules.${r.id}.short`),
    body: t(`rules.${r.id}.body`),
  }));

  return (
    <CapablancaChapter
      eyebrow={t("mgEyebrow")}
      title={t("mgChTitle")}
      intro={t("mgChIntro")}
      rules={rules}
      checklist={{
        title: t("middlegameChecklistTitle"),
        items: t.raw("middlegameChecklist") as string[],
      }}
      prev={{ href: "/learn/capablanca/opening", label: t("ch1Title") }}
      next={{ href: "/learn/capablanca/endgame", label: t("toEndgame") }}
    />
  );
}
