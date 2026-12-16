import type { Band } from "./types";

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit",
    });
    fmtCache.set(tz, f);
  }
  return f;
}

function parts(ms: number, tz: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of fmt(tz).formatToParts(new Date(ms))) out[p.type] = p.value;
  return out;
}

/** Local hour 0-23 in the given IANA zone. */
export function localHour(ms: number, tz: string): number {
  return Number(parts(ms, tz).hour) % 24;
}

/** Local calendar date YYYY-MM-DD in the given IANA zone. */
export function localDate(ms: number, tz: string): string {
  const p = parts(ms, tz);
  return `${p.year}-${p.month}-${p.day}`;
}

export function bandOfHour(h: number): Band {
  if (h < 5) return "midnight";
  if (h < 11) return "sunrise";
  if (h < 17) return "daylight";
  return "primetime";
}
