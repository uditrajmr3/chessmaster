// Voice-over helpers for v2 reels: Azure Speech REST (Neerja, +25% rate, nothing else), hash cache, silence-anchored word timing,
// caption chunking, voice-track assembly and a two-pass loudnorm master.  Credentials are read from disk and never printed.
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SR, writeWav } from "./music.ts";

const FFMPEG = process.env.FFMPEG ?? "/opt/homebrew/bin/ffmpeg";
const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = resolve(HERE, "../out/tts-cache");
const ENV_FILE = "/Users/uditrajmr3/secure/api-key/azure-tts.env";
export const VOICE = "en-IN-NeerjaNeural", RATE = "+25%"; // fixed by the owner: no pitch, breaks or styles

function creds() {
  const env: Record<string, string> = {};
  for (const l of readFileSync(ENV_FILE, "utf8").split("\n")) { const m = l.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
  if (!env.AZURE_SPEECH_KEY) throw new Error("AZURE_SPEECH_KEY missing in azure-tts.env");
  return { key: env.AZURE_SPEECH_KEY, region: env.AZURE_SPEECH_REGION || "centralindia" };
}
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** synthesise one line (cached by hash of the SSML) -> path of a 24 kHz mono WAV */
export async function synth(text: string, o: { voice?: string; rate?: string; lang?: string } = {}): Promise<string> {
  const voice = o.voice ?? VOICE, rate = o.rate ?? RATE, lang = o.lang ?? "en-IN"; // voice, rate and lang are all inside the SSML, so the hash cache key covers them
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}"><voice name="${voice}"><prosody rate="${rate}">${esc(text)}</prosody></voice></speak>`;
  const file = join(CACHE, `${createHash("sha1").update(ssml).digest("hex").slice(0, 16)}.wav`);
  if (existsSync(file)) return file;
  const { key, region } = creds();
  const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: "POST",
    headers: { "Ocp-Apim-Subscription-Key": key, "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "riff-24khz-16bit-mono-pcm", "User-Agent": "chessint-insta" },
    body: ssml,
  });
  if (!res.ok) throw new Error(`Azure TTS ${res.status}: ${(await res.text()).slice(0, 200)}`);
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

/** decode any audio file to mono Float32 at SR (44.1 kHz) */
export function loadPcm(path: string): Float32Array {
  const b = execFileSync(FFMPEG, ["-v", "error", "-i", path, "-f", "f32le", "-ac", "1", "-ar", String(SR), "-"], { maxBuffer: 1 << 28 });
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
}

// ---------------------------------------------------------------- word timing (no word-boundary API: silence anchors + character weights)
export type Word = { w: string; t0: number; t1: number; c0: number; c1: number };
export type Analysis = { speechStart: number; speechEnd: number; words: Word[]; mode: "gaps" | "prop"; gaps: number; breaks: number };
const wordWeight = (tok: string) => { const c = tok.replace(/[^\p{L}\p{M}\p{N}]/gu, ""); return /^\d+$/.test(c) ? c.length * 3.2 : /\d/.test(c) ? c.length + 4 : c.length + 1; };

export function analyse(pcm: Float32Array, text: string): Analysis {
  const hop = Math.round(0.01 * SR), nf = Math.floor(pcm.length / hop), rms = new Float32Array(nf);
  for (let f = 0; f < nf; f++) { let s = 0; for (let i = f * hop; i < (f + 1) * hop; i++) s += pcm[i] * pcm[i]; rms[f] = Math.sqrt(s / hop); }
  const thr = Math.max(...rms) * 0.012;
  let a = 0, b = nf - 1; while (a < nf && rms[a] < thr) a++; while (b > a && rms[b] < thr) b--;
  const speechStart = a * 0.01, speechEnd = (b + 1) * 0.01;
  const gaps: { s: number; e: number }[] = [];
  for (let f = a; f <= b;) { if (rms[f] >= thr) { f++; continue; } let g = f; while (g <= b && rms[g] < thr) g++; if (g - f >= 5) gaps.push({ s: f * 0.01, e: g * 0.01 }); f = g; }
  const toks = [...text.matchAll(/\S+/g)].map((m) => ({ w: m[0], c0: m.index!, c1: m.index! + m[0].length }));
  const brk: number[] = []; toks.forEach((t, i) => { if (i < toks.length - 1 && /[.,;?!।]$/.test(t.w)) brk.push(i); });
  const useGaps = gaps.length >= brk.length && brk.length > 0;
  const chosen = useGaps ? [...gaps].sort((x, y) => (y.e - y.s) - (x.e - x.s)).slice(0, brk.length).sort((x, y) => x.s - y.s) : [];
  const edges = [0, ...brk.map((i) => i + 1), toks.length]; // token ranges per span
  const spans = useGaps ? edges.slice(0, -1).map((_, k) => ({ i0: edges[k], i1: edges[k + 1], t0: k === 0 ? speechStart : chosen[k - 1].e, t1: k === edges.length - 2 ? speechEnd : chosen[k].s })) : [{ i0: 0, i1: toks.length, t0: speechStart, t1: speechEnd }];
  const words: Word[] = [];
  for (const sp of spans) {
    const ws = toks.slice(sp.i0, sp.i1).map((t) => wordWeight(t.w)), tot = ws.reduce((x, y) => x + y, 0); let acc = 0;
    toks.slice(sp.i0, sp.i1).forEach((t, k) => { words.push({ ...t, t0: sp.t0 + ((sp.t1 - sp.t0) * acc) / tot, t1: sp.t0 + ((sp.t1 - sp.t0) * (acc + ws[k] - 0.4)) / tot }); acc += ws[k]; });
  }
  return { speechStart, speechEnd, words, mode: useGaps ? "gaps" : "prop", gaps: gaps.length, breaks: brk.length };
}

/** the (last) word overlapping `needle` inside the line's text */
export function wordAt(an: Analysis, text: string, needle: string): Word {
  const i = text.indexOf(needle); if (i < 0) throw new Error(`"${needle}" not in "${text}"`);
  const hit = an.words.filter((w) => w.c0 < i + needle.length && w.c1 > i); if (!hit.length) throw new Error(`no word for "${needle}"`);
  return hit[hit.length - 1];
}

export type Chunk = { text: string; t0: number; t1: number; hot: boolean };
export function chunkWords(words: Word[], hot: string[] = [], maxChars = 14, maxWords = 4): Chunk[] {
  const clean = (s: string) => s.replace(/[.,;।]/g, "").toUpperCase(), out: Chunk[] = []; let cur: Word[] = [];
  const flush = () => { if (!cur.length) return; out.push({ text: cur.map((w) => clean(w.w)).join(" "), t0: cur[0].t0, t1: cur[cur.length - 1].t1, hot: cur.some((w) => hot.includes(w.w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, ""))) }); cur = []; };
  for (const w of words) {
    if (cur.length && (cur.map((x) => clean(x.w)).join(" ").length + 1 + clean(w.w).length > maxChars || cur.length >= maxWords)) flush();
    cur.push(w); if (/[.,;?!।]$/.test(w.w)) flush();
  }
  flush(); return out;
}

/** gain bringing a clip's speech to about -20 dBFS RMS without clipping */
export function normGain(pcm: Float32Array, s0: number, s1: number): number {
  const a = Math.round(s0 * SR), b = Math.min(pcm.length, Math.round(s1 * SR)); let s = 0, pk = 0;
  for (let i = a; i < b; i++) { s += pcm[i] * pcm[i]; pk = Math.max(pk, Math.abs(pcm[i])); }
  const g = Math.pow(10, (-18 - 10 * Math.log10(s / Math.max(1, b - a) + 1e-12)) / 20);
  return Math.min(g, 0.9 / Math.max(pk, 1e-6));
}

export function buildTrack(parts: { pcm: Float32Array; at: number; gain: number }[], totalS: number): Float32Array {
  const out = new Float32Array(Math.round(totalS * SR));
  for (const p of parts) { const s0 = Math.round(p.at * SR); for (let i = 0; i < p.pcm.length; i++) { const j = s0 + i; if (j >= 0 && j < out.length) out[j] += p.pcm[i] * p.gain; } }
  return out;
}

export const VOICE_CHAIN = "highpass=f=90,acompressor=threshold=0.08:ratio=3:attack=5:release=90:makeup=1.6";
/** voice (compressed, high-passed) on top of the ducked music bed, then two-pass loudnorm to about -14 LUFS / -2 dBTP */
export function masterMix(musicWav: string, voice: Float32Array, outWav: string): { measured: Record<string, string> } {
  const vWav = outWav.replace(/\.wav$/, "-voice.wav"); writeWav(vWav, voice, voice);
  const pre = `[1:a]${VOICE_CHAIN}[v];[0:a][v]amix=inputs=2:normalize=0:duration=first:dropout_transition=0[m];[m]`;
  const base = ["-hide_banner", "-nostats", "-y", "-i", musicWav, "-i", vWav, "-filter_complex"];
  const r1 = spawnSync(FFMPEG, [...base, `${pre}loudnorm=I=-14:TP=-2:LRA=9:print_format=json[o]`, "-map", "[o]", "-f", "null", "-"], { encoding: "utf8" });
  const err = r1.stderr ?? "";
  const j = err.slice(err.lastIndexOf("{"), err.lastIndexOf("}") + 1), m = JSON.parse(j) as Record<string, string>;
  const ln = `loudnorm=I=-14:TP=-2:LRA=9:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,alimiter=limit=0.63:attack=2:release=50:level=false`;
  execFileSync(FFMPEG, [...base, `${pre}${ln}[o]`, "-map", "[o]", "-ar", String(SR), "-c:a", "pcm_s16le", outWav], { stdio: ["ignore", "ignore", "pipe"] });
  return { measured: m };
}
