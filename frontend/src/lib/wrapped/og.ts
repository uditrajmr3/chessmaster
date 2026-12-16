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
  const raw = record.payload?.totals?.games;
  const name = username.replace(/[^A-Za-z0-9_-]/g, "");
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0 || !isValidUsername(name)) {
    return { ...FALLBACK };
  }
  const games = Math.floor(raw);
  const p = record.payload.persona;
  const band = p && Object.hasOwn(BAND, p.band) ? BAND[p.band] : undefined;
  const style = p && Object.hasOwn(STYLE, p.style) ? STYLE[p.style] : undefined;
  return {
    headline: `@${name} · ${games.toLocaleString("en-US")} ${games === 1 ? "game" : "games"} in 2026`,
    sub: band && style ? `The ${band} ${style}` : FALLBACK.sub,
  };
}

function backendBase(): string {
  return (
    process.env.BACKEND_URL ||
    (process.env.NODE_ENV === "production" ? "http://api:8000" : "http://localhost:8000")
  );
}

/** Server-side fetch of a Wrapped record straight from the backend (not the relative /api proxy). */
export async function loadOgRecord(
  platform: string,
  username: string,
  fetchImpl: typeof fetch = fetch,
): Promise<WrappedRecord | null> {
  try {
    if (platform !== "chesscom" && platform !== "lichess") return null;
    if (!isValidUsername(username)) return null;
    const res = await fetchImpl(
      `${backendBase()}/api/public/wrapped/${platform}/${encodeURIComponent(username.toLowerCase())}`,
      { signal: AbortSignal.timeout(3000), next: { revalidate: 3600 } } as RequestInit,
    );
    if (res.status !== 200) return null;
    return (await res.json()) as WrappedRecord;
  } catch {
    return null;
  }
}
