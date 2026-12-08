import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { boardSvg, svgDataUri, type Arrow, type Highlight } from "./board.ts";
import { arg, readJson } from "./util.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
export const W = 1080, H = 1350;
const INK = "#080d14", TAUPE = "#c2ad95", PAPER = "#f4ece0";

export type Slide = {
  type: "hook" | "board" | "text" | "cta";
  fen?: string; flip?: boolean; arrows?: Arrow[]; highlights?: Highlight[];
  title?: string; body?: string; tag?: string;
};
export type PostSpec = { slug: string; slides: Slide[]; caption: string; alt?: string };

const fonts = [
  { name: "Inter", data: readFileSync(join(HERE, "../assets/fonts/Inter-400.woff")), weight: 400 as const, style: "normal" as const },
  { name: "Inter", data: readFileSync(join(HERE, "../assets/fonts/Inter-700.woff")), weight: 700 as const, style: "normal" as const },
];

const h = (type: string, style: Record<string, any>, children?: any) => ({ type, props: { style: { display: "flex", ...style }, children } });
const text = (t: string, style: Record<string, any>) => h("div", style, t);

function footer(n: number, total: number) {
  return h("div", { position: "absolute", bottom: 40, left: 60, right: 60, justifyContent: "space-between", color: TAUPE, fontSize: 26, opacity: 0.8 }, [
    text("Vaani x ChessInt", {}), text(`${n} / ${total}`, {}),
  ]);
}

function boardNode(s: Slide, size: number) {
  const svg = boardSvg(s.fen!, { size, flip: s.flip, arrows: s.arrows, highlights: s.highlights });
  // rasterise first: satori's <img> handling of nested-SVG data URIs is unreliable
  const png = Buffer.from(new Resvg(svg, { font: { fontFiles: [], loadSystemFonts: true, defaultFontFamily: "Helvetica" }, fitTo: { mode: "width", value: size } }).render().asPng());
  return { type: "img", props: { src: `data:image/png;base64,${png.toString("base64")}`, width: size, height: size, style: { borderRadius: 12 } } };
}

function slideTree(s: Slide, n: number, total: number) {
  const kids: any[] = [];
  const pad = { padding: "70px 60px 0 60px" };
  if (s.type === "hook") {
    kids.push(h("div", { flexDirection: "column", ...pad }, [
      text(s.title ?? "", { fontSize: 78, fontWeight: 700, color: PAPER, lineHeight: 1.05 }),
      s.body ? text(s.body, { fontSize: 34, color: TAUPE, marginTop: 20 }) : text("", {}),
    ]));
    kids.push(h("div", { position: "absolute", left: 90, top: 330 }, [boardNode(s, 900)]));
  } else if (s.type === "board") {
    if (s.tag) kids.push(h("div", { ...pad, paddingBottom: 0 }, text(s.tag, { fontSize: 30, fontWeight: 700, color: TAUPE, letterSpacing: 4 })));
    kids.push(h("div", { position: "absolute", left: 60, top: 150 }, [boardNode(s, 960)]));
    kids.push(h("div", { position: "absolute", left: 60, right: 60, top: 1150, flexDirection: "column" }, [
      text(s.title ?? "", { fontSize: 44, fontWeight: 700, color: PAPER, lineHeight: 1.1 }),
      s.body ? text(s.body, { fontSize: 30, color: TAUPE, marginTop: 10 }) : text("", {}),
    ]));
  } else if (s.type === "text") {
    kids.push(h("div", { flexDirection: "column", justifyContent: "center", position: "absolute", left: 80, right: 80, top: 200, bottom: 200 }, [
      text(s.title ?? "", { fontSize: 72, fontWeight: 700, color: PAPER, lineHeight: 1.1 }),
      s.body ? text(s.body, { fontSize: 38, color: TAUPE, marginTop: 36, lineHeight: 1.35 }) : text("", {}),
    ]));
  } else {
    kids.push(h("div", { flexDirection: "column", justifyContent: "center", alignItems: "flex-start", position: "absolute", left: 80, right: 80, top: 200, bottom: 200 }, [
      text(s.title ?? "", { fontSize: 70, fontWeight: 700, color: PAPER, lineHeight: 1.1 }),
      s.body ? text(s.body, { fontSize: 36, color: TAUPE, marginTop: 36, lineHeight: 1.35 }) : text("", {}),
      text("Run by ChessInt", { fontSize: 40, fontWeight: 700, color: INK, background: TAUPE, padding: "16px 32px", borderRadius: 14, marginTop: 56 }),
    ]));
  }
  kids.push(footer(n, total));
  return h("div", { width: W, height: H, background: INK, position: "relative", flexDirection: "column", fontFamily: "Inter" }, kids);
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
  const pngs: Buffer[] = [];
  for (let i = 0; i < spec.slides.length; i++) {
    const png = await renderSlide(spec.slides[i], i + 1, spec.slides.length);
    writeFileSync(join(dir, `slide-${i + 1}.png`), png);
    pngs.push(png);
  }
  writeFileSync(join(dir, "caption.txt"), spec.caption + "\n");
  if (spec.alt) writeFileSync(join(dir, "alt.txt"), spec.alt + "\n");
  writeFileSync(join(dir, "contact.png"), await contactSheet(pngs));
  return dir;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const spec = readJson<PostSpec>(arg("spec")!);
  renderPost(spec, arg("out", "out")).then((d) => console.log("rendered", d));
}
