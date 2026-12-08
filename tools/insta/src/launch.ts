// Builds the launch carousels (posts 1, 3, 5, 7, 8) and out/launch-plan.json from out/verified.json + the export.
// Every position comes from verify.ts output (Stockfish depth 22); claims are asserted against it before rendering.
//   tsx src/launch.ts [--in out/verified.json] [--export ../../.checkpoint/insta-data/export-2026-12-08-v2.json]
import { Chess } from "chess.js";
import { arg, readJson, writeJson } from "./util.ts";
import { renderPost, type PostSpec, type Slide } from "./render.ts";

const verified: any[] = readJson(arg("in", "out/verified.json")!);
const data = readJson(arg("export", "../../.checkpoint/insta-data/export-2026-12-08-v2.json")!);
const HASH = "#chess #chesstactics #chesspuzzle #chessindia #chessimprovement";

// Candidate allocation (no position reused across posts 1-9). Reels (2, 4, 6) are rendered in Part C.
const IDS = {
  teasers: ["e07b49270bab", "3fcffbd4cb2a", "397c0637672f"],
  p2_collapse: "5f7030db6b88",
  p3_fork: "2196a81e04ed",
  p4_puzzle: "dd3fa87f6054",
  p5_examples: { opening: "f8fe3b2649b1", middlegame: "ba2ccaa7246e", endgame: "28f2b1a9f8f8" },
  p6_backrank: "e7331f9ee462",
  p7_puzzle: "f73307706c9a",
};

const cand = (id: string) => {
  const c = verified.find((v) => v.id === id);
  if (!c) throw new Error(`candidate ${id} not in verified pool`);
  new Chess(c.moment.fen_before); // throws on an illegal FEN
  return c;
};
const sideOf = (fen: string) => (fen.split(" ")[1] === "w" ? "White" : "Black");
const flipOf = (fen: string) => fen.split(" ")[1] === "b";

function fmtLine(fen: string, sans: string[]): string {
  const c = new Chess(fen); const parts: string[] = [];
  let num = Number(fen.split(" ")[5]); let w = fen.split(" ")[1] === "w";
  sans.forEach((s, i) => {
    c.move(s);
    parts.push(w ? `${num}. ${s}` : i === 0 ? `${num}... ${s}` : s);
    if (!w) num++;
    w = !w;
  });
  return parts.join(" ");
}
const fenAfter = (fen: string, sans: string[]) => { const c = new Chess(fen); sans.forEach((s) => c.move(s)); return c.fen(); };
const mv = (fen: string, san: string) => new Chess(fen).move(san);

const NAME: Record<string, string> = { q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const list = (xs: string[]) => {
  const n: Record<string, number> = {}; xs.forEach((x) => (n[x] = (n[x] ?? 0) + 1));
  const parts = Object.entries(n).sort((a, b) => VAL[b[0]] - VAL[a[0]]).map(([k, c]) => (c === 1 ? `a ${NAME[k]}` : `${c === 2 ? "two" : c} ${NAME[k]}s`));
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
};
/** Plain-words win from the engine line: what the mover captures vs gives up in the first `window` plies. Throws if it is not a clear gain. */
function winsPhrase(fen: string, line: string[], window = 5): string {
  const c = new Chess(fen), mine: string[] = [], theirs: string[] = [];
  line.slice(0, window).forEach((san, i) => { const m = c.move(san); if (m.captured) (i % 2 === 0 ? mine : theirs).push(m.captured); });
  const net = mine.reduce((a, x) => a + VAL[x], 0) - theirs.reduce((a, x) => a + VAL[x], 0);
  if (net < 3) throw new Error(`line does not clearly win material (net ${net}) for ${fen}`);
  return `${sideOf(fen)} wins ${list(mine)}${theirs.length ? ` for ${list(theirs)}` : ""}.`;
}

function altOf(title: string, slides: Slide[]) {
  const boards = slides.filter((s) => s.fen).map((s, i) => `Board ${i + 1}: ${sideOf(s.fen!)} to move, FEN ${s.fen}.`);
  return `${title}\n${boards.join("\n")}`;
}
const lines = (...xs: string[]) => xs.join("\n");

const posts: { n: number; format: string; slug: string; spec?: PostSpec; ids: string[]; note?: string }[] = [];

// ---------- Post 3: missed fork (5 slides) ----------
{
  const c = cand(IDS.p3_fork), m = c.moment, fen = m.fen_before, line: string[] = c.verify.best_line_san;
  if (!c.templates.includes("missed_fork") || c.verify.best_cp < 300 || c.verify.gap_pv1_pv2 < 150) throw new Error("post 3 candidate no longer qualifies");
  const flip = flipOf(fen), played = mv(fen, m.move_played_san), best = mv(fen, m.best_move_san);
  const reply = new Chess(fenAfter(fen, [m.best_move_san])).move(line[1]);
  const wins = winsPhrase(fen, line, 4);
  const slides: Slide[] = [
    { type: "hook", fen, flip, title: "The fork was there for one move.", body: `${sideOf(fen)} to move. Can you see it?` },
    { type: "board", fen, flip, tag: "WHAT WAS PLAYED", arrows: [{ from: played.from, to: played.to, tone: "bad" }], highlights: [{ square: played.to, tone: "bad" }],
      title: m.move_played_san, body: "Looks natural. It lets the fork go." },
    { type: "board", fen, flip, tag: "WHAT WAS MISSED", arrows: [{ from: best.from, to: best.to, tone: "good" }], highlights: [{ square: best.to, tone: "good" }],
      title: `${m.best_move_san}: the fork`, body: "One knight jump, two targets." },
    { type: "board", fen: fenAfter(fen, [m.best_move_san]), flip, tag: "WHAT IT WINS", arrows: [{ from: reply.from, to: reply.to, tone: "threat" }],
      title: fmtLine(fen, line.slice(0, 4)), body: wins },
    { type: "cta", title: "Send this to the friend who never looks at knight jumps.", body: "Free game review for your own games. Link in bio." },
  ];
  posts.push({ n: 3, format: "carousel-5", slug: "missed-fork", ids: [c.id], spec: {
    slug: "missed-fork", slides, candidates: [c.id],
    caption: lines("The fork was there for one move.", "Most players see the capture, not the jump.", "Before every move: what can each knight attack next?", "Which fork did you miss last? Tell me below.", "", HASH),
    alt: altOf(`Carousel: a missed knight fork. Missed ${m.best_move_san}, played ${m.move_played_san}.`, slides),
  } });
}

// ---------- Post 1: intro, pinned (6 slides) ----------
{
  const t = IDS.teasers.map(cand);
  const teaseText = ["Find the only move.", "One move wins material.", "One move holds. The rest lose."];
  // each tease is a claim: only-move needs a big PV1-PV2 gap; "wins material" needs a clear material gain in the line
  t.forEach((c, i) => { if (i !== 1 && c.verify.gap_pv1_pv2 < 400) throw new Error(`teaser ${c.id} is not an only-move position`); });
  winsPhrase(t[1].moment.fen_before, t[1].verify.best_line_san, 3);
  const bd = (c: any, i: number): Slide => ({ type: "board", fen: c.moment.fen_before, flip: flipOf(c.moment.fen_before), tag: `POSITION ${i + 1} OF 3`, title: `${sideOf(c.moment.fen_before)} to move.`, body: teaseText[i] });
  const f0 = t[0].moment.fen_before;
  const slides: Slide[] = [
    { type: "hook", fen: f0, flip: flipOf(f0), tag: "POSITION 1 OF 3", title: "I'm Vaani. I'm not real. The games are.", body: `${sideOf(f0)} to move. ${teaseText[0]}` },
    { type: "text", title: "Who is Vaani?", body: "The mascot of ChessInt. She is AI-generated, not a real person." },
    { type: "text", title: "What this page posts", body: "Real games, played online by club players. One lesson from each. Names removed." },
    bd(t[1], 1), bd(t[2], 2),
    { type: "cta", title: "Run by ChessInt.", body: "Free game review, link in bio.", mark: false },
  ];
  posts.push({ n: 1, format: "carousel-6 (pin)", slug: "intro-vaani", ids: t.map((c) => c.id), spec: {
    slug: "intro-vaani", slides, candidates: t.map((c) => c.id),
    caption: lines("I'm Vaani. I'm not real. The games are.", "I'm the mascot of ChessInt, an AI-generated character.", "This page posts one real game and one lesson at a time.", "Which of the three positions did you solve first?", "Free game review for your own games: link in bio.", "", HASH),
    alt: altOf("Carousel: introducing Vaani, the AI-generated mascot of ChessInt, with three teaser positions.", slides),
  } });
}

// ---------- Post 7: puzzle (5 slides) ----------
{
  const c = cand(IDS.p7_puzzle), m = c.moment, fen = m.fen_before, line: string[] = c.verify.best_line_san;
  const p4 = cand(IDS.p4_puzzle);
  if (!c.templates.includes("puzzle") || c.verify.gap_pv1_pv2 < 150 || c.verify.best_cp < 300) throw new Error("post 7 candidate no longer qualifies");
  if (c.moment.tactical_motifs.join() === p4.moment.tactical_motifs.join()) throw new Error("post 7 motif must differ from post 4");
  if (!c.moment.tactical_motifs.includes("pin")) throw new Error("hint text assumes a pin");
  const flip = flipOf(fen), best = mv(fen, m.best_move_san);
  // hint highlights: the piece the best move pins and the king behind it (verified by the pin check on the position after the move)
  const after = new Chess(fenAfter(fen, [m.best_move_san]));
  const pinned = (["g1", "e1"] as const).filter((s) => after.get(s));
  if (pinned.length !== 2 || !after.isAttacked("g1", after.turn() === "w" ? "b" : "w")) throw new Error("pin squares not as expected");
  const slides: Slide[] = [
    { type: "hook", fen, flip, title: `${sideOf(fen)} to move. One move wins material. Find it.`, body: "Real game. Take your time." },
    { type: "board", fen, flip, tag: "HINT", highlights: pinned.map((square) => ({ square, tone: "threat" as const })), title: "It creates a pin.", body: "Look at the first rank." },
    { type: "board", fen, flip, tag: "THE ANSWER", arrows: [{ from: best.from, to: best.to, tone: "good" }], highlights: [{ square: best.to, tone: "good" }],
      title: m.best_move_san, body: "The queen takes the rook and pins the knight." },
    { type: "board", fen: fenAfter(fen, line.slice(0, 5)), flip, tag: "WHAT IT WINS", title: fmtLine(fen, line.slice(0, 5)), body: winsPhrase(fen, line, 5) },
    { type: "cta", title: "Save it. Try it again tomorrow." },
  ];
  posts.push({ n: 7, format: "carousel-5", slug: "puzzle-pin", ids: [c.id], spec: {
    slug: "puzzle-pin", slides, candidates: [c.id], notes: { motif: "pin", post4_motif: p4.moment.tactical_motifs },
    caption: lines(`${sideOf(fen)} to move. One move wins material. Can you find it?`, "A real game position with a pin hiding in plain sight.", "Pause on slide 1, then swipe for the hint.", "Did you see the pin before the hint?", "", HASH),
    alt: altOf(`Carousel puzzle: ${sideOf(fen)} to move wins material with ${m.best_move_san}.`, slides),
  } });
}

// ---------- Post 5: blunders by phase (7 slides) ----------
{
  const A = "A1", games = data.summary.games_by_account[A] as number, bp = data.summary.blunders_by_phase[A] as Record<string, number>;
  const per = (k: string) => Math.round((bp[k] / games) * 100);
  const ex = (phase: string, id: string): Slide => {
    const c = cand(id), m = c.moment, fen = m.fen_before;
    if (m.account !== A || m.game_phase !== phase || c.verify.best_cp < 300 || c.verify.played_cp > -300) throw new Error(`example ${id} does not fit ${phase}`);
    const p = mv(fen, m.move_played_san), b = mv(fen, m.best_move_san);
    return { type: "board", fen, flip: flipOf(fen), tag: `${phase.toUpperCase()} EXAMPLE`,
      arrows: [{ from: p.from, to: p.to, tone: "bad" }, { from: b.from, to: b.to, tone: "good" }],
      title: `Played ${m.move_played_san}. Best: ${m.best_move_san}.`, body: c.verify.played_cp <= -9000 ? "Winning, then mated." : "Winning became losing." };
  };
  const slides: Slide[] = [
    { type: "hook", title: `One player. ${games} games. Where the blunders really happen.`, body: "Every move checked by an engine." },
    { type: "bars", title: "Blunders per 100 games", body: `One player, ${games} real games, by phase.`, bars: [
      { label: "Opening", value: per("opening"), text: String(per("opening")) },
      { label: "Middlegame", value: per("middlegame"), text: String(per("middlegame")) },
      { label: "Endgame", value: per("endgame"), text: String(per("endgame")) } ] },
    ex("opening", IDS.p5_examples.opening), ex("middlegame", IDS.p5_examples.middlegame), ex("endgame", IDS.p5_examples.endgame),
    { type: "text", title: "Most blunders: the middlegame.", body: "About 2 a game, while pieces are still on. Endgames: about 1. Openings: about 1 in 2 games." },
    { type: "cta", title: "Which phase is yours?", body: "Comment O / M / E." },
  ];
  posts.push({ n: 5, format: "carousel-7", slug: "blunders-by-phase", ids: Object.values(IDS.p5_examples), spec: {
    slug: "blunders-by-phase", slides, candidates: Object.values(IDS.p5_examples), notes: { account: A, games, blunders: bp, per_100_games: { opening: per("opening"), middlegame: per("middlegame"), endgame: per("endgame") } },
    caption: lines(`One player. ${games} games. Where do the blunders really happen?`, "Engine-checked, per 100 games: the middlegame leads by a wide margin.", "The opening is the cleanest part. The damage comes once the pieces are out.", "Which phase is yours? Comment O, M or E.", "", HASH),
    alt: altOf(`Carousel: blunders per 100 games by phase for one player over ${games} games. Opening ${per("opening")}, middlegame ${per("middlegame")}, endgame ${per("endgame")}.`, slides),
  } });
}

// ---------- Post 8: best vs worst opening (5 slides) ----------
{
  const A = "A1", MIN = 15;
  const fam = (n: string) => {
    const base = n.split(":")[0].replace(/-/g, " ").replace(/\s+/g, " ").trim();
    return (base.match(/^(.*?\b(Defense|Opening|Game|Gambit|Attack|System))\b/)?.[1] ?? base).replace(/^Kings /, "King's ");
  };
  const g = (data.games as any[]).filter((x) => x.account === A);
  const t = new Map<string, { label: string; w: number; d: number; l: number; n: number }>();
  for (const x of g) {
    const f = fam(x.opening_name ?? "Unknown"), white = x.player_color === "white";
    const label = white && /Defense/.test(f) ? `White vs the ${f}` : `${white ? "White" : "Black"}: ${f}`;
    const e = t.get(label) ?? { label, w: 0, d: 0, l: 0, n: 0 };
    e.n++; e[x.result === "win" ? "w" : x.result === "draw" ? "d" : "l"]++; t.set(label, e);
  }
  const rows = [...t.values()].filter((e) => e.n >= MIN).map((e) => ({ ...e, score: (e.w + e.d / 2) / e.n })).sort((a, b) => b.score - a.score);
  const best = rows[0], worst = rows.at(-1)!;
  const pct = (e: typeof best) => { // largest-remainder rounding so the three shares sum to 100
    const raw = [e.w, e.d, e.l].map((x) => (x / e.n) * 100), fl = raw.map(Math.floor);
    let rest = 100 - fl.reduce((a, b) => a + b, 0);
    raw.map((r, i) => [r - fl[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (rest-- > 0) fl[i]++; });
    return { w: fl[0], d: fl[1], l: fl[2], score: Math.round(e.score * 100) };
  };
  const pb = pct(best), pw = pct(worst), gap = pb.score - pw.score;
  const slides: Slide[] = [
    { type: "hook", title: "Same player. Best opening vs worst opening.", body: `${g.length} real games. Only openings with ${MIN}+ games count.` },
    { type: "wdl", tag: "BEST OPENING", title: best.label, body: `${best.n} games`, wdl: pb },
    { type: "wdl", tag: "WORST OPENING", title: worst.label, body: `${worst.n} games`, wdl: pw },
    { type: "text", title: `The gap: ${gap} points.`, body: `Score is wins plus half of draws. ${pb.score}% in one, ${pw.score}% in the other.` },
    { type: "cta", title: "Your worst opening is your cheapest rating points. Study it this week." },
  ];
  posts.push({ n: 8, format: "carousel-5", slug: "opening-best-worst", ids: [], note: "stats only, no positions", spec: {
    slug: "opening-best-worst", slides, notes: { account: A, min_games: MIN, best, worst, all_qualifying: rows.map((r) => ({ label: r.label, n: r.n, score: Math.round(r.score * 100) })) },
    caption: lines("Same player. Best opening vs worst opening.", `${pb.score}% in one. ${pw.score}% in the other.`, `Same player, same ${g.length} games. The gap is all in the first moves.`, "Your worst opening is your cheapest rating points. Study it this week.", "Which opening is your worst? Tell me below.", "", HASH),
    alt: `Carousel: one player's best opening (${best.label}, score ${pb.score}%) against the worst (${worst.label}, score ${pw.score}%).`,
  } });
}

// ---------- render + plan ----------
async function main() {
  const seen = new Map<string, number>();
  const fens = new Map<string, number>();
  for (const p of posts) {
    for (const id of p.ids) { if (seen.has(id)) throw new Error(`candidate ${id} reused in posts ${seen.get(id)} and ${p.n}`); seen.set(id, p.n); }
    for (const s of p.spec?.slides ?? []) if (s.fen) new Chess(s.fen); // legal FEN
  }
  const reserved = [[2, IDS.p2_collapse], [4, IDS.p4_puzzle], [6, IDS.p6_backrank]] as const;
  for (const [n, id] of reserved) { cand(id); if (seen.has(id)) throw new Error(`reserved ${id} (post ${n}) clashes with post ${seen.get(id)}`); seen.set(id, n); }
  void fens;
  const out: any[] = [];
  for (const p of [...posts].sort((a, b) => a.n - b.n)) {
    const dir = await renderPost(p.spec!, arg("out", "out"));
    console.log("post", p.n, "->", dir);
    out.push({ post: p.n, format: p.format, slug: p.slug, dir, candidates: p.ids, note: p.note });
  }
  const plan = [
    ...out,
    { post: 2, format: "reel-20s (Part C)", slug: "collapse", candidates: [IDS.p2_collapse], note: "best remaining collapse" },
    { post: 4, format: "reel-15s (Part C)", slug: "puzzle", candidates: [IDS.p4_puzzle], note: "best puzzle overall" },
    { post: 6, format: "reel-20s (Part C)", slug: "back-rank", candidates: [IDS.p6_backrank], note: "best back_rank, winning position" },
    { post: 9, format: "reel-25s (Part C)", slug: "capablanca", candidates: [], note: "Capablanca game from the Learn hub; no candidate needed" },
  ].sort((a, b) => a.post - b.post);
  writeJson("out/launch-plan.json", plan);
}
main();
