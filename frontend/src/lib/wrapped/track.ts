import { readConsent } from "../consent";

/** Consent-gated GA4 event for the Wrapped feature (no-op without consent or gtag). */
export function trackWrapped(name: string, params: Record<string, unknown> = {}): void {
  if (typeof window === "undefined" || readConsent() !== "accepted") return;
  const gtag = (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag;
  if (typeof gtag === "function") gtag("event", name, params);
}
