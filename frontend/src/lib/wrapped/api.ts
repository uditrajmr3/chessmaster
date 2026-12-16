import { API_BASE } from "../api";
import type { MoveOfYear, Platform, WrappedPayload, WrappedRecord } from "./types";

export type PutMoveResult = "ok" | "conflict" | "rejected";
export type PutStatsResult = "ok" | "conflict" | "limited" | "blocked";

const base = (p: Platform, u: string) =>
  `${API_BASE}/public/wrapped/${p}/${encodeURIComponent(u.toLowerCase())}`;

const JSON_HEADERS = { "Content-Type": "application/json" };

/** 404 (no record, or blocked) -> null. Any other failure throws. */
export async function getWrapped(
  p: Platform, u: string, signal?: AbortSignal,
): Promise<WrappedRecord | null> {
  const res = await fetch(base(p, u), { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Wrapped GET failed: ${res.status}`);
  return (await res.json()) as WrappedRecord;
}

/** 2xx ok; 409 conflict; 429 limited; 403 blocked. Other statuses and network errors throw. */
export async function putStats(
  p: Platform, u: string, payload: WrappedPayload, signal?: AbortSignal,
): Promise<PutStatsResult> {
  const res = await fetch(base(p, u), {
    method: "PUT", headers: JSON_HEADERS, body: JSON.stringify(payload), signal,
  });
  if (res.ok) return "ok";
  if (res.status === 409) return "conflict";
  if (res.status === 429) return "limited";
  if (res.status === 403) return "blocked";
  throw new Error(`Wrapped PUT failed: ${res.status}`);
}

/** 2xx ok; 409 conflict (record already has a move); anything else, incl. network errors, rejected. */
export async function putMove(
  p: Platform, u: string, move: MoveOfYear, signal?: AbortSignal,
): Promise<PutMoveResult> {
  try {
    const res = await fetch(`${base(p, u)}/move`, {
      method: "PUT", headers: JSON_HEADERS, body: JSON.stringify(move), signal,
    });
    if (res.ok) return "ok";
    if (res.status === 409) return "conflict";
    return "rejected";
  } catch {
    return "rejected";
  }
}
