import { readConsent } from "../consent";

export type WrappedEvent =
  | "wrapped_entry_click" | "wrapped_start" | "wrapped_ready" | "wrapped_slide_view" | "wrapped_card_download"
  | "wrapped_share_click" | "wrapped_follow_click" | "wrapped_signup_click" | "wrapped_error";

/** The one consent-gated GA4 helper for Wrapped (no-op without consent or gtag). */
export function track(event: WrappedEvent, params: Record<string, unknown> = {}): void {
  if (typeof window === "undefined" || readConsent() !== "accepted") return;
  const gtag = (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag;
  if (typeof gtag === "function") gtag("event", event, params);
}
