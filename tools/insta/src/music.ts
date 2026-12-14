// Own music beds + SFX for v2 reels: pure TS synthesis (Float32 -> 16-bit stereo WAV), no samples, no downloads.
//   tsx src/music.ts --style phonk|tension --beats 36 --drop 24 [--bpm 130] [--out out/tmp/m.wav]
//   external licensed track: --music file.mp3 --bpm 140 --drop 12.5   (drop = seconds into that track)
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { arg } from "./util.ts";

export const SR = 44100;
const FFMPEG = process.env.FFMPEG ?? "/opt/homebrew/bin/ffmpeg";
const TAU = Math.PI * 2;

export type MusicStyle = "phonk" | "tension";
export type SfxKind = "move" | "capture" | "check" | "thud" | "boom" | "whooshUp" | "tick" | "tickHi" | "ding" | "hit" | "fail";
export type SfxEv = { t: number; kind: SfxKind; gain?: number };
export type MusicOpts = {
  style: MusicStyle; totalBeats: number; dropBeat: number; bpm?: number; wavPath: string;
  sfx?: SfxEv[]; external?: { file: string; bpm: number; dropS: number; sfxDb?: number; fadeS?: number };
  /** voice-over ducking: bed drops by `db` (SFX by `sfxDb`) inside the intervals (seconds); smooth 30 ms attack / 160 ms release */
  duck?: { intervals: [number, number][]; db: number; sfxDb: number };
};
export type MusicResult = { wavPath: string; bpm: number; beatS: number; dropAtS: number; durationS: number; peakDb: number; left: Float32Array; right: Float32Array };

// ---------------------------------------------------------------- tiny DSP kit
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const noise = rng(1234);
const mkN = (s: number) => Math.max(1, Math.round(s * SR));

function biquad(x: Float32Array, type: "lp" | "hp" | "bp", f: number, q = 0.707): Float32Array {
  const w = (TAU * f) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q);
  let b0: number, b1: number, b2: number;
  if (type === "lp") { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; } else if (type === "hp") { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; } else { b0 = al; b1 = 0; b2 = -al; }
  const a0 = 1 + al, a1 = (-2 * c) / a0, a2 = (1 - al) / a0; b0 /= a0; b1 /= a0; b2 /= a0;
  const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
/** Band-passed noise whose centre sweeps fc0 -> fc1 (exponential); Chamberlin SVF. */
function sweepNoise(len: number, fc0: number, fc1: number, damp = 0.35, seedOff = 0): Float32Array {
  const n = mkN(len), y = new Float32Array(n), r = rng(99 + seedOff); let low = 0, band = 0;
  for (let i = 0; i < n; i++) {
    const fc = Math.min(6000, fc0 * Math.pow(fc1 / fc0, i / n)), f = 2 * Math.sin((Math.PI * fc) / SR);
    const x = r() * 2 - 1; low += f * band; const high = x - low - damp * band; band += f * high; y[i] = band;
  }
  return y;
}
/** Sine/saw-ish sweep with accumulated phase (glides stay correct). */
function sweepTone(len: number, f0: number, f1: number, shape: "sine" | "saw" = "sine"): Float32Array {
  const n = mkN(len), y = new Float32Array(n); let ph = 0;
  for (let i = 0; i < n; i++) { const f = f0 * Math.pow(f1 / f0, i / n); ph += (TAU * f) / SR; y[i] = shape === "sine" ? Math.sin(ph) : 2 * ((ph / TAU) % 1) - 1; }
  return y;
}
const expEnv = (t: number, k: number) => Math.exp(-t * k);

// ---------------------------------------------------------------- one-shot voices (mono Float32)
function kick(): Float32Array {
  const n = mkN(0.5), y = new Float32Array(n); let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, f = 43 + 120 * expEnv(t, 28);
    ph += (TAU * f) / SR;
    y[i] = Math.tanh(1.8 * Math.sin(ph) * expEnv(t, 7.5)) + 0.5 * (noise() * 2 - 1) * expEnv(t, 500);
  }
  return y;
}
function sub808(freq: number, dur: number, slideTo: number | null, drive: number): Float32Array {
  const n = mkN(dur + 0.08), y = new Float32Array(n); let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let f = freq * (1 + 1.4 * expEnv(t, 55));
    if (slideTo && t > dur * 0.55) { const u = Math.min(1, (t - dur * 0.55) / (dur * 0.4)); f = f * Math.pow(slideTo / freq, u * u * (3 - 2 * u)); }
    ph += (TAU * f) / SR;
    const att = Math.min(1, t / 0.004), rel = t > dur ? Math.max(0, 1 - (t - dur) / 0.08) : 1;
    const env = att * rel * (0.55 + 0.45 * expEnv(t, 2.2));
    const s = Math.sin(ph);
    y[i] = (Math.tanh(drive * s) * 0.8 + 0.25 * Math.sin(2 * ph) * (drive > 1.5 ? 1 : 0)) * env;
  }
  return y;
}
function cowbell(freq: number, dur = 0.26): Float32Array {
  const n = mkN(dur), y = new Float32Array(n); let p1 = 0, p2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR; p1 += (TAU * freq) / SR; p2 += (TAU * freq * 1.4815) / SR;
    const sq = (Math.sin(p1) >= 0 ? 1 : -1) * 0.55 + (Math.sin(p2) >= 0 ? 1 : -1) * 0.45;
    y[i] = sq * (0.75 * expEnv(t, 26) + 0.25 * expEnv(t, 9)) * Math.min(1, t / 0.0015);
  }
  return biquad(biquad(y, "bp", Math.min(freq * 2.2, 5200), 1.1), "hp", 380);
}
function hat(open = false, bright = 1): Float32Array {
  const n = mkN(open ? 0.32 : 0.07), y = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = (noise() * 2 - 1) * expEnv(i / SR, open ? 16 : 120);
  return biquad(y, "hp", 6500 * bright, 0.8);
}
function clap(): Float32Array {
  const n = mkN(0.35), y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR; let e = 0;
    for (const o of [0, 0.011, 0.023]) if (t >= o) e += expEnv(t - o, 260) * 0.8;
    e += expEnv(t, 22) * 0.55;
    y[i] = (noise() * 2 - 1) * e;
  }
  return biquad(biquad(y, "bp", 1500, 0.9), "hp", 500);
}
function impact(dur = 1.6): Float32Array { // sub boom + noise crash
  const n = mkN(dur), y = new Float32Array(n); let ph = 0;
  const crash = biquad(Float32Array.from({ length: n }, (_, i) => (noise() * 2 - 1) * expEnv(i / SR, 3.2)), "hp", 2500, 0.7);
  for (let i = 0; i < n; i++) {
    const t = i / SR; ph += (TAU * (30 + 50 * expEnv(t, 5))) / SR;
    y[i] = Math.tanh(1.5 * Math.sin(ph)) * expEnv(t, 2.2) + crash[i] * 0.45;
  }
  return y;
}
function sfxSignal(kind: SfxKind): Float32Array {
  const make = (len: number, fn: (t: number) => number) => Float32Array.from({ length: mkN(len) }, (_, i) => fn(i / SR));
  const r = rng(7);
  switch (kind) {
    case "move": return make(0.2, (t) => 0.7 * expEnv(t, 48) * (0.7 * Math.sin(TAU * 205 * t) + 0.35 * Math.sin(TAU * 520 * t)) + 0.3 * (r() * 2 - 1) * expEnv(t, 420));
    case "capture": return make(0.25, (t) => 0.8 * expEnv(t, 34) * (0.6 * Math.sin(TAU * 260 * t) + 0.45 * Math.sin(TAU * 780 * t) + 0.2 * Math.sin(TAU * 1500 * t)) + 0.5 * (r() * 2 - 1) * expEnv(t, 230) + (t > 0.055 ? 0.3 * (r() * 2 - 1) * expEnv(t - 0.055, 300) : 0));
    case "check": return make(0.55, (t) => 0.8 * expEnv(t, 34) * (0.6 * Math.sin(TAU * 260 * t) + 0.45 * Math.sin(TAU * 780 * t)) + 0.5 * (r() * 2 - 1) * expEnv(t, 230) + (t > 0.07 ? 0.25 * Math.sin(TAU * 1320 * (t - 0.07)) * expEnv(t - 0.07, 9) : 0));
    case "thud": { let ph = 0; return make(0.4, (t) => { ph += (TAU * (46 + 90 * expEnv(t, 30))) / SR; return Math.tanh(1.6 * Math.sin(ph)) * expEnv(t, 11) + 0.55 * expEnv(t, 55) * Math.sin(TAU * 230 * t) + 0.35 * (r() * 2 - 1) * expEnv(t, 300); }); }
    case "boom": return impact(1.8);
    case "whooshUp": { const s = sweepNoise(0.55, 300, 5200, 0.4, 3); return s.map((v, i) => { const u = i / s.length; return v * 0.9 * Math.pow(u, 2.2); }); }
    case "tick": return make(0.07, (t) => 0.9 * expEnv(t, 130) * Math.sin(TAU * 1900 * t) + 0.5 * (r() * 2 - 1) * expEnv(t, 500));
    case "tickHi": return make(0.09, (t) => 1.1 * expEnv(t, 100) * (Math.sin(TAU * 2600 * t) + 0.5 * Math.sin(TAU * 3900 * t)) + 0.6 * (r() * 2 - 1) * expEnv(t, 400));
    case "ding": return make(1.6, (t) => 0.5 * expEnv(t, 2.6) * (Math.sin(TAU * 988 * t) + 0.6 * Math.sin(TAU * 988 * 2.76 * t) * expEnv(t, 3) + 0.4 * Math.sin(TAU * 1480 * t)));
    case "fail": { let ph = 0, lp = 0; // descending "wah-wah" trombone: 4 notes sliding down, saw through a moving low-pass
      return make(0.62, (t) => { const k = Math.min(3, Math.floor(t / 0.13)), base = [311, 293, 277, 262][k], f = k === 3 ? base * (1 - 0.3 * Math.min(1, (t - 0.39) / 0.23)) : base, vib = 1 + 0.02 * Math.sin(TAU * 7 * t);
        ph = (ph + (f * vib) / SR) % 1; const saw = 2 * ph - 1, nt = t - k * 0.13, wah = k === 3 ? 0.5 : 0.25 + 0.5 * Math.min(1, nt / 0.05), a = Math.min(1, nt / 0.01) * (k === 3 ? expEnv(nt, 4.5) : 1);
        lp += wah * (saw - lp); return 1.4 * a * Math.tanh(1.6 * lp) * Math.min(1, (0.62 - t) / 0.05); }); }
    case "hit": return impact(1.0).map((v, i) => v * 1.0 + (i < 3000 ? 0.4 * (r() * 2 - 1) * expEnv(i / SR, 60) : 0));
  }
}

// ---------------------------------------------------------------- mix buses
class Bus {
  l: Float32Array; r: Float32Array;
  constructor(public n: number) { this.l = new Float32Array(n); this.r = new Float32Array(n); }
  add(sig: Float32Array, atS: number, gain = 1, pan = 0) {
    const s0 = Math.round(atS * SR), gl = gain * (pan > 0 ? 1 - pan : 1), gr = gain * (pan < 0 ? 1 + pan : 1);
    for (let i = 0; i < sig.length; i++) { const j = s0 + i; if (j < 0) continue; if (j >= this.n) break; this.l[j] += sig[i] * gl; this.r[j] += sig[i] * gr; }
  }
  /** feedback echo (darkened), wet mixed onto the dry signal */
  echo(delayS: number, fb: number, wet: number) {
    const d = mkN(delayS);
    for (const ch of [this.l, this.r]) {
      const e = new Float32Array(this.n); let lp = 0;
      for (let i = d; i < this.n; i++) e[i] = ch[i - d] + fb * e[i - d];
      for (let i = 0; i < this.n; i++) { lp += 0.5 * (e[i] - lp); ch[i] += wet * lp; }
    }
  }
}
const barBeats = 4;

// ---------------------------------------------------------------- phonk
function phonkBed(totalBeats: number, dropBeat: number, bpm: number, n: number) {
  const beatS = 60 / bpm, stepS = beatS / 4, tStep = (s: number) => s * stepS;
  const duck = new Bus(n), main = new Bus(n), cow = new Bus(n);
  const kicks: number[] = [];
  const K = kick(), CL = clap(), HC = hat(false), HO = hat(true);
  const G1 = 49;
  const note = (semi: number, base = G1) => base * Math.pow(2, semi / 12);
  const kickSteps = [0, 7, 10, 16, 23, 26], clapSteps = [4, 12, 20, 28];
  const b808: [number, number, number, number | null][] = [[0, 6, 0, null], [6, 3, 0, null], [10, 6, -2, null], [16, 6, 0, null], [22, 4, 3, 0], [26, 6, -2, 0]];
  const riff: [number, number][] = [[0, 0], [3, 0], [6, 3], [8, 0], [10, 5], [12, 3], [14, 0], [16, 0], [19, 0], [22, 7], [24, 5], [26, 3], [28, 0], [30, -2]];
  const totalSteps = totalBeats * 4, dropStep = dropBeat * 4, riseStep = (dropBeat - 4) * 4, gapStep = (dropBeat - 1) * 4;
  const rnd = rng(42);
  for (let s = 0; s < totalSteps; s++) {
    const c = s % 32, t = tStep(s), bar = Math.floor(s / 16);
    const phase: "build" | "rise" | "gap" | "drop" = s >= dropStep ? "drop" : s >= gapStep ? "gap" : s >= riseStep ? "rise" : "build";
    if (phase === "gap") continue;
    const D = phase === "drop";
    const lv = D ? 1 : phase === "rise" ? 0.7 : 0.62;
    if (phase !== "rise" && kickSteps.includes(c)) { kicks.push(t); main.add(K, t, D ? 1.0 : 0.55); }
    if (phase !== "rise" && clapSteps.includes(c)) main.add(CL, t, D ? 0.8 : 0.4, 0.1);
    if (s % 2 === 0 && phase !== "rise") main.add(HC, t, 0.2 * lv * (0.7 + 0.3 * rnd()), s % 4 === 0 ? -0.2 : 0.25);
    if ((c === 7 || c === 15 || c === 23 || c === 31) && phase !== "rise" && rnd() > 0.35) main.add(HC, t, 0.12 * lv, 0.3);
    if ((c === 6 || c === 22) && D) main.add(HO, t, 0.16, -0.3);
    // trap rolls on the last beat of every 4th bar (and every bar in the drop's last bar pair)
    if (phase !== "rise" && bar % 4 === 3 && c % 16 >= 12) for (let k = 0; k < 2; k++) main.add(HC, t + (k * stepS) / 2, 0.14 * lv * (1 + ((c % 16) - 12) * 0.12), 0.1);
    // cowbell riff (2-bar cycle)
    if (phase !== "rise" || s < gapStep - 6) for (const [st, semi] of riff) if (st === c) cow.add(cowbell(392 * Math.pow(2, semi / 12) * 1.0), t, D ? 0.75 : 0.5, 0.15);
    // 808
    for (const [st, len, semi, slide] of b808) if (st === c && phase !== "rise") {
      const f = note(semi), sl = slide === null ? null : note(slide);
      duck.add(sub808(f, len * stepS, sl, D ? 3.2 : 1.1), t, D ? 0.95 : 0.34, 0);
    }
  }
  // riser section: accelerating hat/clap roll, noise + tone sweeps, ending one beat before the drop
  const rs = (dropBeat - 4) * beatS, re = (dropBeat - 1) * beatS;
  { let t = rs, iv = beatS / 2, k = 0; while (t < re) { main.add(HC, t, 0.16 + 0.35 * ((t - rs) / (re - rs)), k % 2 ? 0.3 : -0.3); iv = Math.max(stepS / 4, iv * 0.93); t += iv; k++; }
    let ct = rs; let cv = beatS; while (ct < re) { main.add(CL, ct, 0.18 + 0.4 * ((ct - rs) / (re - rs))); cv = Math.max(stepS / 2, cv * 0.78); ct += cv; } }
  main.add(sweepNoise(re - rs, 250, 5600, 0.3).map((v, i, a) => v * 0.55 * Math.pow(i / a.length, 1.6)), rs, 1, 0);
  main.add(sweepTone(re - rs, 200, 2400, "saw").map((v, i, a) => v * 0.2 * Math.pow(i / a.length, 1.8)), rs, 1, 0);
  // drop impact + crash
  const dt = dropBeat * beatS;
  main.add(impact(1.8), dt - 0.004, 0.95);
  main.add(HO, dt, 0.35);
  // sidechain: duck bass + cowbell on every kick, mix together
  const g = new Float32Array(n).fill(1);
  for (const kt of kicks) { const s0 = Math.round(kt * SR); for (let i = 0; i < 0.4 * SR && s0 + i < n; i++) { const v = 1 - 0.78 * Math.exp(-i / (0.1 * SR)); if (v < g[s0 + i]) g[s0 + i] = v; } }
  cow.echo(beatS * 0.75, 0.4, 0.5);
  const L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { L[i] = main.l[i] + (duck.l[i] + cow.l[i] * 0.9) * g[i]; R[i] = main.r[i] + (duck.r[i] + cow.r[i] * 0.9) * g[i]; }
  return { L, R };
}

// ---------------------------------------------------------------- tension
function tensionBed(totalBeats: number, dropBeat: number, bpm: number, n: number) {
  const beatS = 60 / bpm, dt = dropBeat * beatS, gapS = dt - beatS * 0.5;
  const main = new Bus(n), pad = new Bus(n);
  const TK = sfxSignal("tick"), TO = sfxSignal("move");
  // drone: detuned saws (A1 + E2) through a slow-opening one-pole lowpass, swelling towards the reveal
  { const dur = gapS, m = mkN(dur), x = new Float32Array(m); const ph = [0, 0, 0, 0]; let lp1 = 0, lp2 = 0;
    const fr = [55, 55.35, 82.4, 110.2];
    for (let i = 0; i < m; i++) {
      const u = i / m; let v = 0;
      for (let k = 0; k < 4; k++) { ph[k] += (TAU * fr[k] * (1 + 0.004 * Math.sin(i / SR * 0.7 + k))) / SR; v += 2 * ((ph[k] / TAU) % 1) - 1; }
      const a = 1 - Math.exp((-TAU * (120 + 900 * u * u)) / SR); lp1 += a * (v * 0.25 - lp1); lp2 += a * (lp1 - lp2);
      x[i] = lp2 * (0.55 + 0.9 * u);
    }
    pad.add(x, 0, 0.5); }
  // ticking pulse; doubles in the last 4 beats, quadruples in the last 2
  for (let b = 0; b < dropBeat - 0.5; b += 0.5) {
    const lastBeats = dropBeat - b; const fast = lastBeats <= 2 ? 0.125 : lastBeats <= 4 ? 0.25 : 0.5;
    if (b % 0.5 !== 0) continue;
    const onBeat = Math.abs(b - Math.round(b)) < 1e-6;
    main.add(onBeat ? TK : TO, b * beatS, onBeat ? 0.4 : 0.18, onBeat ? 0.2 : -0.2);
    if (fast < 0.5) for (let k = 1; b + k * fast < Math.min(b + 0.5, dropBeat - 0.5); k++) main.add(TK, (b + k * fast) * beatS, 0.22 + 0.2 * (1 - lastBeats / 4), k % 2 ? -0.3 : 0.3);
  }
  // low heartbeat in the last 3 beats of the build
  for (let b = dropBeat - 4; b < dropBeat - 0.5; b += 1) { const t = b * beatS; main.add(kick(), t, 0.6); main.add(kick(), t + 0.17, 0.35); }
  // riser: tone + noise sweeping up over the whole countdown
  const rs = Math.max(0, (dropBeat - 10) * beatS), rl = gapS - rs;
  pad.add(sweepTone(rl, 110, 1760).map((v, i, a) => v * 0.1 * Math.pow(i / a.length, 2)), rs, 1);
  main.add(sweepNoise(rl, 300, 5800, 0.35, 5).map((v, i, a) => v * 0.22 * Math.pow(i / a.length, 2.2)), rs, 1);
  // reveal: impact + resolve (A minor drone gives way to A major bells + warm pad), short and decaying
  main.add(impact(1.8), dt - 0.004, 1.0);
  main.add(kick(), dt, 1.0);
  const bell = (f: number) => Float32Array.from({ length: mkN(1.4) }, (_, i) => { const t = i / SR; return 0.5 * expEnv(t, 3) * (Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * f * 2.76 * t) * expEnv(t, 5) + 0.2 * Math.sin(TAU * f * 5.4 * t) * expEnv(t, 9)); });
  [220, 277.2, 329.6, 440, 554.4, 659.3].forEach((f, i) => pad.add(bell(f), dt + 0.08 + i * (beatS / 2), 1.1 - i * 0.06, (i % 2 ? 0.3 : -0.3)));
  { const dur = (totalBeats - dropBeat) * beatS, m = mkN(dur), x = new Float32Array(m); const fr = [110, 138.6, 164.8, 220]; const ph = [0, 0, 0, 0]; let lp = 0;
    for (let i = 0; i < m; i++) { let v = 0; for (let k = 0; k < 4; k++) { ph[k] += (TAU * fr[k]) / SR; v += 2 * ((ph[k] / TAU) % 1) - 1; } lp += 0.06 * (v * 0.2 - lp); const t = i / SR; x[i] = lp * Math.min(1, t / 0.15) * (0.9 + 0.1 * Math.sin(t * 3)) * expEnv(t, 0.5); }
    pad.add(x, dt, 2.2);
    const sub = Float32Array.from({ length: m }, (_, i) => { const t = i / SR; return Math.sin(TAU * 55 * t) * Math.min(1, t / 0.05) * expEnv(t, 0.45); }); pad.add(sub, dt, 0.9); }
  const L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { L[i] = main.l[i] + pad.l[i]; R[i] = main.r[i] + pad.r[i]; }
  return { L, R };
}

// ---------------------------------------------------------------- external track
function loadExternal(file: string, n: number, shiftS: number): { L: Float32Array; R: Float32Array; avail: number } {
  const raw = execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-i", file, "-f", "f32le", "-ac", "2", "-ar", String(SR), "-"], { maxBuffer: 1 << 30 });
  const f = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
  const L = new Float32Array(n), R = new Float32Array(n), off = Math.round(shiftS * SR);
  for (let i = 0; i < n; i++) { const j = (i - off) * 2; if (j < 0 || j + 1 >= f.length) continue; L[i] = f[j]; R[i] = f[j + 1]; }
  return { L, R, avail: Math.floor(f.length / 2) + off };
}

// ---------------------------------------------------------------- master + wav
export function writeWav(path: string, l: Float32Array, r: Float32Array) {
  const n = l.length, buf = Buffer.alloc(44 + n * 4);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write("WAVEfmt ", 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, l[i])) * 32767), 44 + i * 4); buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, r[i])) * 32767), 46 + i * 4); }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, buf);
}

/** two-pass loudnorm (-14 LUFS) + peak limiter, 16-bit WAV out; limiter ceiling leaves room for AAC overshoot so true peak lands below -1 dBTP */
export function masterLoud(inWav: string, outWav: string, limit = 0.76): { measured: Record<string, string> } {
  const base = ["-hide_banner", "-nostats", "-y", "-i", inWav, "-af"];
  const r1 = spawnSync(FFMPEG, [...base, "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], { encoding: "utf8" });
  const err = r1.stderr ?? "", m = JSON.parse(err.slice(err.lastIndexOf("{"), err.lastIndexOf("}") + 1)) as Record<string, string>;
  const ln = `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,alimiter=limit=${limit}:attack=2:release=50:level=false`;
  execFileSync(FFMPEG, [...base, ln, "-ar", String(SR), "-c:a", "pcm_s16le", outWav], { stdio: ["ignore", "ignore", "pipe"] });
  return { measured: m };
}

/** licensed track + generated SFX: track untouched (no soft clip), SFX peak sits `sfxDb` under the track peak, linear fade-out, then loudnorm/limiter */
function externalMix(o: MusicOpts, bpm: number, beatS: number, durationS: number, n: number, dropAtS: number): MusicResult {
  const ext = o.external!, shift = dropAtS - ext.dropS;
  if (shift > 1e-6) throw new Error(`track drop at ${ext.dropS.toFixed(2)}s is earlier than the reel drop (${dropAtS.toFixed(2)}s): would pad ${shift.toFixed(2)}s of silence; use a later drop`);
  const { L, R, avail } = loadExternal(ext.file, n, shift);
  if (avail < n - Math.round(0.05 * SR)) throw new Error(`track too short: need ${durationS.toFixed(2)}s from offset ${(-shift).toFixed(2)}s, track ends ${((n - avail) / SR).toFixed(2)}s early`);
  let pkM = 0; for (let i = 0; i < n; i++) pkM = Math.max(pkM, Math.abs(L[i]), Math.abs(R[i]));
  const g0 = pkM > 0 ? 0.7 / pkM : 1; for (let i = 0; i < n; i++) { L[i] *= g0; R[i] *= g0; }
  const sfx = new Bus(n); for (const e of o.sfx ?? []) sfx.add(sfxSignal(e.kind), e.t, e.gain ?? 1, 0);
  let pkS = 0; for (let i = 0; i < n; i++) pkS = Math.max(pkS, Math.abs(sfx.l[i]), Math.abs(sfx.r[i]));
  const gs = pkS > 0 ? (0.7 * Math.pow(10, (ext.sfxDb ?? -7) / 20)) / pkS : 0, fade = mkN(ext.fadeS ?? 0.8);
  for (let i = 0; i < n; i++) { const f = i > n - fade ? Math.pow((n - i) / fade, 1.5) : 1; L[i] = (L[i] + sfx.l[i] * gs) * f; R[i] = (R[i] + sfx.r[i] * gs) * f; }
  let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
  if (pk > 0.95) { const k = 0.95 / pk; for (let i = 0; i < n; i++) { L[i] *= k; R[i] *= k; } pk = 0.95; }
  const rawPath = o.wavPath.replace(/\.wav$/, "-raw.wav"); writeWav(rawPath, L, R); masterLoud(rawPath, o.wavPath);
  return { wavPath: o.wavPath, bpm, beatS, dropAtS, durationS, peakDb: 20 * Math.log10(pk), left: L, right: R };
}

/** integrated loudness (LUFS, ebur128) of a wav, optionally after an ffmpeg filter chain */
export function lufsOf(wav: string, pre = ""): number {
  const r = spawnSync(FFMPEG, ["-hide_banner", "-nostats", "-i", wav, "-af", `${pre}ebur128=peak=true`, "-f", "null", "-"], { encoding: "utf8" });
  const m = [...(r.stderr ?? "").matchAll(/I:\s+(-?[\d.]+) LUFS/g)]; if (!m.length) throw new Error("ebur128 gave no loudness for " + wav);
  return Number(m[m.length - 1][1]);
}

/** VOICED-reel bed: a licensed track as a low constant bed (no drop/beat logic). Track starts at `offsetS`, short fade in/out, scaled so its
 *  integrated loudness is `voiceLufs - gapDb`; SFX are mixed separately at `sfxPeak` (linear) and are NOT part of the bed. Writes an un-mastered wav. */
export function bedMix(o: { file: string; offsetS: number; durationS: number; voiceLufs: number; gapDb: number; fadeInS: number; fadeOutS: number; sfx: SfxEv[]; sfxPeak: number; wavPath: string }): { bedWav: string; bedLufs: number; wavPath: string } {
  const n = mkN(o.durationS), { L, R, avail } = loadExternal(o.file, n, -o.offsetS);
  if (avail < n) throw new Error(`track too short: need ${o.durationS.toFixed(2)}s from ${o.offsetS}s, have ${(avail / SR - o.offsetS).toFixed(2)}s`);
  const fi = mkN(o.fadeInS), fo = mkN(o.fadeOutS);
  for (let i = 0; i < n; i++) { const f = 0.5 * Math.min(1, i / fi, (n - i) / fo); L[i] *= f; R[i] *= f; } // 0.5: headroom so the unity measurement pass cannot clip
  const bedWav = o.wavPath.replace(/\.wav$/, "-bed.wav"); writeWav(bedWav, L, R);
  const g = Math.pow(10, (o.voiceLufs - o.gapDb - lufsOf(bedWav)) / 20);
  for (let i = 0; i < n; i++) { L[i] *= g; R[i] *= g; } writeWav(bedWav, L, R);
  const bedLufs = lufsOf(bedWav);
  const sfx = new Bus(n); for (const e of o.sfx) sfx.add(sfxSignal(e.kind), e.t, e.gain ?? 1, 0);
  let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(sfx.l[i]), Math.abs(sfx.r[i]));
  const gs = pk > 0 ? o.sfxPeak / pk : 0;
  for (let i = 0; i < n; i++) { L[i] += sfx.l[i] * gs; R[i] += sfx.r[i] * gs; }
  writeWav(o.wavPath, L, R);
  return { bedWav, bedLufs, wavPath: o.wavPath };
}

export function generateMusic(o: MusicOpts): MusicResult {
  const bpm = o.external?.bpm ?? o.bpm ?? (o.style === "phonk" ? 130 : 120), beatS = 60 / bpm;
  const durationS = o.totalBeats * beatS, n = mkN(durationS), dropAtS = o.dropBeat * beatS;
  if (o.external) return externalMix(o, bpm, beatS, durationS, n, dropAtS);
  let bed: { L: Float32Array; R: Float32Array };
  bed = o.style === "phonk" ? phonkBed(o.totalBeats, o.dropBeat, bpm, n) : tensionBed(o.totalBeats, o.dropBeat, bpm, n);
  const { L, R } = bed;
  // gentle bus compression-ish: soft clip the music, then add SFX (kept cleaner), then soft clip + normalise once
  const drive = o.style === "phonk" ? 1.5 : 1.2;
  for (let i = 0; i < n; i++) { L[i] = Math.tanh(drive * L[i]) / Math.tanh(drive); R[i] = Math.tanh(drive * R[i]) / Math.tanh(drive); }
  let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
  const mg = pk > 0 ? 0.8 / pk : 1; for (let i = 0; i < n; i++) { L[i] *= mg; R[i] *= mg; }
  let sfxEnv: Float32Array | null = null;
  if (o.duck) {
    const m = new Float32Array(n); for (const [a, b] of o.duck.intervals) m.fill(1, Math.max(0, Math.round(a * SR)), Math.min(n, Math.round(b * SR)));
    const aa = Math.exp(-1 / (0.03 * SR)), ar = Math.exp(-1 / (0.16 * SR)), gb = Math.pow(10, o.duck.db / 20), gs = Math.pow(10, o.duck.sfxDb / 20); let y = 0; sfxEnv = new Float32Array(n);
    for (let i = 0; i < n; i++) { const c = m[i] > y ? aa : ar; y = c * y + (1 - c) * m[i]; const e = 1 - (1 - gb) * y; L[i] *= e; R[i] *= e; sfxEnv[i] = 1 - (1 - gs) * y; }
  }
  const sfx = new Bus(n);
  for (const e of o.sfx ?? []) sfx.add(sfxSignal(e.kind), e.t, (e.gain ?? 1) * 0.75, 0);
  for (let i = 0; i < n; i++) { { const e = sfxEnv ? sfxEnv[i] : 1; L[i] += sfx.l[i] * e; R[i] += sfx.r[i] * e; } }
  // fade the last 0.35 s, final soft clip, normalise to -2 dBFS peak (AAC overshoots ~1 dB on decode)
  const fade = mkN(0.35);
  for (let i = 0; i < n; i++) { const f = i > n - fade ? (n - i) / fade : 1; L[i] = Math.tanh(1.1 * L[i]) * f; R[i] = Math.tanh(1.1 * R[i]) * f; }
  pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
  const target = Math.pow(10, -2 / 20), k = pk > 0 ? target / pk : 1;
  for (let i = 0; i < n; i++) { L[i] *= k; R[i] *= k; }
  writeWav(o.wavPath, L, R);
  return { wavPath: o.wavPath, bpm, beatS, dropAtS, durationS, peakDb: 20 * Math.log10(pk * k), left: L, right: R };
}

export function rmsDb(l: Float32Array, r: Float32Array, a: number, b: number): number {
  const i0 = Math.max(0, Math.round(a * SR)), i1 = Math.min(l.length, Math.round(b * SR)); let s = 0;
  for (let i = i0; i < i1; i++) s += (l[i] * l[i] + r[i] * r[i]) / 2;
  return 10 * Math.log10(s / Math.max(1, i1 - i0) + 1e-12);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const style = (arg("style", "phonk") as MusicStyle), beats = Number(arg("beats", "36")), drop = Number(arg("drop", style === "phonk" ? "24" : "14"));
  const ext = arg("music") ? { file: arg("music")!, bpm: Number(arg("bpm", "130")), dropS: Number(arg("drop", "0")) } : undefined;
  const m = generateMusic({ style, totalBeats: beats, dropBeat: ext ? Math.round(Number(arg("dropBeat", String(drop)))) : drop, bpm: Number(arg("bpm", "0")) || undefined, external: ext, wavPath: arg("out", "out/tmp/music.wav")! });
  console.log({ wavPath: m.wavPath, bpm: m.bpm, beatS: m.beatS, dropAtS: m.dropAtS, durationS: m.durationS, peakDb: m.peakDb.toFixed(2),
    buildRmsDb: rmsDb(m.left, m.right, m.dropAtS - 4 * m.beatS, m.dropAtS - 1 * m.beatS).toFixed(1), dropRmsDb: rmsDb(m.left, m.right, m.dropAtS, m.dropAtS + 4 * m.beatS).toFixed(1) });
}
