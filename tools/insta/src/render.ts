import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { readFileSync, mkdirSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { boardSvg, coordLabels, THEME, type Arrow, type Highlight } from "./board.ts";
import { arg, readJson } from "./util.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
export const W = 1080, H = 1350;
export const INK = "#080d14", TAUPE = "#c2ad95", PAPER = "#f4ece0", TRACK = "#1a2130";
export const HANDLE = "@vaani.checkmate";

export type Bar = { label: string; value: number; text: string };
export type Slide = {
  type: "hook" | "board" | "text" | "bars" | "wdl" | "cta";
  fen?: string; flip?: boolean; arrows?: Arrow[]; highlights?: Highlight[];
  title?: string; body?: string; tag?: string;
  bars?: Bar[]; wdl?: { w: number; d: number; l: number; score: number };
  mark?: boolean; // cta only: small "by ChessInt" mark (default true)
};
export type PostSpec = { slug: string; slides: Slide[]; caption: string; alt?: string; candidates?: string[]; notes?: Record<string, unknown> };

export const fonts = [
  { name: "Inter", data: readFileSync(join(HERE, "../assets/fonts/Inter-400.woff")), weight: 400 as const, style: "normal" as const },
  { name: "Inter", data: readFileSync(join(HERE, "../assets/fonts/Inter-700.woff")), weight: 700 as const, style: "normal" as const },
  { name: "Noto Sans Devanagari", data: readFileSync(join(HERE, "../assets/fonts/NotoSansDevanagari-Regular.ttf")), weight: 400 as const, style: "normal" as const },
  { name: "Noto Sans Devanagari", data: readFileSync(join(HERE, "../assets/fonts/NotoSansDevanagari-Bold.ttf")), weight: 700 as const, style: "normal" as const },
];

export const h = (type: string, style: Record<string, any>, children?: any) => ({ type, props: { style: { display: "flex", ...style }, children } });
export const text = (t: string, style: Record<string, any>) => h("div", style, t);
export const kids = (...xs: any[]) => xs.filter(Boolean);

function footer(n: number, total: number) {
  return h("div", { position: "absolute", bottom: 36, left: 60, right: 60, justifyContent: "space-between", color: TAUPE, fontSize: 30, opacity: 0.85 }, [
    text(HANDLE, {}), text(`${n} / ${total}`, {}),
  ]);
}

function boardNode(s: Slide, size: number) {
  const svg = boardSvg(s.fen!, { size, flip: s.flip, arrows: s.arrows, highlights: s.highlights });
  // rasterise first: satori's <img> handling of nested-SVG data URIs is unreliable; coordinates are drawn below in Inter
  const png = Buffer.from(new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng());
  const labels = coordLabels(size, !!s.flip).map((l) =>
    text(l.text, { position: "absolute", left: l.left, right: l.right, top: l.top, bottom: l.bottom, fontSize: l.fs, fontWeight: 700, color: l.color }));
  return h("div", { position: "relative", width: size, height: size, borderRadius: 12, overflow: "hidden" }, [
    { type: "img", props: { src: `data:image/png;base64,${png.toString("base64")}`, width: size, height: size } },
    ...labels,
  ]);
}

const centre = { flexDirection: "column", justifyContent: "center", position: "absolute", left: 80, right: 80, top: 150, bottom: 150 };

function slideTree(s: Slide, n: number, total: number) {
  const body: any[] = [];
  if (s.type === "hook") {
    if (s.fen) {
      body.push(h("div", { flexDirection: "column", padding: "70px 60px 0 60px" }, kids(
        s.tag && text(s.tag, { fontSize: 34, fontWeight: 700, color: TAUPE, letterSpacing: 4, marginBottom: 14 }),
        text(s.title ?? "", { fontSize: 76, fontWeight: 700, color: PAPER, lineHeight: 1.05 }),
        s.body && text(s.body, { fontSize: 51, color: TAUPE, marginTop: 20 }),
      )));
      body.push(h("div", { position: "absolute", left: 140, top: 450 }, [boardNode(s, 800)]));
    } else {
      body.push(h("div", { ...centre }, kids(
        text(s.title ?? "", { fontSize: 88, fontWeight: 700, color: PAPER, lineHeight: 1.08 }),
        s.body && text(s.body, { fontSize: 51, color: TAUPE, marginTop: 40, lineHeight: 1.3 }),
      )));
    }
  } else if (s.type === "board") {
    if (s.tag) body.push(h("div", { padding: "64px 60px 0 60px" }, text(s.tag, { fontSize: 34, fontWeight: 700, color: TAUPE, letterSpacing: 4 })));
    body.push(h("div", { position: "absolute", left: 90, top: 128 }, [boardNode(s, 900)]));
    body.push(h("div", { position: "absolute", left: 60, right: 60, top: 1056, flexDirection: "column" }, kids(
      text(s.title ?? "", { fontSize: 48, fontWeight: 700, color: PAPER, lineHeight: 1.1 }),
      s.body && text(s.body, { fontSize: 45, color: TAUPE, marginTop: 8, lineHeight: 1.2 }),
    )));
  } else if (s.type === "text") {
    body.push(h("div", { ...centre }, kids(
      text(s.title ?? "", { fontSize: 72, fontWeight: 700, color: PAPER, lineHeight: 1.1 }),
      s.body && text(s.body, { fontSize: 56, color: TAUPE, marginTop: 40, lineHeight: 1.3 }),
    )));
  } else if (s.type === "bars") {
    const max = Math.max(...s.bars!.map((b) => b.value)), full = 920;
    body.push(h("div", { ...centre }, kids(
      text(s.title ?? "", { fontSize: 66, fontWeight: 700, color: PAPER, lineHeight: 1.1 }),
      s.body && text(s.body, { fontSize: 45, color: TAUPE, marginTop: 16, lineHeight: 1.25 }),
      h("div", { flexDirection: "column", marginTop: 64 }, s.bars!.map((b) => h("div", { flexDirection: "column", marginBottom: 40 }, [
        h("div", { justifyContent: "space-between", fontSize: 48, color: PAPER, marginBottom: 12 }, [text(b.label, {}), text(b.text, { fontWeight: 700 })]),
        h("div", { width: full, height: 56, background: TRACK, borderRadius: 12 }, [
          h("div", { width: Math.max(8, Math.round((b.value / max) * full)), height: 56, borderRadius: 12, background: b.value === max ? PAPER : TAUPE }),
        ]),
      ]))),
    )));
  } else if (s.type === "wdl") {
    const { w, d, l, score } = s.wdl!, full = 920;
    const seg = (pct: number, c: string) => pct > 0 && h("div", { width: Math.round((pct / 100) * full), height: 80, background: c });
    const stat = (pct: number, label: string, c: string) => h("div", { flexDirection: "column", marginRight: 56 }, [
      text(`${pct}%`, { fontSize: 84, fontWeight: 700, color: c }), text(label, { fontSize: 45, color: TAUPE }),
    ]);
    body.push(h("div", { ...centre }, kids(
      s.tag && text(s.tag, { fontSize: 34, fontWeight: 700, color: TAUPE, letterSpacing: 4, marginBottom: 24 }),
      text(s.title ?? "", { fontSize: 72, fontWeight: 700, color: PAPER, lineHeight: 1.1 }),
      s.body && text(s.body, { fontSize: 48, color: TAUPE, marginTop: 20 }),
      h("div", { width: full, height: 80, borderRadius: 14, overflow: "hidden", marginTop: 64 }, kids(seg(w, THEME.good), seg(d, TAUPE), seg(l, THEME.bad))),
      h("div", { marginTop: 40 }, [stat(w, "won", THEME.good), stat(d, "drawn", TAUPE), stat(l, "lost", THEME.bad)]),
      text(`Score ${score}%`, { fontSize: 48, color: PAPER, marginTop: 36 }),
    )));
  } else {
    body.push(h("div", { ...centre, alignItems: "flex-start" }, kids(
      text(s.title ?? "", { fontSize: 70, fontWeight: 700, color: PAPER, lineHeight: 1.1 }),
      s.body && text(s.body, { fontSize: 52, color: TAUPE, marginTop: 36, lineHeight: 1.3 }),
      s.mark !== false && text("by ChessInt", { fontSize: 34, fontWeight: 700, color: INK, background: TAUPE, padding: "10px 24px", borderRadius: 12, marginTop: 56 }),
    )));
  }
  body.push(footer(n, total));
  return h("div", { width: W, height: H, background: INK, position: "relative", flexDirection: "column", fontFamily: "Inter" }, body);
}

export async function renderSlide(s: Slide, n: number, total: number): Promise<Buffer> {
  const svg = await satori(slideTree(s, n, total) as any, { width: W, height: H, fonts });
  return Buffer.from(new Resvg(svg, { fitTo: { mode: "width", value: W } }).render().asPng());
}

export async function contactSheet(pngs: Buffer[]): Promise<Buffer> {
  const cols = 3, tw = 360, th = 450, gap = 16;
  const rows = Math.ceil(pngs.length / cols);
  const cw = cols * tw + (cols + 1) * gap, ch = rows * th + (rows + 1) * gap;
  const imgs = pngs.map((p, i) => `<image x="${gap + (i % cols) * (tw + gap)}" y="${gap + Math.floor(i / cols) * (th + gap)}" width="${tw}" height="${th}" href="data:image/png;base64,${p.toString("base64")}"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}"><rect width="100%" height="100%" fill="#1a2130"/>${imgs}</svg>`;
  return Buffer.from(new Resvg(svg).render().asPng());
}

export async function renderPost(spec: PostSpec, outRoot = "out", date = new Date().toISOString().slice(0, 10)): Promise<string> {
  const dir = join(outRoot, `${date}-${spec.slug}`);
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (/^slide-\d+\.png$/.test(f)) rmSync(join(dir, f)); // no stale slides from a longer earlier run
  const pngs: Buffer[] = [];
  for (let i = 0; i < spec.slides.length; i++) {
    const png = await renderSlide(spec.slides[i], i + 1, spec.slides.length);
    writeFileSync(join(dir, `slide-${i + 1}.png`), png);
    pngs.push(png);
  }
  writeFileSync(join(dir, "caption.txt"), spec.caption + "\n");
  if (spec.alt) writeFileSync(join(dir, "alt.txt"), spec.alt + "\n");
  writeFileSync(join(dir, "spec.json"), JSON.stringify(spec, null, 2));
  writeFileSync(join(dir, "contact.png"), await contactSheet(pngs));
  return dir;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const spec = readJson<PostSpec>(arg("spec")!);
  renderPost(spec, arg("out", "out")).then((d) => console.log("rendered", d));
}
