import { spawn, ChildProcessWithoutNullStreams } from "node:child_process";
import { Chess } from "chess.js";
import { arg, readJson, writeJson } from "./util.ts";
import type { Candidate } from "./pick.ts";

const SF = process.env.STOCKFISH ?? "/opt/homebrew/bin/stockfish";

class Engine {
  p: ChildProcessWithoutNullStreams;
  buf = "";
  waiters: { re: RegExp; res: (l: string[]) => void; lines: string[] }[] = [];
  constructor() {
    this.p = spawn(SF);
    this.p.stdout.on("data", (d) => {
      this.buf += d.toString();
      let i;
      while ((i = this.buf.indexOf("\n")) >= 0) {
        const line = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(i + 1);
        const w = this.waiters[0];
        if (!w) continue;
        w.lines.push(line);
        if (w.re.test(line)) { this.waiters.shift(); w.res(w.lines); }
      }
    });
  }
  send(c: string) { this.p.stdin.write(c + "\n"); }
  wait(re: RegExp): Promise<string[]> {
    return new Promise((res) => this.waiters.push({ re, res, lines: [] }));
  }
  async init() {
    const w = this.wait(/^uciok/); this.send("uci"); await w;
    this.send("setoption name Threads value 1");
    this.send("setoption name Hash value 64");
    const r = this.wait(/^readyok/); this.send("isready"); await r;
  }
  async search(fen: string, depth: number, multipv: number, searchmoves?: string) {
    this.send(`setoption name MultiPV value ${multipv}`);
    this.send("ucinewgame");
    this.send(`position fen ${fen}`);
    const w = this.wait(/^bestmove/);
    this.send(`go depth ${depth}${searchmoves ? ` searchmoves ${searchmoves}` : ""}`);
    const lines = await w;
    const pvs: Record<number, { cp: number; pv: string[]; depth: number }> = {};
    for (const l of lines) {
      const m = l.match(/^info depth (\d+).* multipv (\d+) score (cp|mate) (-?\d+).* pv (.+)$/);
      if (!m) continue;
      const d = Number(m[1]), k = Number(m[2]);
      const v = Number(m[4]);
      const cp = m[3] === "cp" ? v : (v > 0 ? 10000 - v : -10000 - v);
      if (!pvs[k] || d >= pvs[k].depth) pvs[k] = { cp, pv: m[5].split(" "), depth: d };
    }
    return pvs;
  }
  async quit() {
    this.send("quit");
    await new Promise((r) => this.p.once("exit", r));
  }
}

const clamp = (x: number) => Math.max(-1000, Math.min(1000, x));
const uci = (c: Chess, from: string, to: string, promo?: string) => from + to + (promo ?? "");

function sanLine(fen: string, ucis: string[], n: number): string[] {
  const c = new Chess(fen); const out: string[] = [];
  for (const u of ucis.slice(0, n)) {
    try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; }
  }
  return out;
}

async function main() {
  const inp = arg("in")!, out = arg("out", "out/verified.json")!, depth = Number(arg("depth", "22"));
  const cands: Candidate[] = readJson(inp);
  const eng = new Engine();
  const verified: any[] = [], dropped: { id: string; reason: string }[] = [];
  try {
    await eng.init();
    for (const c of cands) {
      const m = c.moment;
      const drop = (reason: string) => { dropped.push({ id: c.id, reason }); };
      let playedMv, bestMv;
      const ch = new Chess();
      try { ch.load(m.fen_before); } catch { drop("illegal_fen"); continue; }
      try { playedMv = new Chess(m.fen_before).move(m.move_played_san); } catch { drop("illegal_played"); continue; }
      try { bestMv = new Chess(m.fen_before).move(m.best_move_san!); } catch { drop("illegal_best"); continue; }
      const playedU = uci(ch, playedMv.from, playedMv.to, playedMv.promotion);
      const bestU = uci(ch, bestMv.from, bestMv.to, bestMv.promotion);

      const pvs = await eng.search(m.fen_before, depth, 2);
      const p1 = pvs[1], p2 = pvs[2];
      if (!p1) { drop("engine_no_result"); continue; }
      let bestCp = p1.cp, bestInEngine = p1.pv[0] === bestU;
      let bestSource = "pv1";
      if (!bestInEngine) {
        if (p2 && p2.pv[0] === bestU) { bestCp = p2.cp; bestSource = "pv2"; }
        else { const s = await eng.search(m.fen_before, depth, 1, bestU); bestCp = s[1]?.cp ?? -99999; bestSource = "searchmoves"; }
        if (p1.cp - bestCp > 30) { drop(`best_move_disagrees (${p1.pv[0]} ${p1.cp} vs ${bestU} ${bestCp})`); continue; }
      }
      const gap = p2 ? p1.cp - p2.cp : 9999;

      // after played move: opponent to move
      const after = new Chess(m.fen_before); after.move(m.move_played_san);
      let playedCp: number;
      if (playedU === p1.pv[0]) playedCp = p1.cp;
      else if (p2 && p2.pv[0] === playedU) playedCp = p2.cp;
      else {
        if (after.isCheckmate()) playedCp = -10000;
        else if (after.isGameOver()) playedCp = 0;
        else { const s = await eng.search(after.fen(), depth, 1); playedCp = -(s[1]?.cp ?? 0); }
      }
      const swing = clamp(bestCp) - clamp(playedCp);
      if (swing < 250) { drop(`swing_too_small (${swing})`); continue; }

      const templates = c.templates.filter((t) => !(t === "puzzle" && gap < 150));
      if (!templates.length) { drop("no_template"); continue; }
      verified.push({
        ...c, templates, template: templates[0],
        verify: { depth, best_cp: bestCp, played_cp: playedCp, swing, gap_pv1_pv2: gap, best_source: bestSource,
          engine_best_uci: p1.pv[0], pv1_san: sanLine(m.fen_before, p1.pv, 6),
          best_line_san: sanLine(m.fen_before, bestU === p1.pv[0] ? p1.pv : [bestU], 6),
          dropped_puzzle_tag: c.templates.includes("puzzle") && gap < 150 },
      });
    }
  } finally {
    await eng.quit();
  }
  writeJson(out, verified);
  const hist: Record<string, number> = {};
  for (const d of dropped) { const k = d.reason.replace(/ \(.*/, ""); hist[k] = (hist[k] ?? 0) + 1; }
  const tpl: Record<string, number> = {};
  for (const v of verified) for (const t of v.templates) tpl[t] = (tpl[t] ?? 0) + 1;
  console.log(`verified ${verified.length}/${cands.length}; drops:`, hist, "templates:", tpl);
  writeJson(out.replace(/\.json$/, ".dropped.json"), dropped);
}
main();
