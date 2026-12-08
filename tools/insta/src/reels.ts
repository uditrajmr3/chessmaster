// Builds the 4 launch reels (posts 2, 4, 6, 9) from out/verified.json + Stockfish, renders them, and updates out/launch-plan.json.
// Every eval badge is a depth-18 Stockfish value (player POV); every move is replayed through chess.js.
//   tsx src/reels.ts [--only collapse|puzzle|back-rank|capablanca]
import { Chess } from "chess.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Engine } from "./engine.ts";
import { arg, readJson, writeJson } from "./util.ts";
import { renderReel, checkStills, type ReelSpec, type Scene } from "./reel.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const HASH = "#chess #chesstactics #chesspuzzle #chessindia #chessimprovement";
const SIGN = "-- Vaani, ChessInt's official page";
const DEPTH = 18;
const verified: any[] = readJson("out/verified.json");
const cand = (id: string) => { const c = verified.find((v) => v.id === id); if (!c) throw new Error(`candidate ${id} missing`); return c; };
const lines = (...xs: string[]) => xs.join("\n");

const eng = new Engine();
const memo = new Map<string, string>();
/** Player-POV badge text from a depth-18 search ("+6.5", "-7.2", "M3", "-M2", "#" when already mated). */
async function badge(fen: string, pov: "w" | "b"): Promise<string> {
  const k = fen + pov;
  if (memo.has(k)) return memo.get(k)!;
  const c = new Chess(fen);
  let out: string;
  if (c.isCheckmate()) out = c.turn() === pov ? "-#" : "#";
  else {
    const r = await eng.search(fen, DEPTH, 1);
    const cp = r[1].cp * (c.turn() === pov ? 1 : -1);
    out = Math.abs(cp) > 9000 ? `${cp < 0 ? "-" : ""}M${10000 - Math.abs(cp)}` : `${cp >= 0 ? "+" : "-"}${(Math.abs(cp) / 100).toFixed(1)}`;
  }
  memo.set(k, out);
  return out;
}
const cpOf = async (fen: string, pov: "w" | "b") => { const c = new Chess(fen); const r = await eng.search(fen, DEPTH, 1); return r[1].cp * (c.turn() === pov ? 1 : -1); };
const sideName = (fen: string) => (fen.split(" ")[1] === "w" ? "White" : "Black");
const mv = (fen: string, san: string) => new Chess(fen).move(san);
const after = (fen: string, san: string) => { const c = new Chess(fen); c.move(san); return c.fen(); };

const CLOSE = (title: string, body?: string, holdMs = 3200): Scene => ({ fen: "", close: true, title, body, holdMs });

// ---------------------------------------------------------------- post 2: collapse
async function collapse(): Promise<ReelSpec> {
  const c = cand("5f7030db6b88"), m = c.moment, fen0: string = m.fen_before, pov = m.player_color === "white" ? "w" : "b", flip = pov === "b";
  const seq: { san: string; own: boolean }[] = [{ san: m.move_played_san, own: true }, ...m.next.slice(0, 5).map((x: any) => ({ san: x.san, own: x.by === "player" }))];
  if (seq.filter((s) => s.own).length !== 3) throw new Error("expected 3 own moves in the shown line");
  const start = await badge(fen0, pov);
  const startCp = await cpOf(fen0, pov);
  let fen = fen0, prev = start;
  const scenes: Scene[] = [{ fen: fen0, flip, title: `${start}. Three moves later: lost.`, body: `${sideName(fen0)} to move and winning.\nWatch the eval.`, eval: start, holdMs: 3000 }];
  let lastCp = startCp;
  for (const s of seq) {
    const nf = after(fen, s.san), e = await badge(nf, pov), mm = mv(fen, s.san);
    lastCp = await cpOf(nf, pov);
    scenes.push({ fen, flip, move: { san: s.san }, eval: e, evalFrom: prev, animMs: 400, holdMs: 1300,
      title: `${s.own ? sideName(fen) : sideName(fen)} plays ${s.san}${s === seq[0] ? "?" : ""}`,
      body: s === seq[0] ? "The turning point." : s.own ? "The slide continues." : "White takes advantage.",
      highlights: [{ square: mm.to, tone: s.own ? "bad" : "threat" }] });
    fen = nf; prev = e;
  }
  if (!(startCp >= 400 && lastCp <= -200)) throw new Error(`collapse claim fails: start ${startCp}, end ${lastCp}`);
  const best = mv(fen0, m.best_move_san);
  scenes.push({ fen: fen0, flip, title: `${m.best_move_san} kept it winning.`, body: `The move before the slide: ${m.best_move_san}.\nStill ${start}.`, eval: start,
    arrows: [{ from: best.from, to: best.to, tone: "good" }], highlights: [{ square: best.to, tone: "good" }], holdMs: 4000 });
  scenes.push(CLOSE("What would you have played?", undefined, 3000));
  return { slug: "collapse", scenes, candidates: [c.id], coverScene: 0,
    notes: { start_cp: startCp, end_cp: lastCp, depth: DEPTH, line: seq.map((s) => s.san), missed: m.best_move_san },
    caption: lines(`${start}. Three moves later: lost.`, `One move (${m.move_played_san}) and the whole position flipped. ${m.best_move_san} kept the win.`, "Engine-checked, from a real club game. Names removed.", "What would you have played?", "", HASH),
    alt: `Reel: ${sideName(fen0)} is winning (${start}) but plays ${m.move_played_san}, and within three of its own moves the engine eval falls to ${scenes[scenes.length - 3].eval}. The missed move was ${m.best_move_san}. Start position FEN ${fen0}.` };
}

// ---------------------------------------------------------------- post 4: puzzle
async function puzzle(): Promise<ReelSpec> {
  const c = cand("dd3fa87f6054"), m = c.moment, fen0: string = m.fen_before, pov = m.player_color === "white" ? "w" : "b", flip = pov === "b";
  const line: string[] = c.verify.best_line_san.slice(0, 3);
  if (line[0] !== m.best_move_san) throw new Error("line must start with the best move");
  if (c.verify.gap_pv1_pv2 < 400 || c.verify.played_cp > -9000) throw new Error("puzzle claims no longer hold");
  // claim in the explanation line: even the plain queen trade leaves Black clearly winning
  const trade = new Chess(fen0); trade.move("Qxg7"); trade.move("Qxg7+"); trade.move("Kxg7");
  if ((await cpOf(trade.fen(), pov)) < 300) throw new Error("trade-line claim fails");
  const side = sideName(fen0);
  const scenes: Scene[] = [{ fen: fen0, flip, title: `${side} to move. The player missed it. You?`, countdown: true, holdMs: 5500 }];
  let fen = fen0, prev: string | undefined;
  const bodies = [`${m.best_move_san} takes the rook and stays winning.\nThe player's ${m.move_played_san} got mated.`, "White gives check.", "Black is still winning."];
  for (let i = 0; i < line.length; i++) {
    const nf = after(fen, line[i]), e = await badge(nf, pov), mm = mv(fen, line[i]);
    scenes.push({ fen, flip, move: { san: line[i] }, eval: e, evalFrom: prev, animMs: 400, holdMs: i === 0 ? 2600 : 1500,
      title: i === 0 ? `${line[i]}!` : `${i % 2 ? "White" : "Black"} plays ${line[i]}`, body: bodies[i],
      highlights: [{ square: mm.to, tone: i % 2 === 0 ? "good" : "threat" }] });
    fen = nf; prev = e;
  }
  scenes.push(CLOSE("Want puzzles from your own blunders?", "Free. Link in bio."));
  return { slug: "puzzle", scenes, candidates: [c.id], coverScene: 0,
    notes: { motif_tag: m.tactical_motifs, depth: DEPTH, line, played: m.move_played_san, gap_pv1_pv2: c.verify.gap_pv1_pv2 },
    caption: lines(`${side} to move. The player missed it. Can you find the move?`, "Pause on the first frame. The answer comes at 6 seconds.", "A real game position, engine-checked.", `Want puzzles from your own blunders? Free, link in bio. ${SIGN}`, "", HASH),
    alt: `Reel puzzle: ${side} to move, FEN ${fen0}. The answer is ${m.best_move_san}, winning a rook; the player instead played ${m.move_played_san} and was mated.` };
}

// ---------------------------------------------------------------- post 6: back rank
async function backRank(): Promise<ReelSpec> {
  const c = cand("e7331f9ee462"), m = c.moment, fen0: string = m.fen_before, pov = m.player_color === "white" ? "w" : "b", flip = pov === "b";
  const line: string[] = c.verify.best_line_san.slice(0, 4);
  if (!c.templates.includes("back_rank") || line[0] !== m.best_move_san) throw new Error("back-rank candidate changed");
  // claim: Ra8+ leaves Rd8 as the only legal reply, and the rook then falls
  const t = new Chess(fen0); t.move(line[0]);
  const replies = t.moves();
  if (replies.length !== 1 || replies[0] !== line[1]) throw new Error(`claim "the rook has to block" fails: ${replies.join(",")}`);
  const ch = new Chess(fen0); ch.move(m.move_played_san);
  const lose = ch.moves({ verbose: true }).find((x) => x.to === "a6" && x.captured === "r");
  if (!lose) throw new Error("expected ...Rxa6 after the played move");
  const lineFull = [m.move_played_san, lose.san];
  const start = await badge(fen0, pov);
  const scenes: Scene[] = [{ fen: fen0, flip, title: "Back rank. Again.", body: `${sideName(fen0)} to move. What wins here?`, eval: start, holdMs: 3500 }];
  let fen = fen0, prev = start;
  const addPly = async (san: string, extra: Partial<Scene>, tone: "bad" | "good" | "threat") => {
    const nf = after(fen, san), e = await badge(nf, pov), mm = mv(fen, san);
    scenes.push({ fen, flip, move: { san }, eval: e, evalFrom: prev, animMs: 400, holdMs: 1500, highlights: [{ square: mm.to, tone }], ...extra });
    fen = nf; prev = e;
  };
  await addPly(lineFull[0], { title: `The player: ${lineFull[0]}?`, body: "It grabs a pawn and leaves\nthe rook on a6 hanging.", holdMs: 1800 }, "bad");
  await addPly(lineFull[1], { title: "Black takes the rook.", body: "Down a rook after one move." }, "bad");
  const best = mv(fen0, line[0]);
  scenes.push({ fen: fen0, flip, title: "The missed idea.", body: "Black's king has no luft.\nOne rook check decides it.", eval: start, arrows: [{ from: best.from, to: best.to, tone: "good" }], highlights: [{ square: best.to, tone: "good" }], holdMs: 2400 });
  fen = fen0; prev = start;
  await addPly(line[0], { title: `${line[0]}!`, body: "Check on the back rank.", holdMs: 1700 }, "good");
  await addPly(line[1], { title: "The rook has to block.", body: "No other way to stop it.", holdMs: 1500 }, "threat");
  await addPly(line[2], { title: `${line[2]} wins the rook.`, body: "The blocker falls for free.", holdMs: 2300 }, "good");
  scenes.push(CLOSE("Make luft.", "That's the post."));
  return { slug: "back-rank", scenes, candidates: [c.id], coverScene: 0,
    notes: { depth: DEPTH, played: lineFull, best_line: line, start },
    caption: lines("Back rank. Again.", `${sideName(fen0)} was winning (${start}). One greedy pawn grab and the rook on a6 was gone.`, `The better idea: ${line[0]} with a back-rank check, then ${line[2]} wins a rook.`, "Make luft. That's the post.", "", HASH),
    alt: `Reel: ${sideName(fen0)} to move, FEN ${fen0}. ${m.best_move_san} wins a rook through a back-rank check; the player played ${m.move_played_san} and lost a rook instead.` };
}

// ---------------------------------------------------------------- post 9: Capablanca
async function capablanca(): Promise<ReelSpec> {
  const pgn = readFileSync(join(HERE, "../assets/pgn/capablanca-tartakower-ny1924.pgn"), "utf8");
  const g = new Chess(); g.loadPgn(pgn);
  const H = g.header();
  if (H.Result !== "1-0" || !/Capablanca/.test(H.White ?? "") || !/Tartakower/.test(H.Black ?? "") || H.Event !== "New York") throw new Error("PGN header is not Capablanca-Tartakower, New York");
  if (!/^1\.d4 e6 2\.Nf3 f5 3\.c4 Nf6 4\.Bg5/.test(pgn.split("\n\n")[1].replace(/\s+/g, " "))) throw new Error("opening does not match the published game");
  const hist = g.history({ verbose: true });
  if (hist.length !== 103 || !hist.at(-1)!.san.startsWith("d6")) throw new Error("unexpected game length");
  const fens: string[] = [new Chess().fen()]; const c = new Chess(); hist.forEach((x) => { c.move(x.san); fens.push(c.fen()); });
  const ply = (moveNo: number, white: boolean) => (moveNo - 1) * 2 + (white ? 0 : 1);
  const CREDIT = "Capablanca–Tartakower, New York 1924";
  // engine check: every shown king move is the engine's first or second choice at depth 18 and keeps a clear plus
  for (const n of [35, 36, 38, 39, 44, 47]) {
    const i = ply(n, true), r = await eng.search(fens[i], DEPTH, 3);
    const played = hist[i].from + hist[i].to + (hist[i].promotion ?? "");
    const rank = Object.entries(r).find(([, v]) => v.pv[0] === played);
    if (!rank || Number(rank[0]) > 2 || rank[1].cp < 150) throw new Error(`move ${n}.${hist[i].san} is not an engine-approved king move`);
    console.log("check", `${n}.${hist[i].san}`, "rank", rank[0], "cp", rank[1].cp);
  }
  const label = (i: number) => `${Math.floor(i / 2) + 1}${i % 2 === 0 ? "." : "..."}${hist[i].san}`;
  const mk = (i: number, extra: Partial<Scene>): Scene => ({ fen: fens[i], move: { san: hist[i].san }, animMs: 400, holdMs: 750, title: "Activate your king.", body: `${label(i)}\n${CREDIT}`, ...extra });
  const first = ply(35, true);
  const scenes: Scene[] = [{ fen: fens[first], title: "A 100-year-old endgame lesson you still need.", body: `White to move. The rook ending that taught it.\n${CREDIT}`, holdMs: 3300 }];
  for (let i = first; i <= ply(39, false); i++) {
    const own = i % 2 === 0;
    scenes.push(mk(i, own ? { holdMs: 900, highlights: [{ square: hist[i].to, tone: "good" }] } : {}));
  }
  scenes.push(mk(ply(44, true), { holdMs: 1700, body: `${label(ply(44, true))}, five moves later\n${CREDIT}`, highlights: [{ square: hist[ply(44, true)].to, tone: "good" }] }));
  scenes.push(mk(ply(47, true), { holdMs: 2000, body: `${label(ply(47, true))}, three moves later\n${CREDIT}`, highlights: [{ square: hist[ply(47, true)].to, tone: "good" }] }));
  scenes.push(CLOSE("Save for your next rook endgame.", CREDIT, 3200));
  return { slug: "capablanca", scenes, candidates: [], coverScene: 0,
    notes: { source: "https://www.pgnmentor.com/players/Capablanca.zip", game: CREDIT, result: "1-0 (Capablanca won as White)", validated_plies: hist.length, depth: DEPTH,
      correction: "Brief said Tartakower-Capablanca 0-1 with a Black king march; the rook endgame with the king march is Capablanca (White)-Tartakower 1-0. The other NY 1924 game, Tartakower-Capablanca 0-1, is a King's Gambit with no endgame." },
    caption: lines("A 100-year-old endgame lesson you still need.", `${CREDIT}: Capablanca marches his king up the board in a rook ending and wins.`, "Activate your king. In the endgame it is a fighting piece.", "Save for your next rook endgame.", "", HASH),
    alt: `Reel: the king march from ${CREDIT}. White (Capablanca) walks the king from g3 to g5, f6, e5 and d5 while the rooks stay on the board. White won.` };
}

// ---------------------------------------------------------------- main
const BUILDERS: Record<string, [number, () => Promise<ReelSpec>]> = { collapse: [2, collapse], puzzle: [4, puzzle], "back-rank": [6, backRank], capablanca: [9, capablanca] };

async function main() {
  const only = arg("only");
  await eng.init();
  const results: Record<string, any> = {};
  try {
    for (const [slug, [post, build]] of Object.entries(BUILDERS)) {
      if (only && only !== slug) continue;
      const spec = await build();
      const r = await renderReel(spec);
      const stills = checkStills(r.dir, r.durationS);
      console.log("reel", post, slug, r.mp4, r.durationS.toFixed(2) + "s", r.uniqueFrames, "unique frames", stills.length, "stills");
      results[slug] = { post, dir: r.dir, mp4: r.mp4, durationS: r.durationS, uniqueFrames: r.uniqueFrames };
    }
  } finally { await eng.quit(); }
  const plan: any[] = readJson("out/launch-plan.json");
  for (const p of plan) { const r = results[p.slug]; if (r && p.post === r.post) Object.assign(p, { dir: r.dir.replace(process.cwd() + "/", ""), mp4: r.mp4.replace(process.cwd() + "/", ""), durationS: Number(r.durationS.toFixed(2)) }); }
  writeJson("out/launch-plan.json", plan);
}
main();
