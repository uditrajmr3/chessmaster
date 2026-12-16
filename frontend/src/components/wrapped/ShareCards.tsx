"use client";
import { useRef } from "react";
import { useTranslations } from "next-intl";
import { CARD_H, CARD_W, cardFilename, downloadAll, downloadCard, type SaveResult } from "@/lib/wrapped/cards";
import { track } from "@/lib/wrapped/analytics";
import type { Platform, WrappedRecord } from "@/lib/wrapped/types";
import { visibleSlides } from "./slides/visible";
import Card from "./Card";

const SCALE = 0.13;
const METHOD: Record<SaveResult, string> = {
  shared: "share", downloaded: "download", "image-shown": "overlay", cancelled: "cancelled",
};

export default function ShareCards({ record, platform, username }: { record: WrappedRecord; platform: Platform; username: string }) {
  const t = useTranslations("wrapped.s9");
  const nodes = useRef(new Map<number, HTMLDivElement>());
  const labels = { hint: t("longPress"), close: t("close") };
  const slides = visibleSlides(record.payload).filter((s) => s !== 9);

  const item = (slide: number) => ({ node: nodes.current.get(slide)!, filename: cardFilename(username, slide), slide });

  async function one(slide: number) {
    try {
      const r = await downloadCard(item(slide).node, item(slide).filename, labels);
      if (r !== "cancelled") track("wrapped_card_download", { slide, method: METHOD[r] });
    } catch { track("wrapped_error", { kind: "card_render" }); }
  }
  async function all() {
    try {
      for (const { slide, result } of await downloadAll(slides.map(item), labels)) {
        if (result !== "cancelled") track("wrapped_card_download", { slide, method: METHOD[result] });
      }
    } catch { track("wrapped_error", { kind: "card_render" }); }
  }
  async function share() {
    track("wrapped_share_click");
    const url = `${window.location.origin}/wrapped/${platform}/${encodeURIComponent(username)}`;
    try {
      if (navigator.share) await navigator.share({ url, title: t("headline") });
      else await navigator.clipboard?.writeText(url);
    } catch { /* user cancelled */ }
  }

  const btn = "inline-flex min-h-11 items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#dfa868]";
  return (
    <div>
      <ul className="flex gap-2 overflow-x-auto pb-2">
        {slides.map((s) => (
          <li key={s} className="shrink-0">
            <button type="button" onClick={() => one(s)} aria-label={t("downloadOne", { n: s })}
              style={{ width: CARD_W * SCALE, height: CARD_H * SCALE }}
              className="relative block overflow-hidden rounded-md border border-white/20">
              <div style={{ transform: `scale(${SCALE})`, transformOrigin: "top left", width: CARD_W, height: CARD_H }} className="pointer-events-none">
                <Card slide={s} record={record} ref={(el) => { if (el) nodes.current.set(s, el); else nodes.current.delete(s); }} />
              </div>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-col gap-2">
        <button type="button" onClick={all} className={`${btn} bg-[#dfa868] text-[#080d14]`}>{t("downloadAll")}</button>
        <button type="button" onClick={share} className={`${btn} border border-white/30 text-white`}>{t("share")}</button>
      </div>
    </div>
  );
}
