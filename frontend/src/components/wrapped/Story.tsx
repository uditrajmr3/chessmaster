"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { GameRecord } from "@/lib/wrapped/fetch";
import type { Platform, WrappedRecord } from "@/lib/wrapped/types";
import type { WrappedProgress } from "@/lib/wrapped/useWrapped";
import { LoadingSlide, renderSlide } from "./slides/slides";
import { visibleSlides } from "./slides/visible";

export { visibleSlides };

const SWIPE_PX = 50;
const NO_PROGRESS: WrappedProgress = { games: 0, engineDone: 0, engineTotal: 0 };

export interface StoryProps {
  /** null renders the loading slide (slide 0). */
  record?: WrappedRecord | null;
  platform: Platform;
  username: string;
  /** Called with the spec slide id (0-9) each time a slide is shown. */
  onSlideView?: (i: number) => void;
  /** Spec slide id to open on (defaults to the first visible slide). */
  initialSlide?: number;
  wins?: GameRecord[];
  engineRunning?: boolean;
  progress?: WrappedProgress;
  linkSaved?: boolean;
  canRefresh?: boolean;
  onRefresh?: () => void;
  /** Task 10 mounts the card-download controls on slide 9 here. */
  shareSlot?: ReactNode;
}

export default function Story({
  record = null, username, onSlideView, initialSlide, wins = [], engineRunning = false,
  progress = NO_PROGRESS, linkSaved = true, canRefresh = false, onRefresh, shareSlot,
}: StoryProps) {
  const t = useTranslations("wrapped");
  const payload = record?.payload ?? null;
  const slides = useMemo(() => (payload ? visibleSlides(payload) : [0]), [payload]);
  const [wanted, setWanted] = useState<number | null>(initialSlide ?? null);
  const current = wanted != null && slides.includes(wanted) ? wanted : slides[0];
  const idx = slides.indexOf(current);

  const go = useCallback(
    (delta: number) => {
      const next = slides[Math.min(slides.length - 1, Math.max(0, idx + delta))];
      if (next !== current) setWanted(next);
    },
    [slides, idx, current],
  );

  // Report each shown slide once; the callback is read through a ref so a new
  // function identity from the parent does not re-fire the event.
  const viewRef = useRef(onSlideView);
  viewRef.current = onSlideView;
  useEffect(() => { viewRef.current?.(current); }, [current]);

  // Move focus into the slide after navigation (not on first paint) so screen
  // readers announce the new slide and keyboard users keep their place.
  const bodyRef = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    bodyRef.current?.focus({ preventScroll: true });
  }, [current]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const el = e.target as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  const touchX = useRef<number | null>(null);
  const onTouchStart = (e: React.TouchEvent) => { touchX.current = e.touches[0]?.clientX ?? null; };
  const onTouchEnd = (e: React.TouchEvent) => {
    const x0 = touchX.current;
    touchX.current = null;
    const x1 = e.changedTouches[0]?.clientX;
    if (x0 == null || x1 == null) return;
    if (x1 - x0 <= -SWIPE_PX) go(1);
    else if (x0 - x1 <= -SWIPE_PX) go(-1);
  };

  const ctx = payload
    ? { payload, wins, engineRunning, progress, shareSlot }
    : null;

  return (
    <section
      aria-label={t("nav.region")}
      className="mx-auto flex h-[calc(100dvh-8rem)] min-h-[30rem] w-full max-w-[26rem] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#080d14] text-white"
    >
      <header className="shrink-0 px-4 pt-3">
        <ol className="flex gap-1" aria-hidden="true">
          {slides.map((id) => (
            <li key={id}
              className={`h-1 flex-1 rounded-full motion-safe:transition-colors ${
                slides.indexOf(id) <= idx ? "bg-[#dfa868]" : "bg-white/20"
              }`} />
          ))}
        </ol>
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="min-w-0 truncate text-xs font-medium text-gray-300">{t("header.title", { username })}</p>
          {canRefresh && onRefresh && (
            <button type="button" onClick={onRefresh}
              className="shrink-0 rounded-md border border-white/20 px-2 py-1 text-xs text-gray-200 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#dfa868]">
              {t("header.refresh")}
            </button>
          )}
        </div>
        {!linkSaved && <p className="mt-1 text-xs text-amber-300">{t("header.linkNotSaved")}</p>}
      </header>

      <div className="relative min-h-0 flex-1" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <button type="button" aria-label={t("nav.prev")} aria-disabled={idx <= 0} onClick={() => go(-1)}
          className="absolute inset-y-0 left-0 z-0 w-1/2 cursor-w-resize focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#dfa868]" />
        <button type="button" aria-label={t("nav.next")} aria-disabled={idx >= slides.length - 1} onClick={() => go(1)}
          className="absolute inset-y-0 right-0 z-0 w-1/2 cursor-e-resize focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#dfa868]" />
        <div
          ref={bodyRef}
          tabIndex={-1}
          role="group"
          aria-roledescription="slide"
          aria-label={t("nav.progress", { n: idx + 1, total: slides.length })}
          className="pointer-events-none relative z-10 flex h-full flex-col justify-center overflow-y-auto px-6 py-6 outline-none"
        >
          <div key={current} className="motion-safe:transition-opacity motion-safe:duration-300 motion-safe:starting:opacity-0">
            {ctx
              ? renderSlide(current, ctx)
              : <LoadingSlide progress={progress} engineRunning={engineRunning} />}
          </div>
        </div>
      </div>
    </section>
  );
}
