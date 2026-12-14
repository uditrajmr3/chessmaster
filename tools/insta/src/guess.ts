// Spec-driven music-only "guess the move" reel (no voice). Beat-synced: the reveal lands on a licensed track's drop.
//   tsx src/guess.ts <specs/….json>      spec: { kind:"guess", slug, outDir, pgn, startPly, showLastMove?, orientation, track, question, hint?, answer{san,label}, followUp[], outro{title,sub}, caption, alt }
// The PGN is replayed to startPly; answer + followUp must be legal from there (and the answer is checked against the PGN's real move when it is the mainline).
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Chess } from "chess.js";
import { guessReel, type GuessP } from "./reels2.ts";
import { renderLicensedCfg, OUT_ROOT } from "./reel2.ts";
import { replayPgn } from "./voiced.ts";

export type GuessSpec = {
  kind: "guess"; slug: string; outDir: string; pgn: string; startPly: number; showLastMove?: boolean; orientation: "white" | "black"; track: string;
  question: string; hint?: string; answer: { san: string; label: string }; followUp: string[]; outro: { title: string; sub?: string }; caption: string; alt?: string;
};

export function buildGuessSpec(specPath: string): { build: (bpm: number) => ReturnType<typeof guessReel>; spec: GuessSpec; startFen: string } {
  const specAbs = resolve(specPath), spec: GuessSpec = JSON.parse(readFileSync(specAbs, "utf8"));
  const { hist, g } = replayPgn(specAbs, spec.pgn, spec.startPly);
  const startFen = g.fen(), side = g.turn();
  if ((side === "w") !== (spec.orientation === "white")) throw new Error(`side to move is ${side} but orientation is ${spec.orientation}`);
  let hl: GuessP["hl"];
  if (spec.showLastMove && spec.startPly > 0) { const l = new Chess(); hist.slice(0, spec.startPly - 1).forEach((m) => l.move(m)); const mv = l.move(hist[spec.startPly - 1]); hl = [{ sq: mv.from, tone: "accent" }, { sq: mv.to, tone: "accent" }]; }
  // legality + move numbers: answer then follow-ups alternate sides
  const all = [spec.answer.san, ...spec.followUp], c = new Chess(startFen), tags: string[] = [];
  all.forEach((san, i) => { const ply = spec.startPly + i, n = Math.floor(ply / 2) + 1; c.move(san); tags.push(ply % 2 === 0 ? `${n}.${san}` : `${n}...${san}`); });
  const real = hist[spec.startPly]; if (real !== undefined && real !== spec.answer.san) console.warn(`note: PGN played ${real}, spec answer is ${spec.answer.san}`);
  console.log(`start FEN: ${startFen}\nanswer ${spec.answer.san} + ${spec.followUp.length} follow-ups legal; end FEN ${c.fen()}`);
  const reveals: GuessP["reveals"] = [], sub = (san: string) => (san.endsWith("#") ? "CHECKMATE" : san.endsWith("+") ? "CHECK" : "KEEP GOING");
  for (let i = 0; i < all.length; i += 2) {
    const last = i + 2 >= all.length, first = i === 0;
    reveals.push({
      san: all[i], reply: all[i + 1], beats: last ? 3 : 2,
      cap: [first ? spec.answer.label : tags[i] + "!", first ? "THE ANSWER" : sub(all[i])],
      fx: first ? { flash: 0.9, shake: 14, punch: 1.08, ring: true, thud: 0.9, whoosh: true } : last ? { flash: 1, shake: 18, punch: 1.1, ring: true, boom: true, thud: 1.1 } : { flash: 0.5, shake: 8, thud: 0.8 },
      label: first ? `${spec.answer.label} (REVEAL)` : undefined,
    });
  }
  const [q0, ...qr] = spec.question.split(/\.\s+/), q1 = qr.join(". "), long = spec.outro.title.length > 14;
  const p: GuessP = {
    slug: spec.slug, fen: startFen, flip: spec.orientation === "black", hl,
    introTitle: "CAN YOU FIND IT?", introChip: q0.replace(/\.$/, ""), hint: spec.hint, cdTop: q0.replace(/\.$/, ""), cdSub: q1 || "FIND THE MOVE", reveals,
    outro: { title: spec.outro.title, titleSize: long ? 76 : 120, sub: spec.outro.sub ?? "Comment your move", subSize: 42 },
    caption: spec.caption, alt: spec.alt ?? "", notes: { source: spec.pgn, startPly: spec.startPly, startFen, answer: spec.answer.san, format: "guess (music only, drop-synced)" },
  };
  return { build: (bpm) => guessReel(p, bpm), spec, startFen };
}

export async function renderGuessSpec(specPath: string, o: { dropIndex?: number; bpm?: number } = {}) {
  const { build, spec } = buildGuessSpec(specPath);
  const x = await renderLicensedCfg({ track: spec.track, dir: spec.outDir, build }, { ...o, outDir: resolve(OUT_ROOT, spec.outDir) });
  return x;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const p = process.argv[2]; if (!p) { console.error("usage: tsx src/guess.ts <spec.json> [--drop-index n] [--bpm n]"); process.exit(1); }
  const a = (k: string) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : undefined; };
  renderGuessSpec(p, { dropIndex: a("drop-index") ? Number(a("drop-index")) : undefined, bpm: a("bpm") ? Number(a("bpm")) : undefined }).then((x) => {
    console.log(`== ${x.dir}\n   ${x.r.durationS.toFixed(3)}s ${x.r.nFrames}f, bpm ${x.bpm}, track offset ${x.offsetS.toFixed(3)}s, drop hit ${x.pick.hitS.toFixed(3)}s -> reel frame ${x.r.dropFrame}\n${x.r.table}`);
    void writeFileSync;
  }).catch((e) => { console.error(e); process.exit(1); });
}
