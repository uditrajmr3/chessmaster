import { readConsent } from "@/lib/consent";

export type InstagramPlacement = "footer" | "game_review";

export const INSTAGRAM_URL = "https://www.instagram.com/vaani.checkmate/";

export function instagramHref(placement: InstagramPlacement): string {
  const medium = placement === "footer" ? "footer" : "game_review";
  return `${INSTAGRAM_URL}?utm_source=chessint&utm_medium=${medium}`;
}

/** Fires GA4 `instagram_click`, only when analytics consent was accepted and gtag is loaded. */
export function trackInstagramClick(placement: InstagramPlacement): void {
  if (typeof window === "undefined" || readConsent() !== "accepted") return;
  const gtag = (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag;
  if (typeof gtag === "function") gtag("event", "instagram_click", { placement });
}
