import { stripLocale } from "@/i18n/routing";

export const FEEDBACK_KINDS = ["feature", "like", "dislike", "improvement", "broken"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const FEEDBACK_AREAS = [
  "app", "dashboard", "games", "weaknesses", "report", "puzzles",
  "openings", "position", "learn", "wrapped", "other",
] as const;
export type FeedbackArea = (typeof FEEDBACK_AREAS)[number];

export const FEEDBACK_STATUSES = ["new", "planned", "done", "dismissed"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

const PATH_AREAS: Record<string, FeedbackArea> = {
  games: "games", weaknesses: "weaknesses", report: "report", puzzles: "puzzles",
  openings: "openings", "position-analyzer": "position", learn: "learn", wrapped: "wrapped",
};

/** The area a page belongs to, or "" when it maps to none. */
export function areaFromPath(path: string | null): FeedbackArea | "" {
  if (!path?.startsWith("/")) return "";
  const clean = stripLocale(path.split(/[?#]/)[0]);
  if (clean === "/") return "dashboard";
  return PATH_AREAS[clean.split("/")[1]] ?? "";
}
