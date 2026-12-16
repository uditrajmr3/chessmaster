import { MIN_GAMES } from "@/lib/wrapped/persona";
import type { WrappedPayload } from "@/lib/wrapped/types";

/** Spec slide ids: 0 loading, 1 year, 2 peak, 3 openings, 4 clock, 5 best win,
 *  6 nemesis, 7 move of the year, 8 persona, 9 share. */
export const MIN_OPENING_GAMES = 5;

/** Slide ids (1-9) shown for a payload, in order. Slide 0 is the loading frame. */
export function visibleSlides(p: WrappedPayload): number[] {
  const thin = p.totals.games < MIN_GAMES;
  const out = [1];
  if (p.peak || p.streak > 0) out.push(2);
  if (openingShown(p.openings.white) || openingShown(p.openings.black)) out.push(3);
  if (!thin && p.clock) out.push(4);
  if (p.totals.wins > 0 && p.bestWin) out.push(5);
  if (!thin && p.nemesis) out.push(6);
  out.push(7);
  if (!thin && p.persona) out.push(8);
  out.push(9);
  return out;
}

export function openingShown(o: WrappedPayload["openings"]["white"]): boolean {
  return o != null && o.games >= MIN_OPENING_GAMES;
}
