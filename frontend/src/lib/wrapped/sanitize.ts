// Client-side mirrors of the server validators in backend/app/schemas_wrapped.py.
// Keep in sync: a single field the server rejects fails the whole PUT.

// OPENING_RE character class (ASCII + Latin-1 letters + a few punctuation marks).
const OPENING_DISALLOWED = /[^A-Za-z0-9À-ÖØ-öø-ÿ '’\-,.:()/&+]/g;
// LINKISH_RE. Python's \b is Unicode-aware, so use a lookahead instead of JS \b.
const LINKISH =
  /:\/\/|www\.|[A-Za-z0-9-]+\.(?:com|net|org|io|in|co|ru|xyz|app|dev|me|ly|gg)(?![\p{L}\p{N}_])/iu;
// USERNAME_RE.
const USERNAME = /^[A-Za-z0-9_-]{2,50}$/;

export const OPENING_MAX = 80;

/** Make an opening name acceptable to the server, or null if it can't be. */
export function sanitizeOpeningName(raw: string): string | null {
  const s = raw
    .replace(OPENING_DISALLOWED, " ")
    .replace(/ {2,}/g, " ")
    .trim()
    .slice(0, OPENING_MAX)
    .trim();
  if (!s || LINKISH.test(s)) return null;
  return s;
}

/** True if the server's Username pattern accepts this (after trimming). */
export function isValidUsername(raw: string): boolean {
  return USERNAME.test(raw.trim());
}
