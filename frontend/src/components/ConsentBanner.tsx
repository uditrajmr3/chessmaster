"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { OPEN_CONSENT_EVENT, readConsent, writeConsent, type ConsentChoice } from "@/lib/consent";

/** Slim, non-blocking bottom bar. Shows until a choice is stored; re-opens on `ci:open-consent`. */
export default function ConsentBanner() {
  const t = useTranslations("consent");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // Cookie is only readable client-side; reading after mount avoids a hydration mismatch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(readConsent() === null);
    const reopen = () => setOpen(true);
    window.addEventListener(OPEN_CONSENT_EVENT, reopen);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, reopen);
  }, []);

  if (!open) return null;

  const choose = (c: ConsentChoice) => {
    writeConsent(c);
    setOpen(false);
  };

  return (
    <div
      role="region"
      aria-label={t("label")}
      className="fixed inset-x-0 bottom-0 z-50 flex flex-col gap-2 border-t border-white/10 bg-[#0c1420] px-4 py-3 text-xs text-white/80 shadow-[0_-4px_16px_rgba(0,0,0,0.4)] sm:flex-row sm:items-center sm:justify-between print:hidden"
    >
      <p className="max-w-3xl">
        {t("message")}{" "}
        <Link href="/privacy#cookies" className="underline underline-offset-2 hover:text-white">
          {t("learnMore")}
        </Link>
      </p>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          onClick={() => choose("declined")}
          className="rounded-md border border-white/20 px-3 py-1.5 font-medium hover:bg-white/10"
        >
          {t("decline")}
        </button>
        <button
          type="button"
          onClick={() => choose("accepted")}
          className="rounded-md bg-white px-3 py-1.5 font-medium text-[#080d14] hover:bg-white/90"
        >
          {t("accept")}
        </button>
      </div>
    </div>
  );
}
