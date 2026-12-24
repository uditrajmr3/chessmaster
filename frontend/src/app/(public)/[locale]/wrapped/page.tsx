import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import WrappedEntry from "@/components/wrapped/WrappedEntry";
import WrappedAbout from "@/components/wrapped/WrappedAbout";
import { localeAlternates, localizedPath, ogLocale } from "@/i18n/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "wrapped" });
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: localeAlternates("/wrapped", locale),
    openGraph: {
      title: t("metaOgTitle"),
      description: t("metaOgDescription"),
      url: localizedPath("/wrapped", locale),
      type: "website",
      locale: ogLocale(locale),
    },
  };
}

export default async function WrappedPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <>
      <WrappedEntry />
      <WrappedAbout locale={locale} />
    </>
  );
}
