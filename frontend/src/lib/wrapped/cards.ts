/** Brand-bright block colour per spec slide id (index = id; 0 is the unused loading frame). */
export const CARD_COLORS: string[] = [
  "#b8e986", "#ffd23f", "#ff6b6b", "#4ecdc4", "#a78bfa",
  "#7bd88f", "#ff9f45", "#5dade2", "#f78fb3", "#e8e8e8",
];

export const CARD_W = 1080;
export const CARD_H = 1920;

export type SaveResult = "shared" | "downloaded" | "image-shown" | "cancelled";

export interface OverlayLabels { hint: string; close: string }
const DEFAULT_LABELS: OverlayLabels = { hint: "Long-press to save", close: "Close" };

export interface CardItem { node: HTMLElement; filename: string; slide: number }

export const cardFilename = (username: string, slide: number): string => `wrapped-${username}-${slide}.png`;

const isAbort = (e: unknown): boolean => (e as { name?: string } | null)?.name === "AbortError";
const isTouch = (): boolean => !(window.matchMedia?.("(pointer: fine)")?.matches ?? false);
const canShareFiles = (files: File[]): boolean =>
  typeof navigator.share === "function" && !!navigator.canShare?.({ files });

async function renderFile(node: HTMLElement, filename: string): Promise<File> {
  await document.fonts?.ready;
  const { toBlob } = await import("html-to-image");
  const blob = await toBlob(node, { pixelRatio: 1, width: CARD_W, height: CARD_H, cacheBust: true });
  if (!blob) throw new Error("card render failed");
  return new File([blob], filename, { type: "image/png" });
}

/** Share sheet. Returns "shared", "cancelled" (user closed it) or null (failed: try the next method). */
async function tryShare(files: File[]): Promise<"shared" | "cancelled" | null> {
  try {
    await navigator.share({ files });
    return "shared";
  } catch (e) {
    return isAbort(e) ? "cancelled" : null;
  }
}

function showOverlay(file: File, labels: OverlayLabels): void {
  const url = URL.createObjectURL(file);
  const wrap = document.createElement("div");
  wrap.setAttribute("role", "dialog");
  wrap.style.cssText =
    "position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px;";
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = labels.close;
  close.style.cssText =
    "min-height:44px;padding:0 20px;border-radius:8px;border:1px solid #dfa868;background:transparent;color:#dfa868;font-weight:600;";
  const hint = document.createElement("p");
  hint.textContent = labels.hint;
  hint.style.cssText = "color:#fff;font-size:14px;margin:0;text-align:center;";
  const img = document.createElement("img");
  img.src = url;
  img.alt = file.name;
  img.style.cssText = "max-width:100%;max-height:calc(100% - 120px);object-fit:contain;";
  close.addEventListener("click", () => { wrap.remove(); URL.revokeObjectURL(url); });
  wrap.append(close, hint, img);
  document.body.appendChild(wrap);
}

function anchorDownload(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function saveFile(file: File, labels: OverlayLabels): Promise<SaveResult> {
  // (b) share sheet when it accepts the file
  if (canShareFiles([file])) {
    const r = await tryShare([file]);
    if (r) return r;
  }
  // (a) <a download> only on a pointer:fine desktop: it fails silently on iOS/touch
  if (!isTouch()) { anchorDownload(file); return "downloaded"; }
  // (c) long-press overlay always works
  showOverlay(file, labels);
  return "image-shown";
}

/** Renders `node` to a 1080x1920 PNG and saves it by the fixed Task 0 chain. */
export async function downloadCard(
  node: HTMLElement, filename: string, labels: OverlayLabels = DEFAULT_LABELS,
): Promise<SaveResult> {
  return saveFile(await renderFile(node, filename), labels);
}

/** Saves the cards in sequence; on touch prefers one share of every file. Stops if the user cancels. */
export async function downloadAll(
  items: CardItem[], labels: OverlayLabels = DEFAULT_LABELS,
): Promise<{ slide: number; result: SaveResult }[]> {
  const out: { slide: number; result: SaveResult }[] = [];
  if (items.length > 1 && isTouch()) {
    const files: File[] = [];
    for (const it of items) files.push(await renderFile(it.node, it.filename));
    if (canShareFiles(files)) {
      const r = await tryShare(files);
      if (r) return items.map((it) => ({ slide: it.slide, result: r }));
    }
    for (let i = 0; i < items.length; i++) {
      const result = await saveFile(files[i], labels);
      out.push({ slide: items[i].slide, result });
      if (result === "cancelled") break;
    }
    return out;
  }
  for (const it of items) {
    const result = await downloadCard(it.node, it.filename, labels);
    out.push({ slide: it.slide, result });
    if (result === "cancelled") break;
  }
  return out;
}
