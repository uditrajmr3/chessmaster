"use client";
import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import BoardDiagram from "@/components/BoardDiagram";
import { CHAMPION } from "@/lib/wrapped/persona";
import { fallbackFromBestWin } from "@/lib/wrapped/brilliant";
import type { GameRecord } from "@/lib/wrapped/fetch";
import type { WrappedProgress } from "@/lib/wrapped/useWrapped";
import type { WrappedPayload } from "@/lib/wrapped/types";
import { track } from "@/lib/wrapped/analytics";
import { openingShown } from "./visible";

const FOLLOW_URL = "https://www.instagram.com/vaani.checkmate/";
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const amber = "text-[#dfa868]";
const kickerCls = `wrapped-kicker text-xs font-semibold uppercase tracking-[0.2em] ${amber}`;
const bigCls = "mt-3 text-4xl font-bold leading-tight text-white [overflow-wrap:anywhere]";
const subCls = "mt-3 text-base text-gray-300 [overflow-wrap:anywhere]";

export function formatIsoDate(iso: string, locale: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function useFmt() {
  const locale = useLocale();
  return {
    num: (n: number) => n.toLocaleString(locale),
    date: (iso: string) => formatIsoDate(iso, locale),
  };
}

export interface SlideCtx {
  payload: WrappedPayload;
  wins: GameRecord[];
  engineRunning: boolean;
  progress: WrappedProgress;
  shareSlot?: ReactNode;
}

export function LoadingSlide({ progress, engineRunning }: { progress: WrappedProgress; engineRunning: boolean }) {
  const t = useTranslations("wrapped");
  const { num } = useFmt();
  const hunting = engineRunning && progress.engineTotal > 0;
  const pct = hunting ? Math.round((progress.engineDone / progress.engineTotal) * 100) : 0;
  return (
    <div role="status" aria-live="polite">
      <p className={kickerCls}>ChessInt Wrapped</p>
      <h2 className={`${bigCls} motion-safe:animate-pulse`}>
        {hunting
          ? t("loading.hunting", { done: progress.engineDone, total: progress.engineTotal })
          : t("loading.fetching", { n: num(progress.games) })}
      </h2>
      {hunting && (
        <div className="mt-6 h-2 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
          <div className="h-full bg-[#dfa868]" style={{ width: `${pct}%` }} />
        </div>
      )}
      <p className={subCls}>{t("loading.wait")}</p>
      {progress.etaSeconds != null && (
        <p className={subCls}>
          {progress.etaSeconds < 60
            ? t("loading.etaSoon")
            : t("loading.eta", { n: Math.ceil(progress.etaSeconds / 60) })}
        </p>
      )}
    </div>
  );
}

function Year({ payload }: SlideCtx) {
  const t = useTranslations("wrapped");
  const { num } = useFmt();
  const { games, wins, losses, draws, perDay } = payload.totals;
  const pct = games > 0 ? Math.round((wins / games) * 100) : 0;
  return (
    <>
      <p className={kickerCls}>{t("s1.kicker")}</p>
      <h2 className={bigCls}>{t("s1.played", { games: num(games) })}</h2>
      <p className={subCls}>{t("s1.record", { wins: num(wins), losses: num(losses), draws: num(draws) })}</p>
      <p className={`mt-6 text-3xl font-semibold ${amber}`}>{t("s1.winPct", { pct })}</p>
      <p className={subCls}>{t("s1.perDay", { perDay: num(perDay) })}</p>
    </>
  );
}

function Peak({ payload }: SlideCtx) {
  const t = useTranslations("wrapped");
  const { num, date } = useFmt();
  const { peak, streak } = payload;
  return (
    <>
      <p className={kickerCls}>{t("s2.kicker")}</p>
      {peak && (
        <>
          <h2 className={bigCls}>{t("s2.peak", { rating: num(peak.rating) })}</h2>
          <p className={subCls}>
            {t("s2.where", { timeClass: t(`timeClass.${peak.timeClass}`), date: date(peak.date) })}
          </p>
        </>
      )}
      {streak > 0 && (
        <p className={`mt-6 text-xl font-semibold ${amber}`}>{t("s2.streak", { streak: num(streak) })}</p>
      )}
    </>
  );
}

function Openings({ payload }: SlideCtx) {
  const t = useTranslations("wrapped");
  const { num } = useFmt();
  const rows = (["white", "black"] as const).flatMap((c) => {
    const o = payload.openings[c];
    return openingShown(o) && o ? [{ c, o }] : [];
  });
  return (
    <>
      <p className={kickerCls}>{t("s3.kicker")}</p>
      {rows.map(({ c, o }) => (
        <div key={c} className="mt-6">
          <p className="text-sm text-gray-400">{t(`s3.${c}`)}</p>
          <h2 className="mt-1 text-2xl font-bold text-white [overflow-wrap:anywhere]">{o.name}</h2>
          <p className={`mt-1 text-sm ${amber}`}>{t("s3.stats", { games: num(o.games), pct: Math.round(o.winPct) })}</p>
        </div>
      ))}
    </>
  );
}

function Clock({ payload }: SlideCtx) {
  const t = useTranslations("wrapped");
  const { clock } = payload;
  if (!clock) return null;
  return (
    <>
      <p className={kickerCls}>{t("s4.kicker")}</p>
      <h2 className={bigCls}>{t(`s4.band.${clock.band}`)}</h2>
      <p className={subCls}>{t("s4.afterMidnight", { pct: clock.afterMidnightPct })}</p>
      <p className={`mt-6 text-xl font-semibold ${amber}`}>{t("s4.bestHour", { hour: `${clock.bestHour}:00` })}</p>
    </>
  );
}

function platformGameUrl(p: WrappedPayload, ref: string): string | null {
  if (/^https:\/\//.test(ref)) return ref;
  if (p.platform === "lichess" && /^[A-Za-z0-9]{8,12}$/.test(ref)) return `https://lichess.org/${ref}`;
  return null;
}

function Board({ fen }: { fen: string }) {
  const t = useTranslations("wrapped");
  return (
    <div role="img" aria-label={t("s7.boardLabel")} className="pointer-events-none mx-auto w-full max-w-[16rem] [&_figure]:my-3">
      <BoardDiagram fen={fen} />
    </div>
  );
}

function BestWin({ payload }: SlideCtx) {
  const t = useTranslations("wrapped");
  const { num } = useFmt();
  const b = payload.bestWin;
  if (!b) return null;
  const url = platformGameUrl(payload, b.gameRef);
  return (
    <>
      <p className={kickerCls}>{t("s5.kicker")}</p>
      <h2 className="mt-3 text-2xl font-bold leading-snug text-white [overflow-wrap:anywhere]">
        {b.ratingGap > 0
          ? t("s5.withGap", { opponent: b.opponent, rating: num(b.opponentRating), gap: num(b.ratingGap) })
          : t("s5.plain", { opponent: b.opponent, rating: num(b.opponentRating) })}
      </h2>
      <Board fen={b.finalFen} />
      {url && (
        <a href={url} target="_blank" rel="noopener noreferrer"
          className={`pointer-events-auto inline-block text-sm font-semibold underline underline-offset-4 ${amber}`}>
          {t("s5.view")}
        </a>
      )}
    </>
  );
}

function Nemesis({ payload }: SlideCtx) {
  const t = useTranslations("wrapped");
  const { num } = useFmt();
  const n = payload.nemesis;
  if (!n) return null;
  return (
    <>
      <p className={kickerCls}>{t("s6.kicker")}</p>
      <h2 className={bigCls}>{t("s6.line", { opponent: n.opponent, losses: num(n.losses) })}</h2>
      <p className={subCls}>{t("s6.sub")}</p>
    </>
  );
}

function MoveOfYear({ payload, wins, engineRunning, progress }: SlideCtx) {
  const t = useTranslations("wrapped");
  const { date } = useFmt();
  const move = payload.move ?? fallbackFromBestWin(payload.bestWin, wins);
  const bw = payload.bestWin;
  const fen = move ? move.fenBefore : bw ? bw.finalFen : START_FEN;
  const hunting = engineRunning && !payload.move;
  let line: string;
  if (move) line = t("s7.line", { san: move.san, opponent: move.opponent });
  else if (bw) line = t("s7.bestWinLine", { opponent: bw.opponent });
  else line = t("s7.none");
  return (
    <>
      <p className={kickerCls}>{move?.kind === "brilliant" ? t("s7.brilliantKicker") : t("s7.kicker")}</p>
      <div className="relative mt-3">
        <Board fen={fen} />
        {hunting && (
          <div role="status" aria-live="polite"
            className="absolute inset-0 flex items-center justify-center rounded-lg bg-[#080d14]/80 p-4 text-center text-sm font-semibold text-white motion-safe:animate-pulse">
            {t("loading.hunting", { done: progress.engineDone, total: progress.engineTotal })}
          </div>
        )}
      </div>
      <h2 className="mt-2 text-xl font-bold leading-snug text-white [overflow-wrap:anywhere]">{line}</h2>
      {move && <p className="mt-1 text-sm text-gray-400">{date(move.date)}</p>}
    </>
  );
}

function Persona({ payload }: SlideCtx) {
  const t = useTranslations("wrapped");
  const p = payload.persona;
  if (!p) return null;
  return (
    <>
      <p className={kickerCls}>{t("s8.kicker")}</p>
      <h2 className={bigCls}>{t(`persona.title.${p.band}_${p.style}`)}</h2>
      <p className={`mt-4 text-lg font-semibold ${amber}`}>{t("s8.playsLike", { champion: CHAMPION[p.style] })}</p>
      <p className={subCls}>{t(`persona.slogan.${p.style}`)}</p>
    </>
  );
}

function Share({ shareSlot }: SlideCtx) {
  const t = useTranslations("wrapped");
  return (
    <>
      <p className={kickerCls}>{t("s9.kicker")}</p>
      <h2 className={bigCls}>{t("s9.headline")}</h2>
      {shareSlot && <div className="pointer-events-auto mt-4 min-w-0 max-w-full">{shareSlot}</div>}
      <p className={subCls}>{t("s9.tag")}</p>
      <div className="pointer-events-auto mt-4 flex min-w-0 flex-col gap-3">
        <a href={FOLLOW_URL} target="_blank" rel="noopener" onClick={() => track("wrapped_follow_click")}
          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#dfa868] px-4 py-2 text-center text-sm [overflow-wrap:anywhere] font-semibold text-[#dfa868] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#dfa868]">
          {t("s9.follow")}
        </a>
        <a href="/register?utm_source=wrapped" onClick={() => track("wrapped_signup_click")}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#dfa868] px-4 py-2 text-center text-sm [overflow-wrap:anywhere] font-semibold text-[#080d14] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
          {t("s9.signup")}
        </a>
      </div>
    </>
  );
}

const RENDER: Record<number, (c: SlideCtx) => ReactNode> = {
  1: (c) => <Year {...c} />, 2: (c) => <Peak {...c} />, 3: (c) => <Openings {...c} />,
  4: (c) => <Clock {...c} />, 5: (c) => <BestWin {...c} />, 6: (c) => <Nemesis {...c} />,
  7: (c) => <MoveOfYear {...c} />, 8: (c) => <Persona {...c} />, 9: (c) => <Share {...c} />,
};

export function renderSlide(id: number, ctx: SlideCtx): ReactNode {
  return RENDER[id]?.(ctx) ?? null;
}
