// LOOP reel (music only): one position, a few timed moves, a !! badge, hard cut back to the start. No end card.
//   tsx src/loop.ts specs/<spec>.json
import { Resvg } from "@resvg/resvg-js";
import { Chess } from "chess.js";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { boardSvg } from "./board.ts";
import { bedMix, type SfxEv } from "./music.ts";

const HERE = dirname(fileURLToPath(import.meta.url)), OUT_ROOT = resolve(HERE, "../out");
const W = 1080, H = 1920, FPS = 30, BS = 1000, BX = 40, BY = 430, ANIM_S = 0.27;
const FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf";

const spec = JSON.parse(readFileSync(resolve(process.argv[2]), "utf8"));
const dir = join(OUT_ROOT, spec.outDir), tmp = join(OUT_ROOT, "tmp", spec.slug), frames = join(tmp, "frames");
for (const d of [dir, frames]) { rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true }); }

const flip = spec.orientation === "black", chess = new Chess(spec.startFen);
const moves = spec.moves.map((m: { san: string; atS: number; brilliant?: boolean }) => {
  const before = chess.fen(), mv = chess.move(m.san);
  return { ...m, before, after: chess.fen(), from: mv.from, to: mv.to, capture: !!mv.captured };
});
const mated = chess.isCheckmate();
const kingSq = chess.board().flat().find((p) => p && p.type === "k" && p.color === chess.turn())!.square;
const centre = (s: string) => {
  const f = s.charCodeAt(0) - 97, r = Number(s[1]) - 1, u = BS / 8;
  return { x: BX + ((flip ? 7 - f : f) + 0.5) * u, y: BY + ((flip ? r : 7 - r) + 0.5) * u };
};

function frameSvg(t: number) {
  let cur = -1;
  moves.forEach((m: { atS: number }, i: number) => { if (t >= m.atS) cur = i; });
  const m = cur < 0 ? null : moves[cur], p = m ? Math.min(1, (t - m.atS) / ANIM_S) : 1, moving = !!m && p < 1;
  const fen = !m ? spec.startFen : moving ? m.before : m.after;
  const hl = m ? [{ square: m.from, tone: "threat" as const }, { square: m.to, tone: "threat" as const }] : [];
  if (mated && cur === moves.length - 1 && !moving) hl.push({ square: kingSq, tone: "bad" as never });
  const board = boardSvg(fen, { size: BS, flip, highlights: hl, anim: moving ? { from: m.from, to: m.to, t: p } : undefined });
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#080d14"/>`;
  s += `<text x="${W / 2}" y="350" text-anchor="middle" font-family="Arial" font-weight="bold" font-size="84" fill="#f4ece0">${spec.title}</text>`;
  s += board.replace("<svg ", `<svg x="${BX}" y="${BY}" `);
  // the !! badge sits on the sacrifice square's corner while that move is the latest one
  if (m?.brilliant && !moving) {
    const c = centre(m.to), bx = c.x + 62, by = c.y - 62, pop = 1 + 0.35 * Math.max(0, 1 - (t - m.atS - ANIM_S) / 0.18);
    s += `<g transform="translate(${bx} ${by}) scale(${pop})"><circle r="56" fill="#1baca6" stroke="#ffffff" stroke-width="6"/><text y="25" text-anchor="middle" font-family="Arial" font-weight="bold" font-size="72" fill="#ffffff">!!</text></g>`;
  }
  s += `<text x="${W / 2}" y="1500" text-anchor="middle" font-family="Arial" font-weight="bold" font-size="44" fill="#dfa868">ChessInt</text>`;
  return s + "</svg>";
}

const total = Math.round(spec.durationS * FPS);
let last = "", png: Buffer = Buffer.alloc(0);
for (let i = 0; i < total; i++) {
  const svg = frameSvg(i / FPS);
  if (svg !== last) { png = new Resvg(svg, { font: { loadSystemFonts: false, fontFiles: [FONT], defaultFontFamily: "Arial" } }).render().asPng(); last = svg; }
  writeFileSync(join(frames, `f${String(i).padStart(4, "0")}.png`), png);
  if (i === 0) writeFileSync(join(dir, "cover.png"), png);
}

const sfx: SfxEv[] = moves.flatMap((m: { atS: number; capture: boolean; brilliant?: boolean }, i: number) => {
  const t = m.atS + ANIM_S;
  return [{ t, kind: m.capture ? "capture" : "move" }, ...(m.brilliant ? [{ t, kind: "ding" }] : []), ...(mated && i === moves.length - 1 ? [{ t, kind: "boom" }] : [])] as SfxEv[];
});
const wav = join(tmp, "audio.wav"), norm = join(tmp, "norm.wav");
bedMix({ file: join(OUT_ROOT, "music", spec.track), offsetS: spec.trackOffsetS ?? 0, durationS: spec.durationS, voiceLufs: -14, gapDb: 0, fadeInS: 0.05, fadeOutS: 0.08, sfx, sfxPeak: 0.3, wavPath: wav });
execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", wav, "-af", "loudnorm=I=-14:TP=-2:LRA=9", "-ar", "44100", norm]);
execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-framerate", String(FPS), "-i", join(frames, "f%04d.png"), "-i", norm,
  "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
  "-c:a", "aac", "-b:a", "192k", "-t", String(spec.durationS), "-movflags", "+faststart", join(dir, "reel.mp4")]);
rmSync(frames, { recursive: true, force: true });
writeFileSync(join(dir, "caption.txt"), spec.caption + "\n");
writeFileSync(join(dir, "alt.txt"), spec.alt + "\n");
writeFileSync(join(dir, "spec.json"), JSON.stringify(spec, null, 2));
writeFileSync(join(dir, "music.txt"), `Track: Drift Phonk (Instrumental)\nArtist: Sub_Clair\nSource: https://pixabay.com/music/phonk-drift-phonk-instrumental-633169/ (Pixabay Content License)\nFile: ${spec.track}\nRole: music only, about -14 LUFS\n`);
console.log(`== ${dir}`);
