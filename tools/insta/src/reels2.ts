// v2 sample reel specs (beat-indexed). Rendered by reel2.ts.
import { Chess } from "chess.js";
import type { Reel2, Cap } from "./reel2.ts";

const FPS = 30;
const OPEN = "#ffffff";

// ---------------------------------------------------------------- v2-sacrifice: The Immortal Game (Format 2, phonk)
const IMMORTAL = "1.e4 e5 2.f4 exf4 3.Bc4 Qh4+ 4.Kf1 b5 5.Bxb5 Nf6 6.Nf3 Qh6 7.d3 Nh5 8.Nh4 Qg5 9.Nf5 c6 10.g4 Nf6 11.Rg1 cxb5 12.h4 Qg6 13.h5 Qg5 14.Qf3 Ng8 15.Bxf4 Qf6 16.Nc3 Bc5 17.Nd5 Qxb2 18.Bd6 Bxg1 19.e5 Qxa1+ 20.Ke2 Na6 21.Nxg7+ Kd8 22.Qf6+ Nxf6 23.Be7#";

function immortal(): Reel2 {
  const sans = IMMORTAL.replace(/\d+\./g, " ").trim().split(/\s+/);
  const g = new Chess(); sans.forEach((s) => g.move(s)); // throws if the PGN is illegal
  if (!g.isCheckmate() || sans.length !== 45) throw new Error("Immortal Game PGN did not end in mate on ply 45");
  const mateFen = g.fen();
  const c = new Chess(); sans.slice(0, 32).forEach((s) => c.move(s)); // after 16...Bc5
  const startFen = c.fen();
  const BPM = 130, beatS = 60 / BPM, fr = (n: number) => n / FPS / beatS; // n frames in beats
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
    { beat: 31.5, end: 36, at: "mid", dim: 0.88, lines: [
      { t: "The Immortal Game", size: 92 }, { t: "Anderssen · 1851", size: 60, color: "#ffc2cf", mt: 8 },
      { t: "Follow for more", size: 56, chip: A, chipFg: W_, mt: 56 }, { t: "by ChessInt", size: 38, chip: "#2a1a2e", chipFg: "#ffd9e0", mt: 22 }] },
  ];
  return {
    slug: "v2-sacrifice", style: "phonk", bpm: BPM, totalBeats: 36, dropBeat: 24,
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
      "He gave away his queen. And both rooks. And won.",
      "",
      "Anderssen vs Kieseritzky, London 1851 - the Immortal Game. White sacrifices a bishop, both rooks and the queen, then mates with three minor pieces.",
      "",
      "Follow for more chess you can actually learn from. By ChessInt.",
      "",
      "#chess #chessgame #immortalgame #chessbrilliant #chesstok #chessindia",
    ].join("\n"),
    alt: "Reel: The Immortal Game, Anderssen vs Kieseritzky, London 1851. White gives up both rooks and the queen, then delivers checkmate with Be7.",
    notes: { source: "Standard PGN, validated with chess.js", key: "22.Qf6+ lands on the drop" },
  };
}

// ---------------------------------------------------------------- v2-guess: guess the move (Format 3, tension)
const PUZ = { id: "2796401999bf", fen: "8/4p2k/P3P3/3Q4/2K5/2P5/2P5/rr6 b - - 6 45" };
function guess(): Reel2 {
  const BPM = 120;
  const AC = "#22d3ee", AM = "#facc15";
  const caps: Cap[] = [
    { beat: 0, end: 4, lines: [{ t: "CAN YOU FIND IT?", size: 96 }, { t: "BLACK TO PLAY", size: 56, chip: AC, chipFg: "#04202a", mt: 14 }] },
    { beat: 4, end: 14, pop: false, lines: [{ t: "BLACK TO PLAY", size: 84, color: AC }, { t: "FIND THE MOVE", size: 62, mt: 6 }] },
    { beat: 14, end: 16, lines: [{ t: "Ra4+!", size: 112, color: AM }, { t: "CHECK FIRST", size: 56, mt: 4 }] },
    { beat: 16, end: 18, lines: [{ t: "Ra5+!", size: 112, color: AM }, { t: "THE KING MUST MOVE", size: 56, mt: 4 }] },
    { beat: 18, end: 21, lines: [{ t: "SKEWER", size: 110, color: AM }, { t: "WINS THE QUEEN", size: 70, mt: 4 }] },
    { beat: 21, end: 25, at: "mid", dim: 0.88, lines: [
      { t: "Got it?", size: 120 }, { t: "Comment your move", size: 62, color: "#a5f3fc", mt: 10 },
      { t: "Follow for more", size: 54, chip: AC, chipFg: "#04202a", mt: 56 }, { t: "by ChessInt", size: 38, chip: "#10243a", chipFg: "#a5f3fc", mt: 22 }] },
  ];
  const fr = (n: number) => n / FPS / (60 / BPM);
  return {
    slug: "v2-guess", style: "tension", bpm: BPM, totalBeats: 25, dropBeat: 14, flip: true,
    theme: { accent: AC, accent2: AM, bgIn: "#0e2238", bgOut: "#02050b", light: "#cfd8e6", dark: "#4a6a92" },
    pos: [{ beat: 0, fen: PUZ.fen }],
    moves: [
      { beat: 14, san: "Ra4+", arrow: true, label: "Ra4+ (REVEAL)", fx: { flash: 0.9, shake: 14, punch: 1.08, ring: true, thud: 0.9, whoosh: true } },
      { beat: 15, san: "Kc5" },
      { beat: 16, san: "Ra5+", arrow: true, fx: { flash: 0.5, shake: 8, thud: 0.8 } },
      { beat: 17, san: "Kc4" },
      { beat: 18, san: "Rxd5", arrow: true, label: "Rxd5 (QUEEN)", fx: { flash: 1, shake: 18, punch: 1.1, ring: true, boom: true, thud: 1.1 } },
    ],
    caps,
    ring: { beat: 4, end: 14 },
    creep: [{ beat: 8, end: 14, z: 1.04 }],
    sfx: [4, 6, 8, 10, 12].map((b) => ({ beat: b, kind: "tick" as const, gain: 0.8 })).concat([{ beat: 13, kind: "tickHi", gain: 0.9 }, { beat: 13.5, kind: "tickHi", gain: 0.9 }]),
    keyBeats: [],
    contact: [0.4, 4.1, 9, 13.5, 14 + fr(1), 16 + fr(1), 18 + fr(1), 19.5, 23],
    coverBeat: 1.5,
    caption: [
      "Black to play. Can you find the move in 5 seconds?",
      "",
      "Hint: check first, then look at what's standing behind the king.",
      "",
      "Comment your move. Answer in the video. A real game position, engine-checked. By ChessInt.",
      "",
      "#chess #chesspuzzle #chesstactics #guessthemove #chessindia",
    ].join("\n"),
    alt: `Reel: chess puzzle, Black to play, FEN ${PUZ.fen}. The answer is Ra4+, then Ra5+ skewers the king and wins the queen.`,
    notes: { puzzleId: PUZ.id, fen: PUZ.fen, best: "Ra4+", idea: "skewer wins the queen (both king replies lose it)" },
  };
}

export const SPECS: Record<string, () => Reel2> = { "v2-sacrifice": immortal, "v2-guess": guess };
