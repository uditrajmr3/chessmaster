import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
// Colours mirror frontend/src/lib/boardTheme.ts
export const THEME = { light: "#e8d3b0", dark: "#a8794f", bad: "#ef4444", good: "#22c55e", threat: "#f59e0b" };
export type Tone = "bad" | "good" | "threat";
export type Arrow = { from: string; to: string; tone: Tone };
export type Highlight = { square: string; tone: Tone };

const cache: Record<string, string> = {};
function pieceInner(key: string): string {
  if (!cache[key]) {
    const raw = readFileSync(join(HERE, "../assets/pieces/cburnett", `${key}.svg`), "utf8");
    cache[key] = raw.replace(/<\?xml[^>]*\?>/, "").replace(/<!DOCTYPE[^>]*>/, "").replace(/<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
  }
  return cache[key];
}

const sq = (s: string) => ({ f: s.charCodeAt(0) - 97, r: Number(s[1]) - 1 });

export function boardSvg(fen: string, opts: { size: number; flip?: boolean; arrows?: Arrow[]; highlights?: Highlight[] }): string {
  const { size, flip = false, arrows = [], highlights = [] } = opts;
  const u = size / 8;
  const pos = (f: number, r: number) => ({ x: (flip ? 7 - f : f) * u, y: (flip ? r : 7 - r) * u });
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`;
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const { x, y } = pos(f, r);
    s += `<rect x="${x}" y="${y}" width="${u}" height="${u}" fill="${(f + r) % 2 === 0 ? THEME.dark : THEME.light}"/>`;
  }
  for (const h of highlights) {
    const { f, r } = sq(h.square); const { x, y } = pos(f, r);
    s += `<rect x="${x}" y="${y}" width="${u}" height="${u}" fill="${THEME[h.tone]}" fill-opacity="0.45"/>`;
  }
  // coordinates
  for (let i = 0; i < 8; i++) {
    const fileCh = String.fromCharCode(97 + (flip ? 7 - i : i));
    const rankCh = String(flip ? i + 1 : 8 - i);
    const fOnLight = ((flip ? 7 - i : i) + (flip ? 7 : 0)) % 2 === 1; // rank-1 (bottom) row colour
    const bottomRank = flip ? 7 : 0;
    const fileLight = ((flip ? 7 - i : i) + bottomRank) % 2 === 1;
    const rankFile = flip ? 7 : 0;
    const rankLight = (rankFile + (flip ? i : 7 - i)) % 2 === 1;
    void fOnLight;
    s += `<text x="${i * u + u - 6}" y="${size - 7}" font-family="Helvetica, Arial, sans-serif" font-size="${u * 0.2}" font-weight="700" text-anchor="end" fill="${fileLight ? THEME.dark : THEME.light}">${fileCh}</text>`;
    s += `<text x="6" y="${i * u + u * 0.22}" font-family="Helvetica, Arial, sans-serif" font-size="${u * 0.2}" font-weight="700" fill="${rankLight ? THEME.dark : THEME.light}">${rankCh}</text>`;
  }
  // pieces
  const rows = fen.split(" ")[0].split("/");
  rows.forEach((row, i) => {
    let f = 0; const r = 7 - i;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += Number(ch); continue; }
      const key = (ch === ch.toUpperCase() ? "l" : "d") + ch.toLowerCase();
      const { x, y } = pos(f, r);
      s += `<svg x="${x}" y="${y}" width="${u}" height="${u}" viewBox="0 0 45 45">${pieceInner(key)}</svg>`;
      f++;
    }
  });
  // arrows
  for (const a of arrows) {
    const A = sq(a.from), B = sq(a.to);
    const pa = pos(A.f, A.r), pb = pos(B.f, B.r);
    const x1 = pa.x + u / 2, y1 = pa.y + u / 2, x2 = pb.x + u / 2, y2 = pb.y + u / 2;
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    const head = u * 0.5, w = u * 0.17;
    const ex = x2 - ux * head * 0.9, ey = y2 - uy * head * 0.9;
    const col = THEME[a.tone];
    s += `<g opacity="0.88"><line x1="${x1 + ux * u * 0.2}" y1="${y1 + uy * u * 0.2}" x2="${ex}" y2="${ey}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`;
    s += `<polygon fill="${col}" points="${x2},${y2} ${ex - uy * head * 0.55},${ey + ux * head * 0.55} ${ex + uy * head * 0.55},${ey - ux * head * 0.55}"/></g>`;
  }
  return s + "</svg>";
}

export const svgDataUri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
