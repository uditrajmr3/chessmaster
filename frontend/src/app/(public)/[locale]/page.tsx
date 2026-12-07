import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { localeAlternates, localizedPath, ogLocale } from "@/i18n/seo";
import Home from "./home-client";

// The page body is a client component (auth-dependent landing vs. dashboard),
// so metadata lives here in a thin server wrapper.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "landing" });
  return {
    // `absolute` skips the "%s · ChessInt" template: the title already carries the brand.
    title: { absolute: t("metaTitle") },
    description: t("metaDescription"),
    alternates: localeAlternates("/", locale),
    openGraph: {
      type: "website",
      siteName: "ChessInt",
      title: t("metaTitle"),
      description: t("metaOgDescription"),
      url: localizedPath("/", locale),
      locale: ogLocale(locale),
    },
  };
}

export default function HomePage() {
  return <Home />;
}
