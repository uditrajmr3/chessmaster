// SLIDESHOW reel: still images (e.g. app screenshots) timed to narration, gentle 1.00 -> 1.04 zoom, low constant music bed.
//   tsx src/slides.ts specs/<spec>.json
// Spec: { slug, outDir, track, trackOffsetS?, bedGapDb?, voice?, rate?, lines[{ text, say?, image, overlay? }], coverImage?, caption, alt, audience?, emotion? }
//   image = path relative to the spec file (1080x1920 PNG). overlay = optional on-screen text (drawn bottom-centre) for that line.
// Audio reuses the voiced.ts chain: synth() (Neerja +25% default) -> normGain/buildTrack -> bedMix (>= 18 dB under voice) -> masterMix (about -14 LUFS).
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { synth, loadPcm, analyse, normGain, buildTrack, masterMix, VOICE_CHAIN } from "./voice.ts";
import { writeWav, bedMix, lufsOf } from "./music.ts";

const HERE = dirname(fileURLToPath(import.meta.url)), OUT_ROOT = resolve(HERE, "../out");
const FFMPEG = "ffmpeg", FPS = 30, W = 1080, H = 1920, ZOOM = 0.04, FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf";
export type SlideLine = { text: string; say?: string; image: string; overlay?: string };
export type SlideSpec = { slug: string; outDir: string; track: string; trackOffsetS?: number; bedGapDb?: number; voice?: string; rate?: string; lines: SlideLine[]; coverImage?: string; caption: string; alt?: string; audience?: string; emotion?: string };

const TRACK_META: Record<string, { title: string; artist: string; url: string }> = {
  "t1-tension-countdown-leberch.mp3": { title: "Tension Countdown", artist: "Leberch", url: "https://pixabay.com/music/suspense-tension-countdown-510208/" },
  "p2-drift-phonk-subclair.mp3": { title: "Drift Phonk (Instrumental)", artist: "Sub_Clair", url: "https://pixabay.com/music/phonk-drift-phonk-instrumental-633169/" },
};

export async function renderSlides(specPath: string) {
  const specAbs = resolve(specPath), spec: SlideSpec = JSON.parse(readFileSync(specAbs, "utf8"));
  const dir = join(OUT_ROOT, spec.outDir), tmp = join(OUT_ROOT, "tmp", spec.slug);
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); mkdirSync(tmp, { recursive: true });
  const vOpt = { voice: spec.voice, rate: spec.rate };

  // ---- narration -> segment timing (same lead/tail logic as voiced.ts)
  const segs: { start: number; end: number; vs: number; clip: { pcm: Float32Array; at: number; gain: number } }[] = [];
  let cur = 0;
  for (let i = 0; i < spec.lines.length; i++) {
    const l = spec.lines[i], wav = await synth((l.say ?? l.text).replace(/_/g, " "), vOpt), pcm = loadPcm(wav), an = analyse(pcm, l.say ?? l.text);
    const lead = i === 0 ? 0.3 : 0.12, vs = cur + lead, ve = vs + (an.speechEnd - an.speechStart), end = Math.max(ve + 0.3, cur + 1.5);
    segs.push({ start: cur, end, vs, clip: { pcm, at: vs - an.speechStart, gain: normGain(pcm, an.speechStart, an.speechEnd) } });
    console.log(`${String(i + 1).padStart(2)}  ${cur.toFixed(2).padStart(6)} ${end.toFixed(2).padStart(6)}  voice ${vs.toFixed(2)}-${ve.toFixed(2)}  "${l.text}"`);
    cur = end;
  }
  const durationS = Math.round((segs[segs.length - 1].end + 0.6) * FPS) / FPS; // tail so the last word and the fade-out are not clipped
  segs[segs.length - 1].end = durationS;

  // ---- audio: voice stem + low constant bed (gap >= 18 dB, default 20), two-pass loudnorm to about -14 LUFS
  const voice = buildTrack(segs.map((s) => s.clip), durationS), vProbe = join(tmp, "voice-probe.wav"); writeWav(vProbe, voice, voice);
  const voiceLufs = lufsOf(vProbe, VOICE_CHAIN + ",");
  const gapDb = spec.bedGapDb ?? 20, wavPath = join(tmp, "audio.wav");
  const b = bedMix({ file: join(OUT_ROOT, "music", spec.track), offsetS: spec.trackOffsetS ?? 0, durationS, voiceLufs, gapDb, fadeInS: 0.8, fadeOutS: 1.2, sfx: [], sfxPeak: 0.12, wavPath });
  const mix = join(tmp, "mix.wav"); masterMix(wavPath, voice, mix);

  // ---- video: one zoompan clip per line (input upscaled 2x so the zoom is sub-pixel smooth), concatenated
  const inputs: string[] = [], filt: string[] = [];
  spec.lines.forEach((l, i) => {
    const n = Math.round((segs[i].end - segs[i].start) * FPS), src = resolve(dirname(specAbs), l.image);
    copyFileSync(src, join(dir, `slide-${String(i + 1).padStart(2, "0")}.png`));
    inputs.push("-loop", "1", "-framerate", String(FPS), "-t", ((n + 2) / FPS).toFixed(3), "-i", src);
    let f = `[${i}:v]scale=${W * 2}:${H * 2}:flags=lanczos,zoompan=z='1+${ZOOM}*on/${n}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${FPS},trim=end_frame=${n}`;
    if (l.overlay) { const tf = join(tmp, `ov-${i}.txt`); writeFileSync(tf, l.overlay); f += `,drawtext=fontfile='${FONT}':textfile='${tf}':fontsize=64:fontcolor=white:box=1:boxcolor=0x000000B0:boxborderw=26:x=(w-text_w)/2:y=1500`; }
    filt.push(`${f},setsar=1,format=yuv420p[v${i}]`);
  });
  filt.push(`${spec.lines.map((_, i) => `[v${i}]`).join("")}concat=n=${spec.lines.length}:v=1:a=0[vout]`);
  const mp4 = join(dir, "reel.mp4");
  execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...inputs, "-i", mix, "-filter_complex", filt.join(";"), "-map", "[vout]", "-map", `${spec.lines.length}:a`,
    "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-r", String(FPS),
    "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-t", durationS.toFixed(4), "-movflags", "+faststart", mp4], { stdio: ["ignore", "inherit", "inherit"] });

  // ---- sidecar files (the set publish.ts / the other out dirs use)
  copyFileSync(resolve(dirname(specAbs), spec.coverImage ?? spec.lines[0].image), join(dir, "cover.png"));
  writeFileSync(join(dir, "caption.txt"), spec.caption + "\n");
  if (spec.alt) writeFileSync(join(dir, "alt.txt"), spec.alt + "\n");
  writeFileSync(join(dir, "spec.json"), JSON.stringify({ ...spec, durationS, voiceLufs, bedLufs: b.bedLufs, timing: segs.map((s) => ({ start: s.start, end: s.end, voiceStart: s.vs })) }, null, 2));
  const meta = TRACK_META[spec.track] ?? { title: spec.track, artist: "unknown", url: "" };
  writeFileSync(join(dir, "music.txt"), [`Track: ${meta.title}`, `Artist: ${meta.artist}`, `Source: ${meta.url} (Pixabay Content License, free for commercial use, no attribution required)`, `File: ${spec.track}`,
    `Role: low constant bed under the narration, no drop or beat sync. Bed ${b.bedLufs.toFixed(1)} LUFS vs voice ${voiceLufs.toFixed(1)} LUFS (gap ${(voiceLufs - b.bedLufs).toFixed(1)} dB), fades 0.8 s in / 1.2 s out`,
    `Mix: about -14 LUFS integrated after loudnorm`].join("\n") + "\n");
  console.log(`== ${dir}\n   ${durationS.toFixed(2)}s, voice ${voiceLufs.toFixed(2)} LUFS, bed ${b.bedLufs.toFixed(2)} LUFS, gap ${(voiceLufs - b.bedLufs).toFixed(2)} dB`);
  return { dir, durationS };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const p = process.argv[2]; if (!p) { console.error("usage: tsx src/slides.ts <spec.json>"); process.exit(1); }
  renderSlides(p).catch((e) => { console.error(e); process.exit(1); });
}
