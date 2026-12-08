// Reel renderer: scene spec -> 1080x1920 PNG frames -> own SFX -> H.264/AAC mp4 via ffmpeg.
//   tsx src/reel.ts --spec path/to/reel-spec.json [--out out]
// Only changed frames are rendered; held frames are repeated through the ffmpeg concat list.
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { Chess } from "chess.js";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync, copyFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";
import { boardSvg, coordLabels, THEME, type Arrow, type Highlight } from "./board.ts";
import { fonts, h, text, kids, INK, TAUPE, PAPER, TRACK } from "./render.ts";
import { arg, readJson } from "./util.ts";

export const RW = 1080, RH = 1920, FPS = 30;
const FFMPEG = process.env.FFMPEG ?? "/opt/homebrew/bin/ffmpeg";
const SAFE_TOP = 220, SAFE_BOTTOM = 380; // IG UI zones: no text inside these
const BOARD = 1000, BOARD_X = 40, BOARD_Y = 400;

export type Scene = {
  fen: string; flip?: boolean; arrows?: Arrow[]; highlights?: Highlight[];
  title?: string; body?: string;
  holdMs: number;              // time on the final position (after the move, if any)
  preMs?: number;              // time on the start position before the move plays
  move?: { san: string };      // animated from `fen`; from/to are derived and the move must be legal
  animMs?: number;             // default 400
  eval?: string; evalFrom?: string; // badge text after / before the move, e.g. "+6.6"
  countdown?: boolean;         // draw a shrinking bar across holdMs
  close?: boolean;             // text-only end card (title/body + "by ChessInt" chip)
  chip?: boolean;              // close only: show the chip (default true)
};
export type ReelSpec = { slug: string; scenes: Scene[]; caption: string; alt?: string; candidates?: string[]; notes?: Record<string, unknown>; coverScene?: number };

// ---------------------------------------------------------------- frame drawing
type FrameKey = { scene: Scene; mode: "static" | "anim"; t?: number; bar?: number; showEval: "from" | "to"; fenOverride?: string; decorate: boolean };

const badgeTone = (e: string) => (e.startsWith("-") ? THEME.bad : e.startsWith("+") || e.startsWith("M") || e.startsWith("#") ? THEME.good : TAUPE);

function boardNode(svg: string, size: number, flip: boolean) {
  const png = Buffer.from(new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng());
  const labels = coordLabels(size, flip).map((l) =>
    text(l.text, { position: "absolute", left: l.left, right: l.right, top: l.top, bottom: l.bottom, fontSize: l.fs, fontWeight: 700, color: l.color }));
  return h("div", { position: "relative", width: size, height: size, borderRadius: 14, overflow: "hidden" }, [
    { type: "img", props: { src: `data:image/png;base64,${png.toString("base64")}`, width: size, height: size } }, ...labels,
  ]);
}

function frameTree(k: FrameKey) {
  const s = k.scene;
  const root = (children: any[]) => h("div", { width: RW, height: RH, background: INK, position: "relative", flexDirection: "column", fontFamily: "Inter" }, children);
  if (s.close) {
    return root([h("div", { position: "absolute", left: 80, right: 80, top: 640, bottom: 640, flexDirection: "column", justifyContent: "center", alignItems: "flex-start" }, kids(
      text(s.title ?? "", { fontSize: 84, fontWeight: 700, color: PAPER, lineHeight: 1.08 }),
      s.body && text(s.body, { fontSize: 50, color: TAUPE, marginTop: 36, lineHeight: 1.25 }),
      s.chip !== false && text("by ChessInt", { fontSize: 38, fontWeight: 700, color: INK, background: TAUPE, padding: "12px 28px", borderRadius: 14, marginTop: 56 }),
    ))]);
  }
  const badge = k.showEval === "from" ? (s.evalFrom ?? s.eval) : s.eval;
  const body: any[] = [];
  body.push(h("div", { position: "absolute", left: 60, top: SAFE_TOP + 16, width: badge ? 700 : 960, flexDirection: "column" },
    kids(text(s.title ?? "", { fontSize: 56, fontWeight: 700, color: PAPER, lineHeight: 1.08 }))));
  if (badge) body.push(h("div", { position: "absolute", right: 60, top: SAFE_TOP + 10, fontSize: 74, fontWeight: 700, color: INK, background: badgeTone(badge), padding: "6px 26px", borderRadius: 18 }, [text(badge, {})]));
  const fen = k.fenOverride ?? s.fen;
  const anim = k.mode === "anim" ? animOf(s, k.t!) : undefined;
  const svg = boardSvg(fen, { size: BOARD, flip: s.flip, arrows: k.decorate ? s.arrows : [], highlights: k.decorate ? s.highlights : [], anim });
  body.push(h("div", { position: "absolute", left: BOARD_X, top: BOARD_Y }, [boardNode(svg, BOARD, !!s.flip)]));
  if (k.bar !== undefined) {
    body.push(h("div", { position: "absolute", left: BOARD_X, top: BOARD_Y + BOARD + 14, width: BOARD, height: 14, background: TRACK, borderRadius: 7 }, [
      h("div", { width: Math.max(0, Math.round(BOARD * k.bar)), height: 14, borderRadius: 7, background: k.bar < 0.25 ? THEME.bad : TAUPE }),
    ]));
  }
  if (s.body) body.push(h("div", { position: "absolute", left: 60, right: 60, top: BOARD_Y + BOARD + 42, fontSize: 42, color: TAUPE, lineHeight: 1.15, flexDirection: "column" }, s.body.split("\n").map((l) => text(l, {}))));
  return root(body);
}

function squares(scene: Scene) {
  const c = new Chess(scene.fen);
  const m = c.move(scene.move!.san); // throws on an illegal move
  return { from: m.from, to: m.to, after: c.fen(), captured: !!m.captured, check: c.inCheck(), mate: c.isCheckmate() };
}
function animOf(scene: Scene, t: number) { const { from, to } = squares(scene); return { from, to, t }; }

async function drawFrame(k: FrameKey): Promise<Buffer> {
  const svg = await satori(frameTree(k) as any, { width: RW, height: RH, fonts });
  return Buffer.from(new Resvg(svg, { fitTo: { mode: "width", value: RW } }).render().asPng());
}

// ---------------------------------------------------------------- sound (generated, no sampled audio)
const SFX = {
  // soft wooden tock: two damped sines plus a very short noise tick
  move: "0.75*exp(-t*48)*(0.7*sin(2*PI*205*t)+0.35*sin(2*PI*520*t))+0.35*(random(0)*2-1)*exp(-t*420)",
  // sharper: higher partials, longer noise, and a second tick
  capture: "0.8*exp(-t*34)*(0.6*sin(2*PI*260*t)+0.45*sin(2*PI*780*t)+0.2*sin(2*PI*1500*t))+0.55*(random(1)*2-1)*exp(-t*230)+gte(t,0.055)*0.35*(random(2)*2-1)*exp(-(t-0.055)*300)",
  // capture plus a short bright ping
  check: "0.8*exp(-t*34)*(0.6*sin(2*PI*260*t)+0.45*sin(2*PI*780*t)+0.2*sin(2*PI*1500*t))+0.55*(random(1)*2-1)*exp(-t*230)+gte(t,0.07)*0.28*sin(2*PI*1320*(t-0.07))*exp(-(t-0.07)*11)",
} as const;
type SfxKind = keyof typeof SFX;

function makeSfx(dir: string): Record<SfxKind, string> {
  const out = {} as Record<SfxKind, string>;
  for (const k of Object.keys(SFX) as SfxKind[]) {
    const f = join(dir, `sfx-${k}.wav`);
    execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `aevalsrc='${SFX[k]}':d=${k === "check" ? 0.5 : 0.2}:s=44100`,
      "-af", "volume=0.85,alimiter=limit=0.95", f]);
    out[k] = f;
  }
  return out;
}

function mixAudio(dir: string, events: { ms: number; kind: SfxKind }[], totalS: number): string {
  const sfx = makeSfx(dir), wav = join(dir, "audio.wav");
  const args = ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-t", String(totalS), "-i", "anullsrc=r=44100:cl=stereo"];
  events.forEach((e) => args.push("-i", sfx[e.kind]));
  if (events.length) {
    const parts = events.map((e, i) => `[${i + 1}:a]adelay=${Math.round(e.ms)}|${Math.round(e.ms)}[s${i}]`);
    const ins = ["[0:a]", ...events.map((_, i) => `[s${i}]`)].join("");
    args.push("-filter_complex", `${parts.join(";")};${ins}amix=inputs=${events.length + 1}:normalize=0:duration=first[out]`, "-map", "[out]");
  }
  args.push("-ac", "2", "-t", String(totalS), wav);
  execFileSync(FFMPEG, args);
  return wav;
}

// ---------------------------------------------------------------- main
export async function renderReel(spec: ReelSpec, outRoot = "out", date = new Date().toISOString().slice(0, 10)): Promise<{ dir: string; mp4: string; durationS: number; uniqueFrames: number }> {
  const dir = resolve(outRoot, `${date}-${spec.slug}`), frames = join(dir, "frames");
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });

  const cache = new Map<string, string>();
  let n = 0;
  const frameFile = async (k: FrameKey, id: string) => {
    if (cache.has(id)) return cache.get(id)!;
    const f = join(frames, `f-${String(++n).padStart(4, "0")}.png`);
    writeFileSync(f, await drawFrame(k));
    cache.set(id, f);
    return f;
  };
  const timeline: { file: string; frames: number }[] = [];
  const push = (file: string, frames: number) => { if (frames > 0) timeline.push({ file, frames }); };
  const toFrames = (ms: number) => Math.max(1, Math.round((ms / 1000) * FPS));
  const events: { ms: number; kind: SfxKind }[] = [];
  const cover: Record<number, string> = {};
  const elapsedMs = () => (timeline.reduce((a, t) => a + t.frames, 0) / FPS) * 1000;

  for (let i = 0; i < spec.scenes.length; i++) {
    const s = spec.scenes[i];
    if (!s.close) new Chess(s.fen);
    const sid = `s${i}`;
    if (s.close) { push(await frameFile({ scene: s, mode: "static", showEval: "to", decorate: true }, `${sid}-close`), toFrames(s.holdMs)); continue; }
    if (s.move) {
      const sq = squares(s);
      if (s.preMs) push(await frameFile({ scene: s, mode: "static", showEval: "from", decorate: false }, `${sid}-pre`), toFrames(s.preMs));
      const steps = Math.max(2, Math.round(((s.animMs ?? 400) / 1000) * FPS));
      const startMs = elapsedMs();
      for (let j = 0; j < steps; j++) {
        const t = (j + 1) / (steps + 1);
        push(await frameFile({ scene: s, mode: "anim", t, showEval: "from", decorate: false }, `${sid}-a${j}`), 1);
      }
      events.push({ ms: startMs + (steps / FPS) * 1000, kind: sq.mate || sq.check ? "check" : sq.captured ? "capture" : "move" });
      const f = await frameFile({ scene: s, mode: "static", showEval: "to", fenOverride: sq.after, decorate: true }, `${sid}-hold`);
      cover[i] = f;
      push(f, toFrames(s.holdMs));
    } else if (s.countdown) {
      const total = toFrames(s.holdMs), step = 5; // bar redrawn every 5 frames
      for (let a = 0; a < total; a += step) {
        const len = Math.min(step, total - a);
        push(await frameFile({ scene: s, mode: "static", bar: 1 - a / total, showEval: "to", decorate: true }, `${sid}-c${a}`), len);
      }
      cover[i] = cache.get(`${sid}-c0`)!;
    } else {
      const f = await frameFile({ scene: s, mode: "static", showEval: "to", decorate: true }, `${sid}-hold`);
      cover[i] = f;
      push(f, toFrames(s.holdMs));
    }
  }

  const totalFrames = timeline.reduce((a, t) => a + t.frames, 0), durationS = totalFrames / FPS;
  if (durationS < 15 || durationS > 25) throw new Error(`reel ${spec.slug} is ${durationS.toFixed(2)}s, must be 15-25s`);

  // ffmpeg concat list; the last file is repeated because the demuxer ignores the final duration
  const list = timeline.map((t) => `file '${t.file}'\nduration ${(t.frames / FPS).toFixed(6)}`).join("\n") + `\nfile '${timeline.at(-1)!.file}'\n`;
  writeFileSync(join(frames, "list.txt"), list);
  const wav = mixAudio(frames, events, durationS);
  const mp4 = join(dir, "reel.mp4");
  execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(frames, "list.txt"), "-i", wav,
    "-vf", `fps=${FPS},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`, "-c:v", "libx264", "-preset", "medium", "-crf", "20",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-r", String(FPS),
    "-c:a", "aac", "-b:a", "128k", "-t", durationS.toFixed(3), "-movflags", "+faststart", mp4]);

  copyFileSync(cover[spec.coverScene ?? 0] ?? [...cache.values()][0], join(dir, "cover.png"));
  writeFileSync(join(dir, "caption.txt"), spec.caption + "\n");
  if (spec.alt) writeFileSync(join(dir, "alt.txt"), spec.alt + "\n");
  writeFileSync(join(dir, "spec.json"), JSON.stringify({ ...spec, durationS, uniqueFrames: cache.size, soundEvents: events }, null, 2));
  const uniqueFrames = cache.size;
  rmSync(frames, { recursive: true, force: true }); // regenerable; keep out/ small
  return { dir, mp4, durationS, uniqueFrames };
}

/** Writes 4 stills from the finished mp4 for visual checks. */
export function checkStills(dir: string, durationS: number): string[] {
  const outs: string[] = [];
  [0.1, 0.35, 0.65, 0.93].forEach((p, i) => {
    const f = join(dir, `check-${i + 1}.png`);
    execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-ss", (durationS * p).toFixed(2), "-i", join(dir, "reel.mp4"), "-frames:v", "1", f]);
    outs.push(f);
  });
  return outs;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const spec = readJson<ReelSpec>(arg("spec")!);
  renderReel(spec, arg("out", "out")).then((r) => console.log("rendered", r));
}
void SAFE_BOTTOM; void existsSync;
