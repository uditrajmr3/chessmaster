// Builds ONE sample carousel (launch post 3, "missed fork") from the top verified candidate.
import { Chess } from "chess.js";
import { arg, readJson, writeJson } from "./util.ts";
import { renderPost, type PostSpec } from "./render.ts";

const inp = arg("in", "out/verified.json")!;
const verified: any[] = readJson(inp);
const forks = verified.filter((v) => v.templates.includes("missed_fork"));
const pool = forks.length ? forks : verified.filter((v) => v.moment.tactical_motifs.includes("fork"));
if (!pool.length) throw new Error("no fork candidate verified");

// prefer a line where the engine PV wins material within 3 plies (real fork, not just a trade)
function winsMaterial(fen: string, line: string[]): boolean {
  const c = new Chess(fen); let net = 0; const val: any = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  line.slice(0, 4).forEach((san, i) => {
    const mv = c.move(san);
    if (mv.captured) net += (i % 2 === 0 ? 1 : -1) * val[mv.captured];
  });
  return net >= 2;
}
const pick = pool.find((v) => winsMaterial(v.moment.fen_before, v.verify.best_line_san)) ?? pool[0];
const m = pick.moment, line: string[] = pick.verify.best_line_san;
const white = m.player_color === "white";

const base = new Chess(m.fen_before);
const played = base.move(m.move_played_san);
const best = new Chess(m.fen_before).move(m.best_move_san);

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

const afterBest = new Chess(m.fen_before); afterBest.move(m.best_move_san);
const reply = new Chess(afterBest.fen()).move(line[1] ?? "");
const side = white ? "White" : "Black";

const spec: PostSpec = {
  slug: "missed-fork",
  slides: [
    { type: "hook", fen: m.fen_before, flip: !white, title: "The fork was there for one move.", body: `${side} to move. Can you see it?` },
    { type: "board", fen: m.fen_before, flip: !white, tag: "THE POSITION", title: `${side} to move.`, body: "A real game, middlegame. One move wins material." },
    { type: "board", fen: m.fen_before, flip: !white, tag: "WHAT WAS PLAYED", arrows: [{ from: played.from, to: played.to, tone: "bad" }],
      highlights: [{ square: played.to, tone: "bad" }], title: `${m.move_played_san}`, body: "Looks natural. It lets the fork go." },
    { type: "board", fen: m.fen_before, flip: !white, tag: "WHAT WAS MISSED", arrows: [{ from: best.from, to: best.to, tone: "good" }],
      highlights: [{ square: best.to, tone: "good" }], title: `${m.best_move_san}: the fork`, body: "One knight jump, two targets." },
    { type: "board", fen: afterBest.fen(), flip: !white, tag: "WHAT IT WINS",
      arrows: reply ? [{ from: reply.from, to: reply.to, tone: "threat" }] : [],
      title: fmtLine(m.fen_before, line.slice(0, 3)), body: `Engine line, depth ${pick.verify.depth}. Material swings by the next move.` },
    { type: "cta", title: "Send this to the friend who never looks at knight jumps.", body: "Free game review for your own games. Link in bio." },
  ],
  caption: [
    "The fork was there for one move. #chess",
    "Most players see the capture, not the jump.",
    "Before every move: what can each knight attack next?",
    "Which fork did you miss last? Tell me below.",
    "",
    "#chess #chesstactics #chesspuzzle #chessindia #chessimprovement",
  ].join("\n"),
  alt: `Chess position, ${side} to move, FEN ${m.fen_before}. Missed: ${m.best_move_san}. Played: ${m.move_played_san}.`,
};
writeJson("out/sample-spec.json", { candidate_id: pick.id, ...spec });
renderPost(spec, arg("out", "out")).then((d) => console.log("sample", pick.id, "->", d));
