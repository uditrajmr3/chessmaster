import { BookOpen } from "lucide-react";
import { BADGE_SIZE, badgePosition } from "@/lib/moveBadge";
import type { ReviewLabel } from "@/lib/greatMoves";

// Only labels worth pointing at; excellent and good get no badge.
const FILL: Partial<Record<NonNullable<ReviewLabel>, string>> = {
  brilliant: "fill-cyan-300",
  great: "fill-blue-300",
  best: "fill-green-400",
  book: "fill-amber-300",
  inaccuracy: "fill-yellow-400",
  miss: "fill-rose-400",
  mistake: "fill-orange-400",
  blunder: "fill-red-400",
};

/** The last move's label, on its destination square. Sits over a relative board wrapper. */
export default function MoveBadge({
  label, symbol, square, orientation,
}: {
  label: ReviewLabel;
  symbol: string;
  square: string;
  orientation: "white" | "black";
}) {
  const fill = label ? FILL[label] : undefined;
  if (!fill || !square) return null;
  const { left, top } = badgePosition(square, orientation);
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      data-testid="move-badge"
      data-label={label}
      className="pointer-events-none absolute z-10 drop-shadow-md"
      style={{ left: `${left}%`, top: `${top}%`, width: `${BADGE_SIZE}%`, height: `${BADGE_SIZE}%` }}
    >
      <circle cx="10" cy="10" r="10" className={fill} />
      {label === "book" ? (
        <BookOpen x={4} y={4} width={12} height={12} className="text-slate-950" strokeWidth={2.5} />
      ) : (
        <text x="10" y="10.5" textAnchor="middle" dominantBaseline="central" className="fill-slate-950 font-mono text-[12px] font-extrabold">
          {symbol}
        </text>
      )}
    </svg>
  );
}
