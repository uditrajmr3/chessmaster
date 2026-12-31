// Where the label badge sits on the review board (pure, no React).

/** Badge width and height, as a percentage of the board. A square is 12.5. */
export const BADGE_SIZE = 5.6;
const INSET = 0.3;

/**
 * Top-left corner of the badge, in percent of the board: just inside the top-right
 * corner of `square` as seen on screen, so it stays on the board and off the piece's centre.
 */
export function badgePosition(square: string, orientation: "white" | "black"): { left: number; top: number } {
  const file = square.charCodeAt(0) - "a".charCodeAt(0);
  const rank = Number(square[1]) - 1;
  const column = orientation === "white" ? file : 7 - file;
  const row = orientation === "white" ? 7 - rank : rank;
  return { left: (column + 1) * 12.5 - BADGE_SIZE - INSET, top: row * 12.5 + INSET };
}
