import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import WrappedRunner from "@/components/wrapped/WrappedRunner";
import { USERNAME_RE } from "@/lib/wrapped/constants";

type Params = { locale: string; platform: string; username: string };

function decode(s: string): string {
  try { return decodeURIComponent(s); } catch { return s; }
}

// Per-user pages are thin, auto-generated and show third-party usernames: never indexed.
export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, username } = await params;
  const name = decode(username);
  const t = await getTranslations({ locale, namespace: "wrapped" });
  const title = USERNAME_RE.test(name) ? t("userMetaTitle", { username: name }) : t("metaOgTitle");
  return {
    title,
    openGraph: { title, description: t("metaOgDescription") },
    robots: { index: false, follow: true },
  };
}

export default async function WrappedUserPage({ params }: { params: Promise<Params> }) {
  const { locale, platform, username } = await params;
  setRequestLocale(locale);
  return <WrappedRunner platform={platform} username={decode(username)} />;
}
