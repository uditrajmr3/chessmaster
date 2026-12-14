// Generic VOICED reel: narration drives all timing; a licensed track is only a low constant bed (no drop, no beat snapping, no montage).
//   tsx src/voiced.ts specs/<spec>.json
// Spec: { slug, outDir, pgn (relative to the spec file), startPly, orientation, track, trackOffsetS?, bedGapDb?, lines[{text, moves[{san, at, label?, fx?}], hl?, endCard?}], caption, alt }
//   moves[].at = a word (case-sensitive substring of the line) the move lands on; fx = "big" | "mate".
import { Chess } from "chess.js";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderReel2, type Cap, type Fx, type MoveEv, type Reel2 } from "./reel2.ts";
import { synth, loadPcm, analyse, wordAt, chunkWords } from "./voice.ts";

const HERE = dirname(fileURLToPath(import.meta.url)), OUT_ROOT = resolve(HERE, "../out");
type SpecMove = { san: string; at: string; label?: string; fx?: "big" | "mate" | "fail" };
type SpecLine = { text: string; say?: string; stat?: { big: string; small?: string }; moves: SpecMove[]; hl?: { sq: string; tone: "bad" | "accent" }[]; endCard?: { title: string; sub?: string } };
export type VoicedSpec = { slug: string; outDir: string; pgn?: string; startPly?: number; startFen?: string; lang?: string; voice?: string; rate?: string; orientation: "white" | "black"; track: string; trackOffsetS?: number; bedGapDb?: number; lines: SpecLine[]; caption: string; alt?: string };

const FX: Record<"big" | "mate" | "fail", Fx> = {
  fail: { shake: 9, tint: 0.34, fail: true },
  big: { flash: 0.55, shake: 12, punch: 1.05, ring: true, thud: 0.9 },
  mate: { flash: 0.8, shake: 20, punch: 1.1, ring: true, thud: 1.1 },
};
const THEME = { accent: "#19e3c1", accent2: "#ffd166", bgIn: "#0a2a2c", bgOut: "#03090a", light: "#d8e8e4", dark: "#4d8a86" }; // mint/teal (the Immortal reel is pink)
const CHIP_FG = "#04211d", MUTED = "#0d2a28";
const PIECE_HOT = ["queen", "rook", "rooks", "bishop", "knight", "pawn", "check", "checkmate", "mate", "sacrifice",
  "क्वीन", "रूक", "चेक", "चेकमेट", "प्यादा", "किंग", "कुर्बान"];

/** Load a lichess PGN (path relative to the spec file) and replay it to startPly. */
export function replayPgn(specAbs: string, pgn: string, startPly: number) {
  const full = new Chess(); full.loadPgn(readFileSync(resolve(dirname(specAbs), pgn), "utf8").replace(/\{[^}]*\}/g, " ").replace(/\$\d+/g, " ")); // drop lichess comments/NAGs (chess.js rejects back-to-back comments)
  const hist = full.history(), g = new Chess(); hist.slice(0, startPly).forEach((m) => g.move(m));
  return { hist, g };
}

export async function buildVoiced(specPath: string): Promise<{ sp: Reel2; spec: VoicedSpec; trackFile: string; offsetS: number; gapDb: number; sfxPeak?: number }> {
  const specAbs = resolve(specPath), spec: VoicedSpec = JSON.parse(readFileSync(specAbs, "utf8"));
  // ---- replay PGN to startPly, then validate the spec's moves are the next mainline moves, in order
  const want = spec.lines.flatMap((l) => l.moves.map((m) => m.san));
  let startFen: string;
  if (spec.startFen) { // FEN start: every spec san must be the next legal move in sequence (chess.js throws on an illegal one)
    startFen = spec.startFen; const c = new Chess(startFen);
    want.forEach((san, i) => { try { c.move(san); } catch { throw new Error(`spec move #${i + 1} "${san}" is not legal from the start FEN sequence`); } });
  } else {
    if (!spec.pgn || spec.startPly == null) throw new Error("spec needs pgn + startPly, or startFen");
    const { hist, g } = replayPgn(specAbs, spec.pgn, spec.startPly); startFen = g.fen();
    want.forEach((san, i) => { const real = hist[spec.startPly! + i]; if (real !== san) throw new Error(`spec move #${i + 1} "${san}" is not the next PGN move (ply ${spec.startPly! + i + 1} is "${real ?? "<end of game>"}")`); });
  }
  const end = new Chess(startFen); want.forEach((m) => end.move(m));
  console.log(`start FEN: ${startFen}\nend: ${want.length} moves, ${end.isCheckmate() ? "CHECKMATE" : "not mate"}`);

  // ---- narration
  const clips = [];
  const hi = spec.lang === "hi", vOpt = { voice: spec.voice, lang: spec.lang === "hi" ? "hi-IN" : undefined, rate: spec.rate ?? (hi ? "+10%" : undefined) };
  for (const l of spec.lines) {
    // `say` = TTS-only text; same whitespace tokens as `text`, "_" inside a say token = space (e.g. "h6" -> "एच_सिक्स"); timing comes from the say tokens, anchors/captions from `text`
    const wav = await synth((l.say ?? l.text).replace(/_/g, " "), vOpt), pcm = loadPcm(wav);
    let an = analyse(pcm, l.say ?? l.text);
    if (l.say) {
      const tt = [...l.text.matchAll(/\S+/g)]; if (tt.length !== an.words.length) throw new Error(`say/text token count differs on "${l.text}"`);
      an = { ...an, words: an.words.map((w, i) => ({ ...w, w: tt[i][0], c0: tt[i].index!, c1: tt[i].index! + tt[i][0].length })) };
    }
    clips.push({ text: l.text, wav, an });
  }
  const hot = [...PIECE_HOT, ...spec.lines.flatMap((l) => l.text.split(/\s+/).map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, "")).filter((w) => /^[a-h][1-8]$/.test(w)))];
  const A = THEME.accent, caps: Cap[] = [], moves: MoveEv[] = [], report: string[] = [], voClips: { wav: string; at: number; s0: number; s1: number }[] = [];
  const pos: Reel2["pos"] = [{ beat: 0, fen: startFen }], land: Record<string, number> = {};
  const segT: { start: number; end: number; vs: number; ve: number }[] = [], B = (t: number) => t * 2; // internal grid: 120 bpm (no music grid exists; 1 beat = 0.5 s)
  const chips: { t0: number; line: number; text: string }[] = [];
  let cur = 0, lastLand = -1, curFen = startFen;
  report.push("seg  start   end     voice(start-end)   line / moves(land)");
  for (let i = 0; i < clips.length; i++) {
    const { text, wav, an } = clips[i], line = spec.lines[i], start = cur, lead = i === 0 ? 0.3 : 0.12;
    const vs = start + lead, ve = vs + (an.speechEnd - an.speechStart), abs = (t: number) => vs + (t - an.speechStart);
    voClips.push({ wav, at: vs - an.speechStart, s0: an.speechStart, s1: an.speechEnd });
    if (line.hl) pos.push({ beat: B(start), fen: curFen, hl: line.hl });
    const rows: string[] = [];
    for (const m of line.moves) {
      const w = wordAt(an, text, m.at); // throws when the anchor is missing
      const anim = m.fx ? 0.3 : 0.25, t0 = abs(w.t0) + 0.3 * (w.t1 - w.t0), tL = Math.max(t0, lastLand + anim + 0.02, start + anim + 0.02);
      moves.push({ beat: B(tL), san: m.san, animBeats: B(anim), fx: m.fx ? FX[m.fx] : undefined, label: m.label });
      land[m.san] = tL; lastLand = tL; { const c = new Chess(curFen); c.move(m.san); curFen = c.fen(); }
      if (m.label) chips.push({ t0: tL, line: i, text: m.label });
      rows.push(`${m.san}@${tL.toFixed(2)}[${w.w} ${abs(w.t0).toFixed(2)}-${abs(w.t1).toFixed(2)}]${tL > t0 + 0.005 ? ` (+${(tL - t0).toFixed(2)} late)` : ""}`);
    }
    const segEnd = Math.max(ve + 0.3, lastLand + 0.4, start + 1.5);
    const ch = chunkWords(an.words, hot);
    ch.forEach((k, j) => { // spoken-word captions, accent colour on the key words
      const b0 = Math.max(start, abs(k.t0) - 0.04), b1 = j + 1 < ch.length ? Math.max(b0 + 0.1, abs(ch[j + 1].t0) - 0.04) : Math.min(ve + 0.2, segEnd);
      caps.push({ beat: B(b0), end: B(b1), at: "top", popS: 0.1, lines: [{ t: k.text, size: 120, color: k.hot ? A : "#ffffff" }] });
    });
    segT.push({ start, end: segEnd, vs, ve });
    report.push(`${String(i + 1).padStart(2)}  ${start.toFixed(2).padStart(6)} ${segEnd.toFixed(2).padStart(6)}  ${vs.toFixed(2)}-${ve.toFixed(2)} (${(ve - vs).toFixed(2)}s)  "${text}" ${rows.join(" ")}  [words:${an.mode}, gaps ${an.gaps}/${an.breaks}]`);
    cur = segEnd;
  }
  const lastSeg = segT[segT.length - 1], total = lastSeg.ve + 0.9, totalBeats = Math.ceil(B(total));
  // move-label chips (bottom safe zone): from the landing to the end of that line, or to the next chip if sooner
  chips.forEach((c, k) => {
    const t1 = k + 1 < chips.length && chips[k + 1].line === c.line ? chips[k + 1].t0 : segT[c.line].end, mate = /MATE|#/.test(c.text);
    caps.push({ beat: B(c.t0), end: B(t1), at: "bottom", lines: [{ t: c.text, size: 56, chip: mate ? MUTED : A, chipFg: mate ? "#d9fff7" : CHIP_FG }] });
  });
  spec.lines.forEach((l, i) => { // stat card: big accent number, dimmed board behind (mid band, under the top spoken captions)
    if (!l.stat) return;
    const words = (l.stat.small ?? "").split(/\s+/).filter(Boolean), rows: string[] = []; let row = "";
    for (const w of words) { if (row && (row + " " + w).length > 22) { rows.push(row); row = w; } else row = row ? row + " " + w : w; } if (row) rows.push(row);
    caps.push({ beat: B(segT[i].start), end: B(segT[i].end), at: "mid", dim: 0.8, popS: 0.12, lines: [{ t: l.stat.big, size: 300, color: A }, ...rows.map((t, k) => ({ t, size: 64, color: "#ffffff", mt: k ? 6 : 14 }))] });
  });
  const ci = spec.lines.findIndex((l) => l.endCard);
  if (ci >= 0) { const e = spec.lines[ci].endCard!; caps.push({ beat: B(segT[ci].start), end: totalBeats, at: "mid", dim: 0.88, lines: [
    { t: e.title, size: 92 }, ...(e.sub ? [{ t: e.sub, size: 60, color: "#aef3e4", mt: 8 }] : []),
    { t: "Follow for more", size: 56, chip: A, chipFg: CHIP_FG, mt: 56 }, { t: "by ChessInt", size: 38, chip: MUTED, chipFg: "#d9fff7", mt: 22 }] }); }

  const hasFail = spec.lines.some((l) => l.moves.some((m) => m.fx === "fail"));
  const fxMoves = spec.lines.flatMap((l) => l.moves).filter((m) => m.fx), f4 = 4 / 30;
  const mateM = spec.lines.flatMap((l) => l.moves).find((m) => m.fx === "mate"), bigM = fxMoves.find((m) => m.fx === "big") ?? fxMoves[0];
  const hl1 = spec.lines.findIndex((l) => l.hl), firstMv = spec.lines.flatMap((l) => l.moves)[0], lastMv = spec.lines.flatMap((l) => l.moves).slice(-1)[0];
  const statSample = spec.lines.flatMap((l, i) => (l.stat ? [segT[i].start + 1.1] : []));
  const sample = [0.8, ...statSample, hl1 >= 0 ? segT[hl1].start + 1.3 : 1.5, land[firstMv.san] + 0.15, bigM && land[bigM.san] + f4, bigM && land[bigM.san] + 0.6, mateM && land[mateM.san] - 0.2, mateM && land[mateM.san] + f4, lastMv && land[lastMv.san] + 0.5, ci >= 0 ? segT[ci].start + 1.2 : total - 1].filter((x): x is number => typeof x === "number");
  const sp: Reel2 = {
    slug: spec.slug, style: "tension", bpm: 120, totalBeats, dropBeat: 0, flip: spec.orientation === "black", noPulse: true,
    theme: THEME, pos, moves, caps,
    sfx: mateM ? [{ beat: B(land[mateM.san] + 0.04), kind: "ding", gain: 0.9 }] : [],
    vo: { clips: voClips, duck: [], duckDb: 0, sfxDuckDb: 0, report },
    keyBeats: [], contact: sample.map(B), coverBeat: B(bigM ? land[bigM.san] + 0.25 : 1),
    caption: spec.caption, alt: spec.alt, notes: { source: spec.pgn, voice: `Azure ${spec.voice ?? "en-IN-NeerjaNeural"}, rate ${vOpt.rate ?? "+25%"}`, format: "voiced (bed, no drop sync)" },
  };
  const trackFile = join(OUT_ROOT, "music", spec.track);
  return { sp, spec, trackFile, offsetS: spec.trackOffsetS ?? 0, gapDb: spec.bedGapDb ?? 20, sfxPeak: hasFail ? 0.18 : undefined };
}

const TRACK_META: Record<string, { title: string; artist: string; url: string }> = {
  "t1-tension-countdown-leberch.mp3": { title: "Tension Countdown", artist: "Leberch", url: "https://pixabay.com/music/suspense-tension-countdown-510208/" },
  "p2-drift-phonk-subclair.mp3": { title: "Drift Phonk (Instrumental)", artist: "Sub_Clair", url: "https://pixabay.com/music/phonk-drift-phonk-instrumental-633169/" },
};

export async function renderVoiced(specPath: string) {
  const { sp, spec, trackFile, offsetS, gapDb, sfxPeak } = await buildVoiced(specPath);
  console.log(sp.vo!.report.join("\n"));
  const dir = join(OUT_ROOT, spec.outDir);
  const r = await renderReel2(sp, { bed: { file: trackFile, offsetS, gapDb, fadeInS: 0.8, fadeOutS: 1.2, sfxPeak }, outDir: dir });
  const meta = TRACK_META[spec.track] ?? { title: spec.track, artist: "unknown", url: "" };
  writeFileSync(join(dir, "music.txt"), [`Track: ${meta.title}`, `Artist: ${meta.artist}`, `Source: ${meta.url} (Pixabay Content License, free for commercial use, no attribution required)`, `File: ${spec.track}`,
    `Offset used: reel t=0 = track ${offsetS.toFixed(3)}s (reel runs ${offsetS.toFixed(3)}s - ${(offsetS + r.durationS).toFixed(3)}s of the track)`,
    `Role: low constant bed under the narration, no drop or beat sync. Bed integrated loudness ${r.stems!.bedLufs.toFixed(1)} LUFS vs voice ${r.stems!.voiceLufs.toFixed(1)} LUFS (gap ${(r.stems!.voiceLufs - r.stems!.bedLufs).toFixed(1)} dB), fades 0.8 s in / 1.2 s out`,
    `Mix: about -14 LUFS integrated after loudnorm`].join("\n") + "\n");
  console.log(`== ${dir}\n   ${r.durationS.toFixed(3)}s ${r.nFrames}f, rendered ${r.rendered} unique frames in ${(r.ms / 1000).toFixed(0)}s\n   voice ${r.stems!.voiceLufs.toFixed(2)} LUFS, bed ${r.stems!.bedLufs.toFixed(2)} LUFS, gap ${(r.stems!.voiceLufs - r.stems!.bedLufs).toFixed(2)} dB\n${r.table}`);
  return r;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const p = process.argv[2]; if (!p) { console.error("usage: tsx src/voiced.ts <spec.json>"); process.exit(1); }
  renderVoiced(p).catch((e) => { console.error(e); process.exit(1); });
}
