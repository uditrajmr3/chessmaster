// Mirrors backend/app/schemas_wrapped.py field for field.
export type Platform = "chesscom" | "lichess";
export type TimeClass = "bullet" | "blitz" | "rapid" | "classical" | "daily";
export type Band = "midnight" | "sunrise" | "daylight" | "primetime"; // 00-05,05-11,11-17,17-24 local
export type Style = "sacrificer" | "grinder" | "speedster" | "fortress" | "allrounder";
export interface OpeningStat { name: string; games: number; winPct: number }        // name ≤ 80 chars
export interface WrappedPayload {
  v: 1; platform: Platform; username: string; year: 2026; tz: string;           // IANA, ≤ 64
  totals: { games: number; wins: number; losses: number; draws: number; perDay: number };
  peak: { timeClass: TimeClass; rating: number; date: string } | null;          // date YYYY-MM-DD
  streak: number;                                                               // longest win streak
  openings: { white: OpeningStat | null; black: OpeningStat | null };
  clock: { band: Band; afterMidnightPct: number; bestHour: number } | null;     // null if games < 20
  bestWin: { opponent: string; opponentRating: number; ratingGap: number; gameRef: string;
             finalFen: string; date: string } | null;
  nemesis: { opponent: string; losses: number } | null;
  persona: { band: Band; style: Style } | null;                                 // null if games < 20
  move: MoveOfYear | null;                                                      // set only by PUT …/move
}
export interface MoveOfYear {
  kind: "brilliant" | "move"; gameRef: string; ply: number; san: string; fenBefore: string;
  opponent: string; opponentRating: number | null; date: string; timeClass: TimeClass; archive: string | null;
}
export interface WrappedRecord { payload: WrappedPayload; status: "stats_only" | "complete"; updated_at: string }
