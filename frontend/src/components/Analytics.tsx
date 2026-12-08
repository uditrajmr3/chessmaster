"use client";

import { useEffect, useState } from "react";
import Script from "next/script";
import {
  CONSENT_CHANGE_EVENT,
  clearGaCookies,
  readConsent,
  type ConsentChoice,
} from "@/lib/consent";

/**
 * Google Analytics 4 — renders nothing unless NEXT_PUBLIC_GA_ID is set AND the
 * visitor has accepted analytics cookies (`ci_consent=accepted`). Declining
 * after accepting disables GA for the session and clears its cookies.
 */
export default function Analytics() {
  const gaId = process.env.NEXT_PUBLIC_GA_ID;
  const [consent, setConsent] = useState<ConsentChoice | null>(null);

  useEffect(() => {
    // Cookie is only readable client-side; reading after mount avoids a hydration mismatch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setConsent(readConsent());
    const onChange = (e: Event) => setConsent((e as CustomEvent<ConsentChoice>).detail);
    window.addEventListener(CONSENT_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CONSENT_CHANGE_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (!gaId || consent === null) return;
    // GA's documented opt-out flag; also covers a script already loaded this session.
    (window as unknown as Record<string, boolean>)[`ga-disable-${gaId}`] = consent !== "accepted";
    if (consent === "declined") clearGaCookies();
  }, [consent, gaId]);

  if (!gaId || consent !== "accepted") return null;

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
        strategy="afterInteractive"
      />
      <Script id="ga4-init" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${gaId}');
        `}
      </Script>
    </>
  );
}
