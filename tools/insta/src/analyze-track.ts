// Music file analyzer: BPM (onset autocorrelation + phase-drift refinement), beat phase, candidate "drop" times.
//   tsx src/analyze-track.ts [file ...]      (default: every mp3 in out/music/)
// analyzeTrack(file, {from,to}) restricts the tempo/phase fit to a window (what a reel actually uses); drops are always searched track-wide.
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const FFMPEG = process.env.FFMPEG ?? "/opt/homebrew/bin/ffmpeg";
const SR = 22050, HOP = 128, WIN = 256, HS = HOP / SR; // onset frame = 5.8 ms
const MUSIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../out/music");

export type Drop = { t: number; hitS: number; before: number; after: number; jump: number; gridErrS: number };
export type TrackInfo = { file: string; durationS: number; bpm: number; confidence: number; alt: { bpm: number; score: number }[]; firstBeatS: number; beatS: number; gridFit: number; drops: Drop[] };

export function decodeMono(file: string): Float32Array {
  const raw = execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-i", file, "-f", "f32le", "-ac", "1", "-ar", String(SR), "-"], { maxBuffer: 1 << 30 });
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength - (raw.byteLength % 4)));
}
const db = (p: number) => 10 * Math.log10(p + 1e-12);
const rmsEnv = (s: Float32Array, hop: number, win: number) => { const m = Math.floor((s.length - win) / hop), e = new Float32Array(m); for (let k = 0; k < m; k++) { let p = 0; for (let i = k * hop; i < k * hop + win; i++) p += s[i] * s[i]; e[k] = Math.sqrt(p / win); } return e; };

/** time (s) of the sharpest broadband attack within +-radius of t (2.9 ms resolution) */
export function hitNear(x: Float32Array, t: number, radius = 0.3): number {
  const H = 64, W = 192, a = Math.max(0, Math.round((t - radius) * SR)), b = Math.min(x.length, Math.round((t + radius) * SR));
  const e = rmsEnv(x.subarray(a, b), H, W); let best = 0, bk = 0;
  for (let k = 2; k < e.length; k++) { const d = Math.sqrt(e[k]) - Math.sqrt(e[k - 2]); if (d > best) { best = d; bk = k; } }
  return (a + bk * H + W / 2) / SR - 0.004; // attack onset sits a little before the window centre
}

export function analyzeTrack(file: string, win?: { from: number; to: number }, pcm?: Float32Array): TrackInfo {
  const x = pcm ?? decodeMono(file), n = Math.floor((x.length - WIN) / HOP), durS = x.length / SR;
  // band split: one-pole LP (~200 Hz) = kick/bass, remainder = everything else
  const lo = new Float32Array(x.length); { const a = 1 - Math.exp(-2 * Math.PI * 200 / SR); let y = 0; for (let i = 0; i < x.length; i++) { y += a * (x[i] - y); lo[i] = y; } }
  const hiPart = new Float32Array(x.length); for (let i = 0; i < x.length; i++) hiPart[i] = x[i] - lo[i];
  const eLo = rmsEnv(lo, HOP, WIN), eHi = rmsEnv(hiPart, HOP, WIN), eAll = rmsEnv(x, HOP, WIN);
  const flux = (e: Float32Array) => { const f = new Float32Array(n); for (let k = 1; k < n; k++) f[k] = Math.max(0, Math.sqrt(e[k]) - Math.sqrt(e[k - 1])); const m = f.reduce((a, b) => a + b, 0) / n || 1; return f.map((v) => v / m); };
  const fl = flux(eLo), fh = flux(eHi), onset = new Float32Array(n), onsetS = new Float32Array(n);
  for (let k = 0; k < n; k++) onset[k] = fl[k] + 0.6 * fh[k];
  for (let k = 2; k < n - 2; k++) onsetS[k] = (onset[k - 2] + 2 * onset[k - 1] + 3 * onset[k] + 2 * onset[k + 1] + onset[k + 2]) / 9;
  const i0 = win ? Math.max(0, Math.round(win.from / HS)) : 0, i1 = win ? Math.min(n - 1, Math.round(win.to / HS)) : n - 1;

  // --- tempo: autocorrelation of onset strength (70-180 BPM, mild 125-ish prior) -> coarse peaks -> fine ACF max -> phase-drift correction
  const lagOf = (bpm: number) => 60 / bpm / HS;
  const acfAt = (lag: number) => { const l0 = Math.floor(lag), fr = lag - l0; let s = 0, c = 0; for (let k = i0 + l0 + 1; k < i1; k++) { s += onset[k] * (onset[k - l0] * (1 - fr) + onset[k - l0 - 1] * fr); c++; } return s / Math.max(1, c); };
  const grid: { bpm: number; v: number }[] = [];
  for (let b = 70; b <= 180; b += 0.5) grid.push({ bpm: b, v: acfAt(lagOf(b)) * Math.exp(-0.5 * Math.pow(Math.log2(b / 125) / 0.9, 2)) });
  const meanV = grid.reduce((a, g) => a + g.v, 0) / grid.length;
  const peaks = grid.filter((g, i) => i > 0 && i < grid.length - 1 && g.v >= grid[i - 1].v && g.v >= grid[i + 1].v).sort((a, b) => b.v - a.v);
  const phaseAt = (bpm: number, a: number, b: number) => { // best comb phase (frames) inside [a,b)
    const p = lagOf(bpm); let best = -1e9, bestPh = 0;
    for (let ph = 0; ph < p; ph += 0.5) { let s = 0, c = 0; for (let t = a + ph; t < b - 2; t += p) { const i = Math.floor(t), fr = t - i; s += onsetS[i] * (1 - fr) + onsetS[i + 1] * fr; c++; } s /= Math.max(1, c); if (s > best) { best = s; bestPh = ph; } }
    return { score: best, ph: (a + bestPh) * HS }; // absolute seconds of a beat inside the segment
  };
  const fe = rmsEnv(x.subarray(Math.round(i0 * HS * SR), Math.round(i1 * HS * SR)), 64, 192), fo = Array.from(fe, (v, k) => (k ? Math.max(0, Math.sqrt(v) - Math.sqrt(fe[k - 1])) : 0));
  const pk = fo.map((v, k) => ({ v, t: i0 * HS + (k * 64 + 96) / SR })).filter((o, k) => k > 0 && k < fo.length - 1 && o.v >= fo[k - 1] && o.v >= fo[k + 1]).sort((a, b) => b.v - a.v).slice(0, Math.max(8, Math.floor(fo.length / 40)));
  const fitOf = (bpmV: number, first: number) => { const bs = 60 / bpmV; return pk.length ? pk.filter((o) => { const r = (((o.t - first) % bs) + bs) % bs; return Math.min(r, bs - r) < 0.035; }).length / pk.length : 0; };
  const spanS = (i1 - i0) * HS;
  const refine = (b0: number) => { let bb = b0, bs = -1e9; for (let b = b0 - 1.2; b <= b0 + 1.2; b += 0.02) { const v = acfAt(lagOf(b)); if (v > bs) { bs = v; bb = b; } } return { bpm: bb, raw: bs }; };
  const top = peaks.slice(0, 3).map((p) => ({ ...refine(p.bpm), acf: p.v })).sort((a, b) => b.acf - a.acf);
  let bpmF = top[0].bpm, tresillo = false;
  // 3:2 rule: a pulse of 3 eighths (tresillo, typical of phonk) autocorrelates at 2/3 of the real tempo; if 1.5x also carries a strong peak, take it
  if (bpmF * 1.5 <= 185) { const up = refine(bpmF * 1.5); if (up.raw >= 0.6 * top[0].raw) { bpmF = up.bpm; tresillo = true; } }
  if (spanS > 8) for (let it = 0; it < 3; it++) { // phase drift between the first and second half of the span corrects the period
    const beat = 60 / bpmF, h = Math.floor((i0 + i1) / 2), A = phaseAt(bpmF, i0, h), B = phaseAt(bpmF, h, i1);
    const ta = ((i0 + h) / 2) * HS, tb = ((h + i1) / 2) * HS; let d = (B.ph - A.ph) % beat; d -= Math.round(d / beat) * beat;
    const nb = Math.round((tb - ta) / beat); if (nb > 0) bpmF = 60 / (beat + d / nb);
  }
  const bpm = Math.round(bpmF * 100) / 100, beatS = 60 / bpm, cb = phaseAt(bpm, i0, i1);
  const firstBeatS = (((cb.ph + (WIN / 2) / SR) % beatS) + beatS) % beatS, gridFit = fitOf(bpm, firstBeatS);
  const confidence = top[0].acf / (meanV || 1);
  void tresillo;

  // --- drops: 2 s of energy after t vs 3 s before; best first, 8 s apart; each snapped to the sharpest attack within 0.3 s
  const cs = new Float64Array(n + 1); for (let k = 0; k < n; k++) cs[k + 1] = cs[k] + eAll[k] * eAll[k];
  const mean = (a: number, b: number) => { const p = Math.max(0, Math.round(a / HS)), q = Math.min(n, Math.round(b / HS)); return q > p ? (cs[q] - cs[p]) / (q - p) : 0; };
  const cand: { t: number; before: number; after: number; jump: number }[] = [];
  for (let t = 3; t < durS - 2.5; t += 0.02) { const b = mean(t - 3, t), a = mean(t, t + 2); cand.push({ t, before: db(b), after: db(a), jump: db(a) - db(b) }); }
  const drops: Drop[] = [];
  for (const c of [...cand].sort((a, b) => b.jump - a.jump)) {
    if (c.jump < 1.5) break;
    if (drops.every((d) => Math.abs(d.t - c.t) > 8)) {
      const hitS = hitNear(x, c.t), k = Math.round((hitS - firstBeatS) / beatS);
      drops.push({ ...c, hitS, gridErrS: hitS - (firstBeatS + k * beatS) });
    }
    if (drops.length >= 5) break;
  }
  return { file, durationS: durS, bpm, confidence, alt: top.slice(1).map((t) => ({ bpm: Math.round(t.bpm * 100) / 100, score: t.acf / (meanV || 1) })), firstBeatS, beatS, gridFit, drops };
}

export function formatTrack(t: TrackInfo): string {
  const nm = t.file.split("/").pop();
  const h = `${nm}  ${t.durationS.toFixed(1)}s  BPM ${t.bpm.toFixed(2)} (acf x${t.confidence.toFixed(1)}, grid-fit ${(t.gridFit * 100).toFixed(0)}%; alt ${t.alt.map((a) => `${a.bpm}@x${a.score.toFixed(1)}`).join(", ") || "-"})  firstBeat ${t.firstBeatS.toFixed(3)}s  beat ${t.beatS.toFixed(4)}s`;
  const rows = t.drops.map((d, i) => `   drop#${i + 1}  hit ${d.hitS.toFixed(3)}s (jump@${d.t.toFixed(2)}s)  off-grid ${(d.gridErrS * 1000).toFixed(0)}ms  energy ${d.before.toFixed(1)} -> ${d.after.toFixed(1)} dB (+${d.jump.toFixed(1)})`);
  return [h, ...rows].join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const list = files.length ? files : readdirSync(MUSIC_DIR).filter((f) => f.endsWith(".mp3")).sort().map((f) => join(MUSIC_DIR, f));
  for (const f of list) console.log(formatTrack(analyzeTrack(f)) + "\n");
}
