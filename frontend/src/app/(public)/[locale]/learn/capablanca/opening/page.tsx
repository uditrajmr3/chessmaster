import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { localeAlternates, localizedPath, ogLocale } from "@/i18n/seo";
import CapablancaChapter from "@/components/CapablancaChapter";
import { OPENING_RULES } from "@/lib/capablanca";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "capablanca" });
  return {
    title: t("openingMetaTitle"),
    description: t("openingMetaDescription"),
    alternates: localeAlternates("/learn/capablanca/opening", locale),
    keywords: ["chess opening principles", "how to play the opening in chess", "capablanca opening rules"],
    openGraph: {
      title: t("openingMetaTitle"),
      description: t("openingMetaDescription"),
      url: localizedPath("/learn/capablanca/opening", locale),
      locale: ogLocale(locale),
    },
  };
}

export default async function OpeningChapter({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("capablanca");
  const rules = OPENING_RULES.map((r) => ({
    id: r.id,
    title: t(`rules.${r.id}.title`),
    short: t(`rules.${r.id}.short`),
    body: t(`rules.${r.id}.body`),
  }));

  return (
    <CapablancaChapter
      eyebrow={t("opEyebrow")}
      title={t("opChTitle")}
      intro={t("opChIntro")}
      rules={rules}
      checklist={{
        title: t("openingChecklistTitle"),
        items: t.raw("openingChecklist") as string[],
      }}
      prev={{ href: "/learn/capablanca", label: t("toOverview") }}
      next={{ href: "/learn/capablanca/middlegame", label: t("toMiddlegame") }}
    />
  );
}
