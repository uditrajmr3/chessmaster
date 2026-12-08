// Dev helper: print material swing along each verified candidate's engine line (no engine needed).
import { Chess } from "chess.js";
import { arg, readJson } from "./util.ts";

const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
/** Net material gained by the side to move after each ply of `line` (positive = good for the mover). */
export function materialAlong(fen: string, line: string[]): number[] {
  const c = new Chess(fen); let net = 0; const out: number[] = [];
  line.forEach((san, i) => {
    const mv = c.move(san);
    if (mv.captured) net += (i % 2 === 0 ? 1 : -1) * VAL[mv.captured];
    out.push(net);
  });
  return out;
}

if (process.argv[1].endsWith("inspect.ts")) {
  const v: any[] = readJson(arg("in", "out/verified.json")!);
  for (const c of v) {
    const m = c.moment, vv = c.verify;
    console.log(c.id, c.templates.join("+"), m.account, m.game_phase, m.tactical_motifs.join("+") || "-", m.player_color[0], `played ${m.move_played_san} (${vv.played_cp}) best ${m.best_move_san} (${vv.best_cp}) gap ${vv.gap_pv1_pv2}`, "|", vv.best_line_san.join(" "), "|", materialAlong(m.fen_before, vv.best_line_san).join(","));
  }
}
