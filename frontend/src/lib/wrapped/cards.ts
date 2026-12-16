/** Brand-bright block colour per spec slide id (index = id; 0 is the unused loading frame). */
export const CARD_COLORS: string[] = [
  "#b8e986", "#ffd23f", "#ff6b6b", "#4ecdc4", "#a78bfa",
  "#7bd88f", "#ff9f45", "#5dade2", "#f78fb3", "#e8e8e8",
];

export const CARD_W = 1080;
export const CARD_H = 1920;

export type SaveResult = "shared" | "downloaded" | "image-shown" | "cancelled";

export interface OverlayLabels {
  hint: string; close: string;
  /** Hint shown when the overlay lists every card. */
  hintAll?: string;
  /** Accessible name of the dialog. */
  label?: string;
  /** Alt text for card number n. */
  alt?: (n: number) => string;
}
const DEFAULT_LABELS: OverlayLabels = { hint: "Long-press to save", close: "Close" };

export interface CardItem { node: HTMLElement; filename: string; slide: number; file?: File }

export const cardFilename = (username: string, slide: number): string =>
  `wrapped-${username.replace(/[^\w-]/g, "")}-${slide}.png`;

const isAbort = (e: unknown): boolean => (e as { name?: string } | null)?.name === "AbortError";
const isTouch = (): boolean => !(window.matchMedia?.("(pointer: fine)")?.matches ?? false);
const canShareFiles = (files: File[]): boolean =>
  typeof navigator.share === "function" && !!navigator.canShare?.({ files });

export async function renderFile(node: HTMLElement, filename: string): Promise<File> {
  await document.fonts?.ready;
  // Indic faces are unicode-range split and load lazily: force the ones this card's text needs.
  const family = getComputedStyle(node).fontFamily;
  await document.fonts?.load?.(`700 48px ${family}`, node.textContent ?? "").catch(() => undefined);
  const { toBlob } = await import("html-to-image");
  const blob = await toBlob(node, { pixelRatio: 1, width: CARD_W, height: CARD_H, cacheBust: true });
  if (!blob) throw new Error("card render failed");
  return new File([blob], filename, { type: "image/png" });
}

/* ---- pre-render cache: Files are rendered ahead of the tap so share() runs inside the click's activation window ---- */

const fileCache = new Map<string, File>();
export const cardCacheKey = (prefix: string, slide: number): string => `${prefix}|${slide}`;
export const getCachedCard = (prefix: string, slide: number): File | undefined =>
  fileCache.get(cardCacheKey(prefix, slide));

const idle = (): Promise<void> =>
  new Promise((resolve) => {
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void })
      .requestIdleCallback;
    if (ric) ric(() => resolve(), { timeout: 500 });
    else setTimeout(resolve, 0);
  });

/** Renders the cards one at a time (yielding between each) into the cache. Entries from other prefixes are dropped. */
export async function prerenderCards(
  items: { node: HTMLElement; filename: string; slide: number }[],
  prefix: string,
  cancelled: () => boolean,
): Promise<void> {
  for (const k of [...fileCache.keys()]) if (!k.startsWith(`${prefix}|`)) fileCache.delete(k);
  for (const it of items) {
    if (getCachedCard(prefix, it.slide)) continue;
    await idle();
    if (cancelled()) return;
    try {
      const f = await renderFile(it.node, it.filename);
      if (cancelled()) return;
      fileCache.set(cardCacheKey(prefix, it.slide), f);
    } catch { /* rendered again on tap */ }
  }
}

/** Share sheet. Returns "shared", "cancelled" (user closed it) or null (failed e.g. NotAllowedError: try the next method). */
async function tryShare(files: File[]): Promise<"shared" | "cancelled" | null> {
  try {
    await navigator.share({ files });
    return "shared";
  } catch (e) {
    return isAbort(e) ? "cancelled" : null;
  }
}

let closeActive: (() => void) | null = null;

/** One accessible long-press overlay listing every file. Only one can exist at a time. */
function showOverlay(files: File[], labels: OverlayLabels): void {
  closeActive?.();
  const trigger = document.activeElement as HTMLElement | null;
  const urls = files.map((f) => URL.createObjectURL(f));
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";

  const wrap = document.createElement("div");
  wrap.setAttribute("role", "dialog");
  wrap.setAttribute("aria-modal", "true");
  wrap.setAttribute("aria-label", labels.label ?? "Wrapped cards");
  wrap.style.cssText =
    "position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.92);display:flex;flex-direction:column;align-items:center;gap:12px;padding:16px;";
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = labels.close;
  close.style.cssText =
    "min-height:44px;padding:0 20px;border-radius:8px;border:1px solid #dfa868;background:transparent;color:#dfa868;font-weight:600;flex:none;";
  const hint = document.createElement("p");
  hint.textContent = files.length > 1 ? (labels.hintAll ?? labels.hint) : labels.hint;
  hint.style.cssText = "color:#fff;font-size:14px;margin:0;text-align:center;flex:none;";
  const list = document.createElement("div");
  list.style.cssText =
    "flex:1;min-height:0;width:100%;overflow-y:auto;display:flex;flex-direction:column;align-items:center;gap:12px;";
  files.forEach((f, i) => {
    const n = Number(/-(\d+)\.png$/.exec(f.name)?.[1] ?? i + 1);
    const img = document.createElement("img");
    img.src = urls[i];
    img.alt = labels.alt ? labels.alt(n) : `Wrapped card ${n}`;
    img.style.cssText = files.length > 1
      ? "width:100%;max-width:360px;height:auto;flex:none;"
      : "max-width:100%;max-height:100%;object-fit:contain;";
    list.appendChild(img);
  });

  let closed = false;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); doClose(); }
    else if (e.key === "Tab") { e.preventDefault(); close.focus(); }
  };
  function doClose() {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKey, true);
    wrap.remove();
    urls.forEach((u) => URL.revokeObjectURL(u));
    document.body.style.overflow = prevOverflow;
    if (closeActive === doClose) closeActive = null;
    if (trigger && typeof trigger.focus === "function") trigger.focus();
  }
  close.addEventListener("click", doClose);
  document.addEventListener("keydown", onKey, true);
  closeActive = doClose;
  wrap.append(close, hint, list);
  document.body.appendChild(wrap);
  close.focus();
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
  // (b) share sheet when it accepts the file (called synchronously: no await before it)
  if (canShareFiles([file])) {
    const r = await tryShare([file]);
    if (r) return r;
  }
  // (a) <a download> only on a pointer:fine desktop: it fails silently on iOS/touch
  if (!isTouch()) { anchorDownload(file); return "downloaded"; }
  // (c) long-press overlay always works
  showOverlay([file], labels);
  return "image-shown";
}

/** Saves one card by the fixed chain. Pass `cached` so navigator.share runs synchronously inside the tap. */
export async function downloadCard(
  node: HTMLElement, filename: string, labels: OverlayLabels = DEFAULT_LABELS, cached?: File,
): Promise<SaveResult> {
  return saveFile(cached ?? (await renderFile(node, filename)), labels);
}

/**
 * Saves every card. One multi-file share if the browser accepts it; otherwise ONE overlay on touch
 * or sequential downloads on desktop. Items carrying `file` skip rendering (no await before share).
 */
export async function downloadAll(
  items: CardItem[], labels: OverlayLabels = DEFAULT_LABELS,
): Promise<{ slide: number; result: SaveResult }[]> {
  const files: File[] = [];
  for (const it of items) files.push(it.file ?? (await renderFile(it.node, it.filename)));
  const all = (result: SaveResult) => items.map((it) => ({ slide: it.slide, result }));
  if (files.length === 1) return [{ slide: items[0].slide, result: await saveFile(files[0], labels) }];
  if (files.length > 1 && canShareFiles(files)) {
    const r = await tryShare(files);
    if (r) return all(r);
  }
  if (isTouch()) { showOverlay(files, labels); return all("image-shown"); }
  for (let i = 0; i < files.length; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 150));
    anchorDownload(files[i]);
  }
  return all("downloaded");
}
