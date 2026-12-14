// v2 sample reel specs (beat-indexed). Rendered by reel2.ts.
import { Chess } from "chess.js";
import type { Reel2, Cap, Fx, MoveEv, PosEv } from "./reel2.ts";
import { synth, loadPcm, analyse, wordAt, chunkWords } from "./voice.ts";

const FPS = 30;
const OPEN = "#ffffff";

// ---------------------------------------------------------------- v2-sacrifice: The Immortal Game (Format 2, phonk)
const IMMORTAL = "1.e4 e5 2.f4 exf4 3.Bc4 Qh4+ 4.Kf1 b5 5.Bxb5 Nf6 6.Nf3 Qh6 7.d3 Nh5 8.Nh4 Qg5 9.Nf5 c6 10.g4 Nf6 11.Rg1 cxb5 12.h4 Qg6 13.h5 Qg5 14.Qf3 Ng8 15.Bxf4 Qf6 16.Nc3 Bc5 17.Nd5 Qxb2 18.Bd6 Bxg1 19.e5 Qxa1+ 20.Ke2 Na6 21.Nxg7+ Kd8 22.Qf6+ Nxf6 23.Be7#";

function immortal(bpm = 130): Reel2 {
  const sans = IMMORTAL.replace(/\d+\./g, " ").trim().split(/\s+/);
  const g = new Chess(); sans.forEach((s) => g.move(s)); // throws if the PGN is illegal
  if (!g.isCheckmate() || sans.length !== 45) throw new Error("Immortal Game PGN did not end in mate on ply 45");
  const mateFen = g.fen();
  const c = new Chess(); sans.slice(0, 32).forEach((s) => c.move(s)); // after 16...Bc5
  const startFen = c.fen();
  const BPM = bpm, beatS = 60 / BPM, fr = (n: number) => n / FPS / beatS; // n frames in beats
  const TOTAL = Math.max(36, Math.ceil(31.5 + 2.4 / beatS)); // end card holds >= 2.4 s whatever the tempo
  const A = "#ff2d55", W_ = "#ffffff";
  const caps: Cap[] = [
    { beat: 0, end: 2, lines: [{ t: "HE GAVE AWAY", size: 96 }, { t: "HIS QUEEN.", size: 104, color: A }] },
    { beat: 2, end: 4, lines: [{ t: "AND BOTH", size: 96 }, { t: "ROOKS.", size: 104, color: A }] },
    { beat: 4, end: 8, lines: [{ t: "LONDON, 1851", size: 104 }, { t: "ANDERSSEN vs KIESERITZKY", size: 54, color: "#ffd9e0", mt: 6 }] },
    { beat: 8, end: 10, lines: [{ t: "18. Bd6!!", size: 112, color: A }, { t: "BOTH ROOKS HANG", size: 66, mt: 4 }] },
    { beat: 10, end: 12, lines: [{ t: "ROOK #1 GONE", size: 92 }] },
    { beat: 12, end: 16, lines: [{ t: "ROOK #2 GONE", size: 92, color: A }] },
    { beat: 12, end: 21, at: "bottom", lines: [{ t: "WHITE: -2 ROOKS", size: 56, chip: A, chipFg: W_ }] },
    { beat: 16, end: 20, lines: [{ t: "HE KEEPS", size: 100 }, { t: "ATTACKING", size: 100 }] },
    { beat: 20, end: 24, lines: [{ t: "NOW.", size: 100 }, { t: "THE QUEEN.", size: 104, color: A }] },
    { beat: 24, end: 26, lines: [{ t: "22. Qf6+!!", size: 132, color: A }] },
    { beat: 24, end: 28, at: "bottom", lines: [{ t: "QUEEN SAC", size: 64, chip: A, chipFg: W_ }] },
    { beat: 26, end: 28, lines: [{ t: "FORCED.", size: 112 }] },
    { beat: 28, end: 31.5, lines: [{ t: "CHECKMATE", size: 150, color: A }] },
    { beat: 28, end: 31.5, at: "bottom", lines: [{ t: "23. Be7#", size: 64, chip: "#2a1a2e", chipFg: W_ }] },
    { beat: 31.5, end: TOTAL, at: "mid", dim: 0.88, lines: [
      { t: "The Immortal Game", size: 92 }, { t: "Anderssen · 1851", size: 60, color: "#ffc2cf", mt: 8 },
      { t: "Follow for more", size: 56, chip: A, chipFg: W_, mt: 56 }, { t: "by ChessInt", size: 38, chip: "#2a1a2e", chipFg: "#ffd9e0", mt: 22 }] },
  ];
  return {
    slug: "v2-sacrifice", style: "phonk", bpm: BPM, totalBeats: TOTAL, dropBeat: 24,
    theme: { accent: A, accent2: "#ffd166", bgIn: "#2a0f2e", bgOut: "#07030b", light: "#d6d3e6", dark: "#6a5b93" },
    pos: [{ beat: 0, fen: mateFen, hl: [{ sq: "d8", tone: "bad" }, { sq: "e7", tone: "accent" }] }, { beat: 4, fen: startFen }],
    moves: [
      { beat: 6, san: "Nd5", fx: { thud: 0.5 } },
      { beat: 7, san: "Qxb2" },
      { beat: 8, san: "Bd6", label: "18.Bd6!!", fx: { flash: 0.55, shake: 9, ring: true, thud: 0.9 } },
      { beat: 9.5, san: "Bxg1", animBeats: 0.75 },
      { beat: 10.5, san: "e5" },
      { beat: 12, san: "Qxa1+", animBeats: 0.75, label: "19...Qxa1+", fx: { flash: 0.4, shake: 10, punch: 1.05, ring: true, thud: 0.8 } },
      { beat: 13.5, san: "Ke2" },
      { beat: 14.5, san: "Na6" },
      { beat: 16, san: "Nxg7+", animBeats: 0.75, fx: { flash: 0.25, shake: 6 } },
      { beat: 17, san: "Kd8" },
      { beat: 24, san: "Qf6+", animBeats: 3, slow: true, label: "22.Qf6+!! (DROP)", fx: { flash: 0.95, shake: 26, punch: 1.12, ring: true, boom: true, whoosh: true, thud: 1.2 } },
      { beat: 26, san: "Nxf6" },
      { beat: 28, san: "Be7#", animBeats: 0.75, label: "23.Be7# (MATE)", fx: { flash: 1, shake: 20, punch: 1.1, ring: true, thud: 1.1 } },
    ],
    caps,
    creep: [{ beat: 21, end: 24, z: 1.06 }],
    sfx: [{ beat: 28.04, kind: "ding", gain: 0.9 }, { beat: 31.5, kind: "tickHi", gain: 0.6 }],
    keyBeats: [],
    contact: [0.4, 5, 8 + fr(1), 12 + fr(1), 22.5, 24 + fr(1), 24 + fr(4), 28 + fr(4), 33],
    coverBeat: 1,
    caption: [
      "He gave away his queen. And both rooks. And still won.",
      "",
      "Anderssen vs Kieseritzky, London 1851: the Immortal Game. White sacrifices a bishop, both rooks and the queen, then mates with three minor pieces.",
      "",
      "Which sacrifice would you have had the nerve to play? Tell me in the comments.",
      "",
      "Follow @vaani.checkmate for more chess you can actually learn from.",
      "Music: Sub_Clair via Pixabay",
      "",
      "#chess #chesstok #immortalgame #chessbrilliant #chessgame #chessindia",
    ].join("\n"),
    alt: "Reel: The Immortal Game, Anderssen vs Kieseritzky, London 1851. White gives up both rooks and the queen, then delivers checkmate with Be7.",
    notes: { source: "Standard PGN, validated with chess.js", key: "22.Qf6+ lands on the drop" },
  };
}

// ---------------------------------------------------------------- v2-guess: guess the move (Format 3, tension)
const PUZ = { id: "2796401999bf", fen: "8/4p2k/P3P3/3Q4/2K5/2P5/2P5/rr6 b - - 6 45" };

/** Generic spec-driven guess-the-move reel (music only): intro, 5 s countdown, reveal on the beat, follow-ups, outro. */
export type GuessP = {
  slug: string; fen: string; flip?: boolean; hl?: PosEv["hl"];
  introTitle: string; introChip: string; hint?: string; cdTop: string; cdSub: string;
  reveals: { san: string; cap: [string, string]; beats: number; reply?: string; fx: Fx; label?: string; size?: number }[];
  outro: { title: string; titleSize: number; sub: string; subSize: number };
  caption: string; alt: string; notes: Record<string, unknown>;
};
export function guessReel(p: GuessP, bpm = 120): Reel2 {
  const BPM = bpm, beatS = 60 / BPM, rb = 5 / beatS; // the visual countdown is always 5 s, whatever the tempo
  const D = Math.round(rb + 2 / beatS), R0 = D - rb; // reveal beat (integer = on the track's beat grid) and countdown start
  const span = p.reveals.reduce((a, r) => a + r.beats, 0);
  const END = Math.max(4, Math.round(2.4 / beatS)), TOTAL = Math.max(D + span + END, Math.ceil(12.2 / beatS));
  const AC = "#22d3ee", AM = "#facc15";
  const caps: Cap[] = [
    { beat: 0, end: R0, lines: [{ t: p.introTitle, size: 96 }, { t: p.introChip, size: 56, chip: AC, chipFg: "#04202a", mt: 14 }] },
    { beat: R0, end: D, pop: false, lines: [{ t: p.cdTop, size: 84, color: AC }, { t: p.cdSub, size: 62, mt: 6 }] },
  ];
  if (p.hint) caps.push({ beat: 0, end: R0, at: "bottom", lines: [{ t: p.hint, size: 44, chip: "#10243a", chipFg: "#a5f3fc" }] });
  const moves: MoveEv[] = [], starts: number[] = [];
  let c = D;
  p.reveals.forEach((r, i) => {
    starts.push(c);
    caps.push({ beat: c, end: c + r.beats, lines: [{ t: r.cap[0], size: r.size ?? 112, color: AM }, { t: r.cap[1], size: i === p.reveals.length - 1 ? 70 : 56, mt: 4 }] });
    moves.push({ beat: c, san: r.san, arrow: true, label: r.label, fx: r.fx });
    if (r.reply) moves.push({ beat: c + 1, san: r.reply });
    c += r.beats;
  });
  caps.push({ beat: D + span, end: TOTAL, at: "mid", dim: 0.88, lines: [
    { t: p.outro.title, size: p.outro.titleSize }, { t: p.outro.sub, size: p.outro.subSize, color: "#a5f3fc", mt: 10 },
    { t: "Follow for more", size: 54, chip: AC, chipFg: "#04202a", mt: 56 }, { t: "by ChessInt", size: 38, chip: "#10243a", chipFg: "#a5f3fc", mt: 22 }] });
  const fr = (n: number) => n / FPS / beatS;
  return {
    slug: p.slug, style: "tension", bpm: BPM, totalBeats: TOTAL, dropBeat: D, flip: p.flip,
    theme: { accent: AC, accent2: AM, bgIn: "#0e2238", bgOut: "#02050b", light: "#cfd8e6", dark: "#4a6a92" },
    pos: [{ beat: 0, fen: p.fen, hl: p.hl }],
    moves, caps,
    ring: { beat: R0, end: D },
    creep: [{ beat: D - 6, end: D, z: 1.04 }],
    // generated bed ticks once a second at 120 bpm; over a licensed track at another tempo they would clash, so they only exist at the default tempo
    sfx: BPM === 120 ? [4, 6, 8, 10, 12].map((b) => ({ beat: b, kind: "tick" as const, gain: 0.8 })).concat([{ beat: 13, kind: "tickHi", gain: 0.9 }, { beat: 13.5, kind: "tickHi", gain: 0.9 }]) : [],
    keyBeats: [],
    contact: [0.4, R0 + 0.1, D - rb * 0.45, D - 0.5, D + fr(1), starts[1] + fr(1), starts[starts.length - 1] + fr(1), D + span - 1.5, D + span + END * 0.6],
    coverBeat: 1.5,
    caption: p.caption, alt: p.alt, notes: p.notes,
  };
}

export function guess(bpm = 120): Reel2 {
  const fx1: Fx = { flash: 0.9, shake: 14, punch: 1.08, ring: true, thud: 0.9, whoosh: true };
  return guessReel({
    slug: "v2-guess", fen: PUZ.fen, flip: true,
    introTitle: "CAN YOU FIND IT?", introChip: "BLACK TO PLAY", cdTop: "BLACK TO PLAY", cdSub: "FIND THE MOVE",
    reveals: [
      { san: "Ra4+", cap: ["Ra4+!", "CHECK FIRST"], beats: 2, reply: "Kc5", fx: fx1, label: "Ra4+ (REVEAL)" },
      { san: "Ra5+", cap: ["Ra5+!", "THE KING MUST MOVE"], beats: 2, reply: "Kc4", fx: { flash: 0.5, shake: 8, thud: 0.8 } },
      { san: "Rxd5", cap: ["SKEWER", "WINS THE QUEEN"], beats: 3, size: 110, fx: { flash: 1, shake: 18, punch: 1.1, ring: true, boom: true, thud: 1.1 }, label: "Rxd5 (QUEEN)" },
    ],
    outro: { title: "Got it?", titleSize: 120, sub: "Comment your move", subSize: 62 },
    caption: [
      "Black to play. Can you find the winning move in 5 seconds?",
      "",
      "A real game position, engine-checked. Hint: check first, then look at what is standing behind the king.",
      "",
      "Drop your move in the comments. Answer in the video.",
      "",
      "Follow @vaani.checkmate for more chess puzzles.",
      "Music: Leberch via Pixabay",
      "",
      "#chess #chesspuzzle #chesstok #chesstactics #guessthemove #chessindia",
    ].join("\n"),
    alt: `Reel: chess puzzle, Black to play, FEN ${PUZ.fen}. A 5 second countdown, then the answer: Ra4+, Ra5+ skewers the king and wins the queen.`,
    notes: { puzzleId: PUZ.id, fen: PUZ.fen, best: "Ra4+", idea: "skewer wins the queen (both king replies lose it)" },
  }, bpm);
}

export { immortal };
export const SPECS: Record<string, (bpm?: number) => Reel2> = { "v2-sacrifice": immortal, "v2-guess": guess };

// ---------------------------------------------------------------- v2-sacrifice-vo: same game, Neerja narration drives the timeline
type MvIn = { san: string; at: string; off?: number; anim?: number; fx?: Fx; label?: string };
const VO_LINES = [
  "This guy gave away his queen. And both his rooks. And still won.",
  "London, 1851. Anderssen versus Kieseritzky.",
  "Bishop d6. He just leaves both rooks hanging.",
  "Black takes one rook. Then the other, with check.",
  "Now the queen. Queen f6, check. Just take it.",
  "Knight takes. Bishop e7. Checkmate. Three little pieces did all that.",
  "They call it the Immortal Game. Follow Vaani for more.",
];
const VO_HOT = ["queen", "rooks", "rook", "check", "checkmate", "won", "immortal", "d6", "f6", "e7"];
const VO_MOVES: MvIn[][] = [
  [],
  [{ san: "Nd5", at: "Anderssen", anim: 0.3, fx: { thud: 0.5 } }, { san: "Qxb2", at: "Kieseritzky", anim: 0.3 }],
  [{ san: "Bd6", at: "d6", anim: 0.3, label: "18.Bd6!!", fx: { flash: 0.55, shake: 9, ring: true, thud: 0.9 } }],
  [{ san: "Bxg1", at: "one rook", anim: 0.3, fx: { flash: 0.2, thud: 0.6 } }, { san: "e5", at: "Then", anim: 0.2 },
   { san: "Qxa1+", at: "check", anim: 0.35, label: "19...Qxa1+", fx: { flash: 0.4, shake: 10, punch: 1.05, ring: true, thud: 0.8 } }],
  [], // Qf6+ is special: crawls through the line, lands on the drop
  [{ san: "Nxf6", at: "takes", anim: 0.25 }, { san: "Be7#", at: "e7", anim: 0.3, label: "23.Be7# (MATE)", fx: { flash: 1, shake: 20, punch: 1.1, ring: true, thud: 1.1 } }],
  [],
];
const MONTAGE: [string, Fx | undefined][] = [["Ke2", undefined], ["Na6", undefined], ["Nxg7+", { flash: 0.25, shake: 6 }], ["Kd8", undefined]];

export async function immortalVo(bpmIn = 130): Promise<Reel2> {
  const sans = IMMORTAL.replace(/\d+\./g, " ").trim().split(/\s+/);
  const g = new Chess(); sans.forEach((x) => g.move(x));
  if (!g.isCheckmate() || sans.length !== 45) throw new Error("Immortal Game PGN did not end in mate on ply 45");
  const mateFen = g.fen(), c = new Chess(); sans.slice(0, 32).forEach((x) => c.move(x));
  const startFen = c.fen(), BPM = bpmIn, beatS = 60 / BPM, B = (t: number) => t / beatS, A = "#ff2d55";
  const nearBeat = (t: number) => Math.round(t / beatS) * beatS, snap = (t: number) => (Math.abs(nearBeat(t) - t) <= 0.15 ? nearBeat(t) : t);

  const clips = [];
  for (const text of VO_LINES) { const wav = await synth(text), pcm = loadPcm(wav); clips.push({ text, wav, an: analyse(pcm, text) }); }

  const caps: Cap[] = [], moves: MoveEv[] = [], report: string[] = [], duck: [number, number][] = [], voClips: { wav: string; at: number; s0: number; s1: number }[] = [];
  const pos: Reel2["pos"] = [{ beat: 0, fen: mateFen, hl: [{ sq: "d8", tone: "bad" }, { sq: "e7", tone: "accent" }] }];
  const segT: { start: number; end: number; vs: number; ve: number }[] = [];
  const land: Record<string, number> = {};
  let cur = 0, lastLand = -1, lastAnim = 0, dropT = 0;
  report.push("seg  start   end     voice(start-end)   cut   line / moves(land, snapped?)");

  for (let i = 0; i < clips.length; i++) {
    const { text, wav, an } = clips[i];
    const wantSnap = i > 0 && i !== 5, start = i === 0 ? 0 : i === 5 ? dropT : wantSnap ? snap(cur) : cur;
    const cutSnapped = i === 0 || i === 5 || start !== cur;
    const lead = i === 5 ? 0.5 : 0.12, vs = start + lead, ve = vs + (an.speechEnd - an.speechStart);
    const abs = (t: number) => vs + (t - an.speechStart);
    voClips.push({ wav, at: vs - an.speechStart, s0: an.speechStart, s1: an.speechEnd }); duck.push([vs - 0.04, ve + 0.03]);
    if (i === 1) pos.push({ beat: B(start), fen: startFen });
    // moves for this line
    const rows: string[] = [];
    const put = (san: string, t: number, anim: number, fx?: Fx, label?: string, snapIt = true) => {
      let tL = snapIt ? snap(t) : t; const earliest = Math.max(lastLand + lastAnim * 0 + anim + 0.02, start + anim + 0.02);
      const sn = tL !== t; if (tL < earliest) tL = earliest;
      moves.push({ beat: B(tL), san, animBeats: B(anim), fx, label }); land[san] = tL; lastLand = tL; lastAnim = anim;
      rows.push(`${san}@${tL.toFixed(2)}${sn && tL === snap(t) ? "*" : ""}`);
    };
    for (const m of VO_MOVES[i]) { const w = wordAt(an, text, m.at); put(m.san, abs(w.t0) + 0.3 * (w.t1 - w.t0) + (m.off ?? 0), m.anim ?? 0.25, m.fx, m.label); }
    let end = Math.max(ve + 0.25, start + 2);
    if (i === 3) { // quick montage of the moves between the rook grabs and the queen sac, over full-level music
      let t = land["Qxa1+"] + 0.6; for (const [san, fx] of MONTAGE) { put(san, t, 0.18, fx, undefined, false); t += 0.34; }
      end = Math.max(end, lastLand + 0.3);
    }
    if (i === 4) { // Qf6+: crawls through the line, lands on the first beat >=0.3s after "Just take it."
      dropT = Math.ceil((ve + 0.3) / beatS - 1e-9) * beatS; const t0 = start + 0.4; end = dropT;
      moves.push({ beat: B(dropT), san: "Qf6+", animBeats: B(dropT - t0), slow: true, label: "22.Qf6+!! (DROP)", fx: { flash: 0.95, shake: 26, punch: 1.12, ring: true, boom: true, whoosh: true, thud: 1.2 } });
      land["Qf6+"] = dropT; lastLand = dropT; rows.push(`Qf6+@${dropT.toFixed(2)}=drop`);
    }
    // spoken-word captions: 2-4 word chunks, accent colour on the key words
    const ch = chunkWords(an.words, VO_HOT);
    ch.forEach((k, j) => {
      const b0 = Math.max(start, abs(k.t0) - 0.04), b1 = j + 1 < ch.length ? Math.max(b0 + 0.1, abs(ch[j + 1].t0) - 0.04) : Math.min(ve + 0.2, end);
      caps.push({ beat: B(b0), end: B(b1), at: "top", popS: 0.1, lines: [{ t: k.text, size: 120, color: k.hot ? A : "#ffffff" }] });
    });
    segT.push({ start, end, vs, ve });
    report.push(`${String(i + 1).padStart(2)}  ${start.toFixed(2).padStart(6)} ${end.toFixed(2).padStart(6)}  ${vs.toFixed(2)}-${ve.toFixed(2)} (${(ve - vs).toFixed(2)}s)  ${cutSnapped ? "beat" : "voice"}  "${text}" ${rows.join(" ")}  [words:${an.mode}, gaps ${an.gaps}/${an.breaks}]`);
    cur = end;
  }
  const last = segT[6], total = last.ve + 0.55, totalBeats = Math.ceil(total / beatS - 1e-9), dropBeat = Math.round(dropT / beatS);
  // chips (move names, bottom safe zone) + end card
  const chip = (t0: number, t1: number, t: string, bg: string, fg = "#ffffff"): Cap => ({ beat: B(t0), end: B(t1), at: "bottom", lines: [{ t, size: 56, chip: bg, chipFg: fg }] });
  caps.push(chip(land["Bd6"], segT[2].end, "18. Bd6!!", A), chip(land["Qxa1+"], segT[3].end, "WHITE: -2 ROOKS", A), chip(dropT, land["Be7#"], "22. Qf6+!!", A), chip(land["Be7#"], segT[5].end, "23. Be7#", "#2a1a2e"));
  caps.push({ beat: B(segT[6].start), end: totalBeats, at: "mid", dim: 0.88, lines: [
    { t: "The Immortal Game", size: 92 }, { t: "Anderssen · 1851", size: 60, color: "#ffc2cf", mt: 8 },
    { t: "Follow for more", size: 56, chip: A, chipFg: "#ffffff", mt: 56 }, { t: "by ChessInt", size: 38, chip: "#2a1a2e", chipFg: "#ffd9e0", mt: 22 }] });
  const f4 = 4 / FPS;
  return {
    slug: "v2-sacrifice-vo", style: "phonk", bpm: BPM, totalBeats, dropBeat,
    theme: { accent: A, accent2: "#ffd166", bgIn: "#2a0f2e", bgOut: "#07030b", light: "#d6d3e6", dark: "#6a5b93" },
    pos, moves, caps,
    creep: [{ beat: dropBeat - 3, end: dropBeat, z: 1.06 }],
    sfx: [{ beat: B(land["Be7#"] + 0.04), kind: "ding", gain: 0.9 }, { beat: B(segT[6].start), kind: "tickHi", gain: 0.6 }],
    vo: { clips: voClips, duck, duckDb: -16, sfxDuckDb: -8, report },
    keyBeats: [],
    contact: [0.9, segT[1].start + 1.3, land["Bd6"] + f4, land["Qxa1+"] + f4, dropT - 0.7, dropT + f4, land["Be7#"] + f4 + 0.1, segT[5].end - 0.5, segT[6].start + 1.2].map(B),
    coverBeat: B(0.9),
    caption: [
      "He gave away his queen. And both rooks. And still won.",
      "",
      "Anderssen vs Kieseritzky, London 1851 - the Immortal Game. White sacrifices a bishop, both rooks and the queen, then mates with three minor pieces.",
      "",
      "Follow for more chess you can actually learn from. By ChessInt.",
      "",
      "#chess #chessgame #immortalgame #chessbrilliant #chesstok #chessindia",
    ].join("\n"),
    alt: "Reel with voice-over: The Immortal Game, Anderssen vs Kieseritzky, London 1851. White gives up both rooks and the queen, then delivers checkmate with Be7.",
    notes: { source: "Standard PGN, validated with chess.js", voice: "Azure en-IN-NeerjaNeural, rate +25%", dropAtS: dropT },
  };
}
export const VO_SPECS: Record<string, () => Promise<Reel2>> = { "v2-sacrifice-vo": immortalVo };
