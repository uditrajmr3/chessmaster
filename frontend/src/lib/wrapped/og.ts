import { USERNAME_RE } from "./constants";
import type { WrappedRecord } from "./types";

// Hard-coded English words (match messages/en.json wrapped.persona.title).
// Deliberately NOT locale-aware: OG images use Latin-only fonts.
const BAND: Record<string, string> = {
  midnight: "Midnight", sunrise: "Sunrise", daylight: "Daylight", primetime: "Primetime",
};
const STYLE: Record<string, string> = {
  sacrificer: "Sacrificer", grinder: "Grinder", speedster: "Speedster",
  fortress: "Fortress", allrounder: "Allrounder",
};

const FALLBACK = { headline: "ChessInt Wrapped 2026", sub: "See your chess year" };

export function isValidUsername(u: string): boolean {
  return USERNAME_RE.test(u);
}

export function ogText(
  record: WrappedRecord | null,
  username: string,
): { headline: string; sub: string } {
  if (!record) return { ...FALLBACK };
  const games = record.payload?.totals?.games;
  const name = username.replace(/[^A-Za-z0-9_-]/g, "");
  if (typeof games !== "number" || !name) return { ...FALLBACK };
  const p = record.payload.persona;
  const band = p && BAND[p.band];
  const style = p && STYLE[p.style];
  return {
    headline: `@${name} · ${games.toLocaleString("en-US")} games in 2026`,
    sub: band && style ? `The ${band} ${style}` : FALLBACK.sub,
  };
}
