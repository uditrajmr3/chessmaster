"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { openConsentSettings } from "@/lib/consent";

const LINKS = [
  { href: "/privacy", key: "privacy" },
  { href: "/terms", key: "terms" },
  { href: "/refund-policy", key: "refunds" },
  { href: "/data-sharing", key: "dataSharing" },
  { href: "/contact", key: "contact" },
] as const;

/** Slim legal link row: Privacy · Terms · Refunds · Data sharing · Contact · Cookie settings. */
export default function LegalLinks({ className = "" }: { className?: string }) {
  const t = useTranslations("legalFooter");
  return (
    <nav aria-label={t("label")} className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 ${className}`}>
      {LINKS.map((l, i) => (
        <span key={l.key} className="inline-flex items-center gap-2">
          {i > 0 && <span aria-hidden="true">·</span>}
          <Link href={l.href} className="underline-offset-2 hover:underline">
            {t(l.key)}
          </Link>
        </span>
      ))}
      <span aria-hidden="true">·</span>
      <button type="button" onClick={openConsentSettings} className="underline-offset-2 hover:underline">
        {t("cookieSettings")}
      </button>
    </nav>
  );
}
