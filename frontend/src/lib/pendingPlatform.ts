export type SupportedPlatform = "chesscom" | "lichess";

export interface PendingPlatformAccount {
  platform: SupportedPlatform;
  username: string;
  /** Normalized (trimmed, lowercased) signup email that owns this entry. */
  email: string;
  /** Epoch ms when the entry was saved. */
  savedAt: number;
  /** True once an auto-link attempt has failed, so we do not retry on every load. */
  attempted?: boolean;
}

const STORAGE_KEY = "chessint_pending_platform";

/** How long a saved quick-scan handle stays eligible for auto-link/prefill. */
export const PENDING_PLATFORM_TTL_MS = 72 * 60 * 60 * 1000;

function normalizeEmail(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}

function removeEntry(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/** Save a quick-scan platform + username, tied to the signup email, so it can be auto-linked on first verified session. */
export function savePendingPlatform(
  platform: string | null | undefined,
  username: string | null | undefined,
  email: string | null | undefined
): void {
  if (typeof window === "undefined") return;
  const cleanUser = (username ?? "").trim();
  const cleanEmail = normalizeEmail(email);
  if ((platform !== "chesscom" && platform !== "lichess") || !cleanUser || !cleanEmail) return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        platform,
        username: cleanUser,
        email: cleanEmail,
        savedAt: Date.now(),
      } satisfies PendingPlatformAccount)
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/**
 * Read the pending quick-scan entry, only if it belongs to `email` and has not expired.
 * Malformed, legacy (no email/savedAt) and expired entries are removed.
 * An email mismatch returns null but leaves the entry for its real owner.
 */
export function readPendingPlatform(email: string | null | undefined): PendingPlatformAccount | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    let parsed: Partial<PendingPlatformAccount> | null = null;
    try {
      parsed = JSON.parse(raw) as Partial<PendingPlatformAccount>;
    } catch {
      parsed = null;
    }
    const valid =
      !!parsed &&
      (parsed.platform === "chesscom" || parsed.platform === "lichess") &&
      typeof parsed.username === "string" &&
      parsed.username.trim().length > 0 &&
      typeof parsed.email === "string" &&
      parsed.email.length > 0 &&
      typeof parsed.savedAt === "number" &&
      Number.isFinite(parsed.savedAt) &&
      Date.now() - parsed.savedAt < PENDING_PLATFORM_TTL_MS;
    if (!valid || !parsed) {
      removeEntry();
      return null;
    }
    if (parsed.email !== normalizeEmail(email)) return null;
    return {
      platform: parsed.platform as SupportedPlatform,
      username: (parsed.username as string).trim(),
      email: parsed.email as string,
      savedAt: parsed.savedAt as number,
      attempted: parsed.attempted === true,
    };
  } catch {
    // Ignore storage errors
  }
  return null;
}

/** Mark the stored entry as already attempted so a rejected handle is not re-PATCHed on every load. */
export function markPendingPlatformAttempted(): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...parsed, attempted: true }));
  } catch {
    // Ignore storage / parse errors
  }
}

/** Clear stored pending quick-scan platform info after linking or user dismissal. */
export function clearPendingPlatform(): void {
  if (typeof window === "undefined") return;
  removeEntry();
}
