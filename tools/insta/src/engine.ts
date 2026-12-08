import { spawn, ChildProcessWithoutNullStreams } from "node:child_process";

const SF = process.env.STOCKFISH ?? "/opt/homebrew/bin/stockfish";

export class Engine {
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
