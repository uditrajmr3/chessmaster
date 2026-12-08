import { arg, readJson, writeJson, placement } from "./util.ts";

type Step = { ply: number; san: string; by: "player" | "opponent"; eval_after_pov: number };
export type Moment = {
  id: string; game_key: string; ply: number; fen_before: string;
  move_played_san: string; best_move_san: string | null;
  eval_before: number; eval_after: number; swing_cp: number;
  classification: string; game_phase: string; tactical_motifs: string[];
  piece_count: number; side_to_move: string; time_class: string;
  player_rating_bucket?: number; opening_name?: string; result?: string;
  player_color: string; prev: Step[]; next: Step[];
};
export type Candidate = {
  id: string; template: string; templates: string[]; score: number; reasons: string[];
  moment: Moment;
};

const inp = arg("in")!;
const out = arg("out", "out/candidates.json")!;
const limit = Number(arg("limit", "40"));
const motifCap = Number(arg("motif-cap", "2"));
if (!inp) throw new Error("--in required");

const data = readJson(inp);
const moments: Moment[] = data.moments;

function isCollapse(m: Moment): boolean {
  if (m.eval_before < 400) return false;
  const own = m.next.filter((s) => s.by === "player").slice(0, 3);
  return own.some((s) => s.eval_after_pov <= -200);
}

function templatesFor(m: Moment): string[] {
  const t: string[] = [];
  if (isCollapse(m)) t.push("collapse");
  if (m.tactical_motifs.includes("fork") && m.game_phase === "middlegame" && m.piece_count <= 14) t.push("missed_fork");
  if (m.tactical_motifs.includes("back_rank")) t.push("back_rank");
  if (Math.abs(m.swing_cp) >= 400) t.push("puzzle");
  t.push("mood");
  return t;
}

const pool = moments.filter(
  (m) =>
    (m.classification === "blunder" || m.classification === "mistake") &&
    Math.abs(m.swing_cp) >= 300 &&
    m.eval_before >= -300 && m.eval_before <= 600 &&
    m.best_move_san && m.best_move_san !== m.move_played_san,
);

function baseScore(m: Moment): { s: number; r: string[] } {
  const r: string[] = [];
  let s = Math.min(Math.abs(m.swing_cp), 800) / 8; // up to 100
  r.push(`swing ${Math.abs(m.swing_cp)}`);
  if (m.tactical_motifs.length) { s += 25; r.push(`motif ${m.tactical_motifs.join("+")}`); }
  const fit = Math.max(0, 32 - m.piece_count) * 1.2; // fewer pieces = clearer
  s += fit; r.push(`pieces ${m.piece_count}`);
  // rare launch-grid templates are scarce: lift them so the batch always offers them
  const t = templatesFor(m);
  if (t.includes("missed_fork") || t.includes("back_rank")) { s += 80; r.push(`rare template ${t[0] === "collapse" ? t[1] : t[0]}`); }
  return { s, r };
}

const scored = pool.map((m) => ({ m, ...baseScore(m) })).sort((a, b) => b.s - a.s);

const chosen: Candidate[] = [];
const games = new Set<string>();
const boards = new Set<string>();
const motifCount: Record<string, number> = {};
const phaseCount: Record<string, number> = {};
const remaining = [...scored];

while (chosen.length < limit && remaining.length) {
  // phase variety: penalise phases already well represented
  let bestIdx = -1, bestVal = -Infinity;
  for (let i = 0; i < remaining.length; i++) {
    const { m, s } = remaining[i];
    if (games.has(m.game_key) || boards.has(placement(m.fen_before))) continue;
    if (m.tactical_motifs.some((x) => (motifCount[x] ?? 0) >= motifCap)) continue;
    const v = s - 4 * (phaseCount[m.game_phase] ?? 0);
    if (v > bestVal) { bestVal = v; bestIdx = i; }
  }
  if (bestIdx < 0) break;
  const { m, r } = remaining.splice(bestIdx, 1)[0];
  const templates = templatesFor(m);
  games.add(m.game_key); boards.add(placement(m.fen_before));
  for (const x of m.tactical_motifs) motifCount[x] = (motifCount[x] ?? 0) + 1;
  phaseCount[m.game_phase] = (phaseCount[m.game_phase] ?? 0) + 1;
  const reasons = [...r, `phase ${m.game_phase}`, ...(templates.includes("collapse") ? ["collapse: +400 to -200 in 3 own moves"] : [])];
  chosen.push({ id: m.id, template: templates[0], templates, score: Math.round(bestVal * 10) / 10, reasons, moment: m });
}

chosen.sort((a, b) => b.score - a.score);
writeJson(out, chosen);
const hist: Record<string, number> = {};
for (const c of chosen) for (const t of c.templates) hist[t] = (hist[t] ?? 0) + 1;
console.log(`pool ${pool.length} -> ${chosen.length} candidates; per template (any tag):`, hist);
console.log("primary:", chosen.reduce((a: Record<string, number>, c) => ((a[c.template] = (a[c.template] ?? 0) + 1), a), {}));
