"use client";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { track } from "@/lib/wrapped/analytics";

export type WrappedEntrySource = "landing" | "nav" | "footer";

/** Locale-aware link to /wrapped that fires the consent-gated `wrapped_entry_click`. */
export default function WrappedLink({
  source, className, children,
}: { source: WrappedEntrySource; className?: string; children: ReactNode }) {
  return (
    <Link href="/wrapped" className={className} onClick={() => track("wrapped_entry_click", { source })}>
      {children}
    </Link>
  );
}
