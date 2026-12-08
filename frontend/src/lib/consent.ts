/**
 * Analytics consent. Choice lives in the `ci_consent` cookie
 * ("accepted" | "declined", 1 year, SameSite=Lax). Absent = not yet asked.
 */
export type ConsentChoice = "accepted" | "declined";

export const CONSENT_COOKIE = "ci_consent";
/** Dispatch on window to re-open the banner (used by the footer "Cookie settings" link). */
export const OPEN_CONSENT_EVENT = "ci:open-consent";
/** Fired on window after the choice changes; detail = ConsentChoice. */
export const CONSENT_CHANGE_EVENT = "ci:consent-change";

export function readConsent(): ConsentChoice | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(new RegExp(`(?:^|; )${CONSENT_COOKIE}=([^;]*)`));
  return m && (m[1] === "accepted" || m[1] === "declined") ? m[1] : null;
}

export function writeConsent(choice: ConsentChoice): void {
  document.cookie = `${CONSENT_COOKIE}=${choice}; Max-Age=31536000; Path=/; SameSite=Lax`;
  window.dispatchEvent(new CustomEvent(CONSENT_CHANGE_EVENT, { detail: choice }));
}

/** Re-open the consent banner from anywhere (e.g. footer link). */
export function openConsentSettings(): void {
  window.dispatchEvent(new Event(OPEN_CONSENT_EVENT));
}

/** Remove GA cookies (_ga, _ga_XXXX, _gid) for this host and its parent domain. */
export function clearGaCookies(): void {
  const host = window.location.hostname;
  const parts = host.split(".");
  const domains = [host, ...(parts.length > 2 ? [parts.slice(-2).join(".")] : [])].flatMap((d) => [d, `.${d}`]);
  for (const c of document.cookie.split("; ")) {
    const name = c.split("=")[0];
    if (!/^(_ga|_gid|_gat)/.test(name)) continue;
    for (const d of domains) {
      document.cookie = `${name}=; Max-Age=0; Path=/; Domain=${d}`;
    }
    document.cookie = `${name}=; Max-Age=0; Path=/`;
  }
}
