// v2 reel renderer: beat-grid timeline -> layered per-frame SVG compositing (zoom/shake/flash are cheap transforms) -> raw RGBA piped to ffmpeg.
//   tsx src/reel2.ts [--only v2-sacrifice|v2-guess] [--music file --bpm 140 --drop 12.5]   (external track replaces our own bed)
//   tsx src/reel2.ts --licensed sacrifice|guess [--track file.mp3] [--drop-index 1] [--bpm n] [--date 2026-12-11] [--outdir dir]
//     analyses the track, anchors the reel's key beat on its drop, adopts its BPM, writes a publish-ready dir under out/
// Every distinct board/caption image is rasterised once (satori/resvg) and reused; held frames reuse the previous RGBA buffer.
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { Chess } from "chess.js";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pieceInner } from "./board.ts";
import { fonts, h, text } from "./render.ts";
import { arg } from "./util.ts";
import { writeWav, generateMusic, bedMix, lufsOf, rmsDb, type MusicStyle, type SfxEv, type SfxKind } from "./music.ts";
import { SPECS, VO_SPECS, immortal, immortalVo, guess } from "./reels2.ts";
import { analyzeTrack, decodeMono, type TrackInfo } from "./analyze-track.ts";
import { loadPcm, normGain, buildTrack, masterMix, VOICE_CHAIN } from "./voice.ts";

export const W = 1080, H = 1920, FPS = 30;
const FFMPEG = process.env.FFMPEG ?? "/opt/homebrew/bin/ffmpeg";
const HERE = dirname(fileURLToPath(import.meta.url));
export const OUT_ROOT = resolve(HERE, "../out");
export const BX = 80, BY = 468, BS = 920; // board; IG safe zone: nothing but board under y=220 / over y=1540
const CX = BX + BS / 2, CY = BY + BS / 2;

// ---------------------------------------------------------------- spec types
export type CapLine = { t: string; size?: number; color?: string; chip?: string; chipFg?: string; mt?: number };
export type Cap = { beat: number; end: number; lines: CapLine[]; at?: "top" | "bottom" | "mid"; dim?: number; pop?: boolean; popS?: number };
export type Fx = { flash?: number; shake?: number; punch?: number; ring?: boolean; thud?: number; boom?: boolean; whoosh?: boolean; tint?: number; fail?: boolean };
export type MoveEv = { beat: number; san: string; animBeats?: number; slow?: boolean; arrow?: boolean; fx?: Fx; label?: string };
export type PosEv = { beat: number; fen: string; hl?: { sq: string; tone: "bad" | "accent" }[]; arrows?: { from: string; to: string }[]; label?: string };
/** voice-over: clips placed at `at` seconds (sample 0 of the clip), music ducked inside `duck` intervals, table lines for the CLI */
export type VoTrack = { clips: { wav: string; at: number; s0: number; s1: number }[]; duck: [number, number][]; duckDb: number; sfxDuckDb: number; report: string[] };
export type Reel2 = {
  slug: string; style: MusicStyle; bpm: number; totalBeats: number; dropBeat: number; flip?: boolean;
  theme: { accent: string; accent2: string; bgIn: string; bgOut: string; light: string; dark: string };
  pos: PosEv[]; moves: MoveEv[]; caps: Cap[];
  ring?: { beat: number; end: number };
  creep?: { beat: number; end: number; z: number }[];
  sfx?: { beat: number; kind: SfxKind; gain?: number }[];
  vo?: VoTrack;
  keyBeats: { name: string; beat: number }[]; // printed in the beat-grid table
  contact: number[]; coverBeat: number;       // beats (fractional) to sample for contact.png / cover.png
  caption: string; alt?: string; notes?: Record<string, unknown>;
  noPulse?: boolean; // voiced reels: no beat-phase board glow pulse (there is no musical grid)
};

// ---------------------------------------------------------------- helpers
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeOutCubic = (u: number) => 1 - Math.pow(1 - clamp(u), 3);
const easeInOutSine = (u: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(u));
const sqXY = (s: string) => ({ f: s.charCodeAt(0) - 97, r: Number(s[1]) - 1 });
const uriOf = (png: Buffer | Uint8Array) => `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
const hex2rgba = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

// ---------------------------------------------------------------- board raster
type Hl = { sq: string; color: string; op: number };
type BoardArgs = { fen: string; flip: boolean; hl: Hl[]; arrows: { from: string; to: string; color: string }[]; anim?: { from: string; to: string; p: number; lift: number }; light: string; dark: string };
function boardPng(a: BoardArgs): Uint8Array {
  const u = BS / 8, pos = (f: number, r: number) => ({ x: (a.flip ? 7 - f : f) * u, y: (a.flip ? r : 7 - r) * u });
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${BS}" height="${BS}" viewBox="0 0 ${BS} ${BS}"><defs><clipPath id="c"><rect width="${BS}" height="${BS}" rx="26"/></clipPath></defs><g clip-path="url(#c)">`;
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { const { x, y } = pos(f, r); s += `<rect x="${x}" y="${y}" width="${u}" height="${u}" fill="${(f + r) % 2 === 0 ? a.dark : a.light}"/>`; }
  for (const h of a.hl) { const { f, r } = sqXY(h.sq), { x, y } = pos(f, r); s += `<rect x="${x}" y="${y}" width="${u}" height="${u}" fill="${h.color}" fill-opacity="${h.op}"/>`; }
  let moving = "";
  fenRows(a.fen).forEach((row, i) => {
    let f = 0; const r = 7 - i;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += Number(ch); continue; }
      const key = (ch === ch.toUpperCase() ? "l" : "d") + ch.toLowerCase(), { x, y } = pos(f, r), name = String.fromCharCode(97 + f) + (r + 1);
      if (a.anim && a.anim.from === name) {
        const A = { x, y }, tt = sqXY(a.anim.to), B = pos(tt.f, tt.r), p = a.anim.p, sz = u * (1 + a.anim.lift * Math.sin(Math.PI * p)), off = (sz - u) / 2;
        const mx = A.x + (B.x - A.x) * p, my = A.y + (B.y - A.y) * p;
        moving = `<ellipse cx="${mx + u / 2 + 6}" cy="${my + u * 0.9 + 6 * a.anim.lift * 8 * Math.sin(Math.PI * p)}" rx="${u * 0.32}" ry="${u * 0.08}" fill="#000" fill-opacity="0.35"/><svg x="${mx - off}" y="${my - off - u * a.anim.lift * 0.6 * Math.sin(Math.PI * p)}" width="${sz}" height="${sz}" viewBox="0 0 45 45">${pieceInner(key)}</svg>`;
      } else s += `<svg x="${x}" y="${y}" width="${u}" height="${u}" viewBox="0 0 45 45">${pieceInner(key)}</svg>`;
      f++;
    }
  });
  s += moving;
  for (const ar of a.arrows) {
    const A = sqXY(ar.from), B = sqXY(ar.to), pa = pos(A.f, A.r), pb = pos(B.f, B.r);
    const x1 = pa.x + u / 2, y1 = pa.y + u / 2, x2 = pb.x + u / 2, y2 = pb.y + u / 2, dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    const head = u * 0.55, w = u * 0.2, ex = x2 - ux * head * 0.9, ey = y2 - uy * head * 0.9;
    s += `<g opacity="0.92"><line x1="${x1 + ux * u * 0.25}" y1="${y1 + uy * u * 0.25}" x2="${ex}" y2="${ey}" stroke="${ar.color}" stroke-width="${w}" stroke-linecap="round"/><polygon fill="${ar.color}" points="${x2},${y2} ${ex - uy * head * 0.6},${ey + ux * head * 0.6} ${ex + uy * head * 0.6},${ey - ux * head * 0.6}"/></g>`;
  }
  s += `</g><rect x="1.5" y="1.5" width="${BS - 3}" height="${BS - 3}" rx="25" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="3"/></svg>`;
  return new Resvg(s, { fitTo: { mode: "width", value: BS } }).render().asPng();
}
const fenRows = (fen: string) => fen.split(" ")[0].split("/");
const kingSquare = (c: Chess, color: "w" | "b") => { for (const row of c.board()) for (const p of row) if (p && p.type === "k" && p.color === color) return p.square; return "e1"; };

// ---------------------------------------------------------------- caption raster (satori, transparent)
const OUTLINE = (() => { const o: string[] = []; for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; o.push(`${(Math.cos(a) * 6).toFixed(1)}px ${(Math.sin(a) * 6).toFixed(1)}px 0 #000`); } o.push("0 10px 26px rgba(0,0,0,0.75)"); return o.join(", "); })();
const fitSize = (t: string, size: number, maxW = 960) => Math.min(size, Math.floor(maxW / (t.length * 0.66)));
async function capImage(c: Cap): Promise<{ uri: string; h: number }> {
  const lines = c.lines.map((l) => ({ ...l, fs: fitSize(l.t, l.size ?? 88, l.chip ? 880 : 960) }));
  const hh = Math.ceil(lines.reduce((a, l) => a + l.fs * 1.04 + (l.mt ?? 0) + (l.chip ? 20 : 0), 0) + 24);
  const tree = h("div", { width: W, height: hh, flexDirection: "column", alignItems: "center", justifyContent: "center", fontFamily: "Inter" }, lines.map((l) =>
    h("div", { marginTop: l.mt ?? 0, ...(l.chip ? { background: l.chip, padding: "8px 36px", borderRadius: 26 } : {}) },
      [text(l.t, { fontSize: l.fs, fontWeight: 700, color: l.chip ? (l.chipFg ?? "#fff") : (l.color ?? "#ffffff"), lineHeight: 1.0, letterSpacing: -1, textAlign: "center", ...(l.chip ? {} : { textShadow: OUTLINE }) })])));
  const svg = await satori(tree as any, { width: W, height: hh, fonts });
  return { uri: uriOf(new Resvg(svg, { fitTo: { mode: "width", value: W } }).render().asPng()), h: hh };
}
async function digitImage(d: string, color: string): Promise<string> {
  const tree = h("div", { width: 140, height: 140, alignItems: "center", justifyContent: "center", fontFamily: "Inter" }, [text(d, { fontSize: 88, fontWeight: 700, color, textShadow: "0 4px 12px rgba(0,0,0,0.7)" })]);
  const svg = await satori(tree as any, { width: 140, height: 140, fonts });
  return uriOf(new Resvg(svg, { fitTo: { mode: "width", value: 140 } }).render().asPng());
}

// ---------------------------------------------------------------- timeline compile
type Step =
  | { kind: "pos"; t: number; fen: string; hl: Hl[]; arrows: { from: string; to: string; color: string }[] }
  | { kind: "move"; t0: number; tL: number; before: string; after: string; from: string; to: string; slow: boolean; arrow: boolean; hlAfter: Hl[]; sfx: SfxKind; fx: Fx; san: string };

export type Timeline = { steps: Step[]; sfx: SfxEv[]; landings: { name: string; beat: number; tL: number; frame: number; fx: Fx }[] };
function compile(sp: Reel2): Timeline {
  const beatS = 60 / sp.bpm, T = (b: number) => b * beatS;
  const th = sp.theme, sfx: SfxEv[] = [], steps: Step[] = [], landings: Timeline["landings"] = [];
  const order = [...sp.pos.map((p) => ({ b: p.beat, p })), ...sp.moves.map((m) => ({ b: m.beat, m }))].sort((a, b) => a.b - b.b);
  let fen = "";
  for (const o of order) {
    if ("p" in o) {
      const p = o.p; fen = p.fen;
      steps.push({ kind: "pos", t: T(p.beat), fen, hl: (p.hl ?? []).map((h) => ({ sq: h.sq, color: h.tone === "bad" ? "#ef4444" : th.accent, op: 0.55 })), arrows: (p.arrows ?? []).map((a) => ({ ...a, color: th.accent2 })) });
      continue;
    }
    const m = o.m, c = new Chess(fen), mv = c.move(m.san), after = c.fen(), animS = (m.animBeats ?? 0.5) * beatS, tL = T(m.beat);
    const kind: SfxKind = mv.san.includes("#") || mv.san.includes("+") ? "check" : mv.captured ? "capture" : "move";
    const hl: Hl[] = [{ sq: mv.from, color: th.accent, op: 0.28 }, { sq: mv.to, color: th.accent, op: 0.5 }];
    if (c.inCheck()) hl.push({ sq: kingSquare(c, c.turn()), color: "#ef4444", op: 0.65 });
    steps.push({ kind: "move", t0: tL - animS, tL, before: fen, after, from: mv.from, to: mv.to, slow: !!m.slow, arrow: !!m.arrow, hlAfter: hl, sfx: kind, fx: m.fx ?? {}, san: mv.san });
    sfx.push({ t: tL, kind, gain: 1 }, { t: tL, kind: "thud", gain: m.fx?.thud ?? 0.45 });
    if (m.fx?.fail) sfx.push({ t: tL, kind: "fail", gain: 1.3 });
    if (m.fx?.boom) sfx.push({ t: tL, kind: "boom", gain: 1 });
    if (m.fx?.whoosh) sfx.push({ t: tL - 0.55, kind: "whooshUp", gain: 0.9 });
    landings.push({ name: m.label ?? mv.san, beat: m.beat, tL, frame: Math.round(tL * FPS), fx: m.fx ?? {} });
    fen = after;
  }
  for (const e of sp.sfx ?? []) sfx.push({ t: T(e.beat), kind: e.kind, gain: e.gain });
  steps.sort((a, b) => (a.kind === "pos" ? a.t : a.t0) - (b.kind === "pos" ? b.t : b.t0));
  for (let i = 1; i < steps.length; i++) { const p = steps[i - 1], s = steps[i]; const pe = p.kind === "pos" ? p.t : p.tL, ss = s.kind === "pos" ? s.t : s.t0; if (ss < pe - 1e-6) throw new Error(`overlapping steps at ${ss.toFixed(3)}s (prev ends ${pe.toFixed(3)}s)`); }
  return { steps, sfx, landings };
}

// ---------------------------------------------------------------- per-frame state
type FS = { board: string; zoom: number; dx: number; dy: number; rot: number; flash: number; glow: number; tint: number; ring?: { frac: number; sec: number; pulse: number }; caps: { id: number; s: number; o: number }[]; shock?: { x: number; y: number; u: number }; dim: number };
const hash = (k: number) => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** VOICED mode: `bed` = licensed track as a low constant bed under the narration (no drop/beat logic), `gapDb` below the voice stem's loudness */
export type BedOpt = { file: string; offsetS: number; gapDb: number; fadeInS: number; fadeOutS: number; sfxPeak?: number };
export async function renderReel2(sp: Reel2, opts: { music?: { file: string; bpm: number; dropS: number }; bed?: BedOpt; outDir?: string } = {}) {
  if (opts.music) sp = { ...sp, bpm: opts.music.bpm }; // external track dictates the grid; spec stays beat-indexed
  const t00 = Date.now(), beatS = 60 / sp.bpm, th = sp.theme, T = (b: number) => b * beatS;
  const dir = opts.outDir ?? join(OUT_ROOT, "samples", sp.slug), tmp = join(OUT_ROOT, "tmp", sp.slug);
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); mkdirSync(tmp, { recursive: true });
  const tl = compile(sp);
  const nFrames = Math.round(T(sp.totalBeats) * FPS), durationS = nFrames / FPS;

  // ---- audio (music + SFX mixed in one Float32 buffer)
  let audioPath: string, music: ReturnType<typeof generateMusic>, stems: { voiceLufs: number; bedLufs: number } | undefined;
  if (opts.bed) {
    if (!sp.vo) throw new Error("bed mode needs a voice track");
    const parts = sp.vo.clips.map((c) => { const pcm = loadPcm(c.wav); return { pcm, at: c.at, gain: normGain(pcm, c.s0, c.s1) }; });
    const voice = buildTrack(parts, durationS), vProbe = join(tmp, "voice-probe.wav"); writeWav(vProbe, voice, voice);
    const voiceLufs = lufsOf(vProbe, VOICE_CHAIN + ",");
    const wavPath = join(tmp, "audio.wav"), b = bedMix({ file: opts.bed.file, offsetS: opts.bed.offsetS, durationS, voiceLufs, gapDb: opts.bed.gapDb, fadeInS: opts.bed.fadeInS, fadeOutS: opts.bed.fadeOutS, sfx: tl.sfx, sfxPeak: opts.bed.sfxPeak ?? 0.12, wavPath });
    stems = { voiceLufs, bedLufs: b.bedLufs };
    audioPath = join(tmp, "mix.wav"); masterMix(wavPath, voice, audioPath);
    const z = new Float32Array(1); music = { wavPath, bpm: sp.bpm, beatS, dropAtS: 0, durationS, peakDb: 0, left: z, right: z };
  } else {
  music = generateMusic({ style: sp.style, totalBeats: sp.totalBeats, dropBeat: sp.dropBeat, bpm: sp.bpm, wavPath: join(tmp, "audio.wav"), sfx: tl.sfx, external: opts.music, duck: sp.vo ? { intervals: sp.vo.duck, db: sp.vo.duckDb, sfxDb: sp.vo.sfxDuckDb } : undefined });
  audioPath = music.wavPath;
  if (sp.vo) { // voice on top of the ducked bed, two-pass loudnorm
    const parts = sp.vo.clips.map((c) => { const pcm = loadPcm(c.wav); return { pcm, at: c.at, gain: normGain(pcm, c.s0, c.s1) }; });
    audioPath = join(tmp, "mix.wav"); masterMix(music.wavPath, buildTrack(parts, music.durationS), audioPath);
  }
  }
  const buildDb = rmsDb(music.left, music.right, music.dropAtS - 4 * beatS, music.dropAtS - beatS), dropDb = rmsDb(music.left, music.right, music.dropAtS, music.dropAtS + 4 * beatS);

  // ---- layer caches
  const boardCache = new Map<string, string>();
  const boardUri = (a: BoardArgs, key: string) => { let u = boardCache.get(key); if (!u) { u = uriOf(boardPng(a)); boardCache.set(key, u); } return u; };
  const capImgs: { uri: string; h: number }[] = [];
  for (const c of sp.caps) capImgs.push(await capImage(c));
  const digits: Record<string, string> = {};
  if (sp.ring) for (let d = 5; d >= 1; d--) { digits[`${d}a`] = await digitImage(String(d), "#ffffff"); digits[`${d}r`] = await digitImage(String(d), "#ff5a5a"); }

  const moveSteps = tl.steps.filter((s): s is Extract<Step, { kind: "move" }> => s.kind === "move");
  const stepAt = (t: number) => { let cur: Step | undefined; for (const s of tl.steps) { if ((s.kind === "pos" ? s.t : s.t0) <= t + 1e-9) cur = s; else break; } return cur ?? tl.steps[0]; };

  const stateAt = (f: number): { fs: FS; board: BoardArgs; key: string } => {
    const t = f / FPS, st = stepAt(t);
    const common = { flip: !!sp.flip, light: th.light, dark: th.dark };
    let board: BoardArgs, key: string;
    if (st.kind === "pos") { board = { ...common, fen: st.fen, hl: st.hl, arrows: st.arrows }; key = `p|${st.fen}|${JSON.stringify(st.hl)}|${JSON.stringify(st.arrows)}`; }
    else if (t < st.tL - 1e-9) {
      const u = clamp((t - st.t0) / (st.tL - st.t0)), p = st.slow ? easeInOutSine(u) : easeOutCubic(u), pr = Math.round(p * 500) / 500;
      board = { ...common, fen: st.before, hl: [{ sq: st.from, color: th.accent, op: 0.3 }], arrows: st.arrow ? [{ from: st.from, to: st.to, color: th.accent2 }] : [], anim: { from: st.from, to: st.to, p: pr, lift: st.slow ? 0.45 : 0.14 } };
      key = `a|${st.before}|${st.from}${st.to}|${pr}|${st.arrow}|${st.slow}`;
    } else { board = { ...common, fen: st.after, hl: st.hlAfter, arrows: st.arrow ? [{ from: st.from, to: st.to, color: th.accent2 }] : [] }; key = `m|${st.after}|${st.from}${st.to}|${st.arrow}`; }

    // fx from landings
    let tint = 0, flash = 0, dx = 0, dy = 0, rot = 0, zoom = 1, glow = 0, shock: FS["shock"];
    for (const ms of moveSteps) {
      const fl = Math.round(ms.tL * FPS), k = f - fl, fx = ms.fx;
      if (k < 0) continue;
      if (fx.tint && k < 14) tint = Math.max(tint, fx.tint * (1 - k / 14));
      if (fx.flash && k < 3) flash = Math.max(flash, fx.flash * (1 - k / 3));
      if (fx.shake && k < 6) { const a = fx.shake * Math.pow(1 - k / 6, 1.4); dx += a * Math.cos(k * 2.4 + fl) * (hash(k + fl) > 0.5 ? 1 : -1); dy += a * Math.sin(k * 3.1 + fl); rot += (a / 40) * (k % 2 ? 1 : -1); }
      if (fx.punch) { const peak = fx.punch - 1; zoom = Math.max(zoom, 1 + peak * (k < 4 ? easeOutCubic((k + 1) / 4) : 1 - easeInOutSine((k - 4) / 16))); }
      if (fx.flash) glow = Math.max(glow, Math.exp(-k / 9));
      if (fx.ring && k < 12) { const sq = sqXY(ms.to), x = BX + ((sp.flip ? 7 - sq.f : sq.f) + 0.5) * (BS / 8), y = BY + ((sp.flip ? sq.r : 7 - sq.r) + 0.5) * (BS / 8); shock = { x, y, u: k / 12 }; }
    }
    for (const c of sp.creep ?? []) if (t >= T(c.beat) - 1e-9 && t < T(c.end)) zoom = Math.max(zoom, 1 + (c.z - 1) * Math.pow(clamp((t - T(c.beat)) / (T(c.end) - T(c.beat))), 2));
    const bphase = ((t / beatS) % 1); if (!sp.noPulse) glow = Math.max(glow, 0.55 * Math.exp(-bphase * 4.5));

    // ring (puzzle countdown)
    let ring: FS["ring"];
    if (sp.ring && t >= T(sp.ring.beat) - 1e-9 && t < T(sp.ring.end)) {
      const r0 = T(sp.ring.beat), r1 = T(sp.ring.end), left = r1 - t, sec = Math.ceil(left - 1e-6), within = (left % 1) / 1;
      ring = { frac: left / (r1 - r0), sec: clamp(sec, 1, 5), pulse: Math.exp(-(1 - within) * 9) };
    }
    // captions
    const caps: FS["caps"] = []; let dim = 0;
    sp.caps.forEach((c, id) => {
      const f0 = Math.round(T(c.beat) * FPS), f1 = Math.round(T(c.end) * FPS);
      if (f < f0 || f >= f1) return;
      const k = f - f0, pop = c.pop !== false;
      caps.push({ id, s: pop ? 1 + (c.popS ?? 0.32) * (1 - easeOutCubic(k / 5)) : 1, o: pop ? clamp((k + 1) / 3) : 1 });
      if (c.dim) dim = Math.max(dim, c.dim * clamp((k + 1) / 8));
    });
    return { fs: { board: key, zoom, dx, dy, rot, tint, flash, glow, ring, caps, shock, dim }, board, key };
  };

  // ---- compose
  const glowLayers = (a: number) => { let s = ""; for (let i = 0; i < 6; i++) { const g = 8 + i * 16; s += `<rect x="${BX - g}" y="${BY - g}" width="${BS + 2 * g}" height="${BS + 2 * g}" rx="${30 + g}" fill="${th.accent}" fill-opacity="${(a * 0.05 * (1 - i / 7)).toFixed(4)}"/>`; } return s; };
  const compose = (fs: FS, uri: string): string => {
    const capSvg = fs.caps.map((c) => {
      const cap = sp.caps[c.id], img = capImgs[c.id], cy = cap.at === "bottom" ? 1466 : cap.at === "mid" ? 900 : 234 + img.h / 2;
      return `<g opacity="${c.o.toFixed(3)}" transform="translate(${W / 2} ${cy}) scale(${c.s.toFixed(4)}) translate(${-W / 2} ${-cy})"><image x="0" y="${cy - img.h / 2}" width="${W}" height="${img.h}" href="${img.uri}"/></g>`;
    }).join("");
    let ringSvg = "";
    if (fs.ring) {
      const R = 52, C = 2 * Math.PI * R, cx = W / 2, cy = 1466, danger = fs.ring.sec <= 2, col = danger ? "#ff4d4d" : th.accent2, sw = 12 + 5 * fs.ring.pulse;
      ringSvg = `<g transform="translate(${cx} ${cy}) scale(${(1 + 0.07 * fs.ring.pulse).toFixed(3)})"><circle r="${R + 10}" fill="#000" fill-opacity="0.55"/><circle r="${R}" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="12"/><circle r="${R}" fill="none" stroke="${col}" stroke-width="${sw.toFixed(1)}" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - fs.ring.frac)).toFixed(1)}" transform="rotate(-90)"/><image x="-70" y="-70" width="140" height="140" href="${digits[`${fs.ring.sec}${danger ? "r" : "a"}`]}"/></g>`;
    }
    const shock = fs.shock ? `<circle cx="${fs.shock.x}" cy="${fs.shock.y}" r="${40 + 330 * easeOutCubic(fs.shock.u)}" fill="none" stroke="#ffffff" stroke-opacity="${(0.9 * (1 - fs.shock.u)).toFixed(3)}" stroke-width="${(18 * (1 - fs.shock.u) + 2).toFixed(1)}"/><circle cx="${fs.shock.x}" cy="${fs.shock.y}" r="${20 + 220 * easeOutCubic(fs.shock.u)}" fill="none" stroke="${th.accent}" stroke-opacity="${(0.8 * (1 - fs.shock.u)).toFixed(3)}" stroke-width="10"/>` : "";
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>
<radialGradient id="bg" cx="50%" cy="46%" r="75%"><stop offset="0" stop-color="${th.bgIn}"/><stop offset="1" stop-color="${th.bgOut}"/></radialGradient>
<radialGradient id="vg" cx="50%" cy="50%" r="72%"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.72"/></radialGradient></defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<g transform="translate(${(CX + fs.dx).toFixed(2)} ${(CY + fs.dy).toFixed(2)}) rotate(${fs.rot.toFixed(3)}) scale(${fs.zoom.toFixed(4)}) translate(${-CX} ${-CY})">${glowLayers(0.6 + fs.glow * 2.2)}<image x="${BX}" y="${BY}" width="${BS}" height="${BS}" href="${uri}"/>${shock}</g>
<rect width="${W}" height="${H}" fill="url(#vg)"/>
${fs.dim ? `<rect width="${W}" height="${H}" fill="#000" fill-opacity="${fs.dim.toFixed(3)}"/>` : ""}${ringSvg}${capSvg}
${fs.tint > 0.001 ? `<rect width="${W}" height="${H}" fill="#ff1f1f" fill-opacity="${fs.tint.toFixed(3)}"/>` : ""}${fs.flash > 0.001 ? `<rect width="${W}" height="${H}" fill="#fff" fill-opacity="${fs.flash.toFixed(3)}"/>` : ""}</svg>`;
  };

  // ---- encode: raw RGBA -> ffmpeg
  const mp4 = join(dir, "reel.mp4");
  const ff = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "-", "-i", audioPath,
    "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-r", String(FPS), "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-t", durationS.toFixed(4), "-movflags", "+faststart", mp4], { stdio: ["pipe", "inherit", "inherit"] });
  const done = once(ff, "close");
  let lastKey = "", lastBuf: Buffer | null = null, rendered = 0;
  const coverF = Math.round(T(sp.coverBeat) * FPS);
  for (let f = 0; f < nFrames; f++) {
    const { fs, board, key } = stateAt(f);
    const fkey = JSON.stringify({ ...fs, board: key });
    if (fkey !== lastKey || !lastBuf) {
      const svg = compose(fs, boardUri(board, key));
      lastBuf = Buffer.from(new Resvg(svg, { fitTo: { mode: "width", value: W } }).render().pixels); lastKey = fkey; rendered++;
    }
    if (!ff.stdin.write(lastBuf)) await once(ff.stdin, "drain");
    if (f === coverF) writeFileSync(join(dir, "cover.png"), Buffer.from(new Resvg(compose(fs, boardUri(board, key)), { fitTo: { mode: "width", value: W } }).render().asPng()));
  }
  ff.stdin.end();
  const [code] = await done;
  if (code !== 0) throw new Error(`ffmpeg exited ${code}`);

  // ---- contact sheet from the encoded mp4 (sampled at key moments)
  const stills: string[] = [];
  sp.contact.slice(0, 9).forEach((b, i) => {
    const png = join(tmp, `c${i}.png`);
    execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-ss", ((Math.round(T(b) * FPS) + 0.5) / FPS).toFixed(4), "-i", mp4, "-frames:v", "1", "-vf", "scale=360:640", png]);
    stills.push(png);
  });
  const g = 10, cw = 3 * 360 + 4 * g, ch = 3 * 640 + 4 * g;
  const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}"><rect width="100%" height="100%" fill="#222"/>${stills.map((p, i) => `<image x="${g + (i % 3) * (360 + g)}" y="${g + Math.floor(i / 3) * (640 + g)}" width="360" height="640" href="${uriOf(readFileSync(p))}"/>`).join("")}</svg>`;
  writeFileSync(join(dir, "contact.png"), Buffer.from(new Resvg(sheet).render().asPng()));
  writeFileSync(join(dir, "caption.txt"), sp.caption + "\n");
  if (sp.alt) writeFileSync(join(dir, "alt.txt"), sp.alt + "\n");
  writeFileSync(join(dir, "spec.json"), JSON.stringify({ ...sp, durationS, bpm: music.bpm, dropAtS: music.dropAtS, sfx: tl.sfx.length }, null, 2));
  const lines = tl.landings.map((l) => `${l.name.padEnd(10)} beat ${String(l.beat).padStart(5)}  t=${l.tL.toFixed(3)}s  frame ${String(l.frame).padStart(4)} (${(l.frame / FPS).toFixed(3)}s, err ${((l.frame / FPS - l.tL) * 1000).toFixed(1)}ms)  ${Object.keys(l.fx).join(",")}`);
  const dropFrame = Math.round(music.dropAtS * FPS);
  return { stems, dir, mp4, durationS, nFrames, rendered, ms: Date.now() - t00, bpm: music.bpm, beatS, dropAtS: music.dropAtS, dropFrame, peakDb: music.peakDb, buildDb, dropDb, table: lines.join("\n") };
}

// ---------------------------------------------------------------- licensed-track driver
const MUSIC_DIR = join(OUT_ROOT, "music");
const TRACK_META: Record<string, { title: string; artist: string; url: string }> = {
  "p2-drift-phonk-subclair.mp3": { title: "Drift Phonk (Instrumental)", artist: "Sub_Clair", url: "https://pixabay.com/music/phonk-drift-phonk-instrumental-633169/" },
  "t1-tension-countdown-leberch.mp3": { title: "Tension Countdown", artist: "Leberch", url: "https://pixabay.com/music/suspense-tension-countdown-510208/" },
};
const LICENSED = {
  sacrifice: { track: "p2-drift-phonk-subclair.mp3", dir: "2026-12-11-immortal-game", build: (bpm: number) => immortal(bpm), minDropBeat: 24 },
  "sacrifice-vo": { track: "p2-drift-phonk-subclair.mp3", dir: "2026-12-11-immortal-game", build: (bpm: number) => immortalVo(bpm), minDropBeat: 24 },
  guess: { track: "t1-tension-countdown-leberch.mp3", dir: "2026-12-13-guess-skewer", build: (bpm: number) => guess(bpm), minDropBeat: 16 },
} as const;

type LicCfg = { track: string; dir: string; build: (bpm: number) => Reel2 | Promise<Reel2> };
type LicOpts = { track?: string; dropIndex?: number; bpm?: number; outDir?: string; date?: string };
export async function renderLicensed(kind: keyof typeof LICENSED, o: LicOpts = {}) { return renderLicensedCfg(LICENSED[kind], o); }
/** Spec-driven licensed render: cfg.build(bpm) supplies the Reel2, cfg.dir the out/ folder (or o.outDir). */
export async function renderLicensedCfg(cfg: LicCfg, o: LicOpts = {}) {
  const trackFile = o.track ? resolve(o.track) : join(MUSIC_DIR, cfg.track), pcm = decodeMono(trackFile);
  const g: TrackInfo = analyzeTrack(trackFile, undefined, pcm);
  const gbpm = o.bpm ?? g.bpm;
  // drop choice: best-ranked (or --drop-index) candidate with enough track before it for the reel's pre-drop part and enough after it
  const probe = await cfg.build(gbpm), beatS0 = 60 / gbpm, preS = probe.dropBeat * beatS0, postS = (probe.totalBeats - probe.dropBeat) * beatS0;
  const ok = g.drops.map((d, i) => ({ d, i })).filter(({ d }) => d.hitS >= preS + 0.2 && d.hitS + postS <= g.durationS - 0.1);
  const pick = o.dropIndex != null ? g.drops[o.dropIndex - 1] : ok[0]?.d;
  if (!pick) throw new Error(`no usable drop in ${trackFile} (need >= ${preS.toFixed(1)}s before and ${postS.toFixed(1)}s after)`);
  // local refit of tempo/phase over the window the reel actually uses
  const loc = analyzeTrack(trackFile, { from: pick.hitS - preS, to: pick.hitS + postS }, pcm);
  const bpm = o.bpm ?? (Math.abs(loc.bpm - g.bpm) / g.bpm < 0.02 ? loc.bpm : g.bpm);
  const sp = await cfg.build(bpm), beatS = 60 / bpm, offsetS = pick.hitS - sp.dropBeat * beatS;
  const dir = o.outDir ? resolve(o.outDir) : join(OUT_ROOT, cfg.dir.replace(/^\d{4}-\d{2}-\d{2}/, o.date ?? cfg.dir.slice(0, 10)));
  const r = await renderReel2(sp, { music: { file: trackFile, bpm, dropS: pick.hitS }, outDir: dir });
  const meta = TRACK_META[trackFile.split("/").pop()!] ?? { title: trackFile.split("/").pop()!, artist: "unknown", url: "" };
  writeFileSync(join(dir, "music.txt"), [`Track: ${meta.title}`, `Artist: ${meta.artist}`, `Source: ${meta.url} (Pixabay Content License, free for commercial use, no attribution required)`, `File: ${trackFile.split("/").pop()}`,
    `Offset used: reel t=0 = track ${offsetS.toFixed(3)}s (reel runs ${offsetS.toFixed(3)}s - ${(offsetS + r.durationS).toFixed(3)}s of the track)`, `Drop: track ${pick.hitS.toFixed(3)}s = reel ${(sp.dropBeat * beatS).toFixed(3)}s (frame ${r.dropFrame}), jump ${pick.before.toFixed(1)} -> ${pick.after.toFixed(1)} dB`,
    `Tempo: ${bpm} BPM (global ${g.bpm}, local fit ${loc.bpm}, local grid-fit ${(loc.gridFit * 100).toFixed(0)}%)`, `Mix: -14 LUFS integrated, limiter ceiling -2.4 dBFS, last 0.8 s faded, generated impact SFX ~7 dB under the track`].join("\n") + "\n");
  return { r, g, loc, pick, bpm, offsetS, dir, sp, trackFile };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const lic = arg("licensed") as keyof typeof LICENSED | undefined;
  if (lic) {
    renderLicensed(lic, { track: arg("track"), dropIndex: arg("drop-index") ? Number(arg("drop-index")) : undefined, bpm: arg("bpm") ? Number(arg("bpm")) : undefined, outDir: arg("outdir"), date: arg("date") }).then((x) => {
      if (x.sp.vo) console.log(x.sp.vo.report.join("\n"));
      console.log(`== ${lic}: ${x.dir}\n   ${x.r.durationS.toFixed(3)}s ${x.r.nFrames}f, bpm ${x.bpm} (global ${x.g.bpm}, local ${x.loc.bpm}), track offset ${x.offsetS.toFixed(3)}s, drop hit ${x.pick.hitS.toFixed(3)}s -> reel frame ${x.r.dropFrame}\n${x.r.table}`);
    }).catch((e) => { console.error(e); process.exit(1); });
  } else {
  const only = arg("only"), ext = arg("music") ? { file: arg("music")!, bpm: Number(arg("bpm", "130")), dropS: Number(arg("drop", "0")) } : undefined;
  (async () => {
    const jobs: [string, () => Reel2 | Promise<Reel2>][] = [...Object.entries(SPECS), ...Object.entries(VO_SPECS).filter(([k]) => only === k)]; // voiced specs only when asked for by name
    for (const [slug, build] of jobs) {
      if (only && only !== slug) continue;
      const sp = await build(), r = await renderReel2(sp, { music: ext });
      if (sp.vo) console.log(sp.vo.report.join("\n"));
      console.log(`\n== ${slug}: ${r.durationS.toFixed(2)}s, ${r.nFrames} frames (${r.rendered} composited) in ${(r.ms / 1000).toFixed(1)}s\n   bpm ${r.bpm}, beat ${r.beatS.toFixed(4)}s, drop ${r.dropAtS.toFixed(3)}s = frame ${r.dropFrame}\n   music peak ${r.peakDb.toFixed(2)} dBFS, RMS build ${r.buildDb.toFixed(1)} dB -> drop ${r.dropDb.toFixed(1)} dB\n${r.table}\n   ${r.mp4}`);
    }
  })();
  }
}
void existsSync;
