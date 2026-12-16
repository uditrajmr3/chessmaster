"use client";
import { forwardRef, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CARD_COLORS, CARD_H, CARD_W } from "@/lib/wrapped/cards";
import { CHAMPION } from "@/lib/wrapped/persona";
import { formatIsoDate } from "./slides/slides";
import type { WrappedRecord } from "@/lib/wrapped/types";

const INK = "#0b0b0b";

/** Style B share card: loud colour block, fixed 1080x1920 canvas, text only. */
const Card = forwardRef<HTMLDivElement, { slide: number; record: WrappedRecord }>(function Card(
  { slide, record },
  ref,
) {
  const t = useTranslations("wrapped");
  const locale = useLocale();
  const p = record.payload;
  const num = (n: number) => n.toLocaleString(locale);
  const indic = locale === "hi" || locale === "gu";
  const kicker = (k: string) => <p style={{ fontSize: 44, fontWeight: 700, letterSpacing: indic ? "normal" : 6, textTransform: "uppercase" }}>{k}</p>;
  const big = (s: string) => <h2 style={{ fontSize: 120, fontWeight: 900, lineHeight: 1.05, marginTop: 40, overflowWrap: "anywhere" }}>{s}</h2>;
  const sub = (s: string) => <p style={{ fontSize: 56, fontWeight: 600, marginTop: 40, overflowWrap: "anywhere" }}>{s}</p>;

  let body: ReactNode = null;
  switch (slide) {
    case 1: {
      const pct = p.totals.games > 0 ? Math.round((p.totals.wins / p.totals.games) * 100) : 0;
      body = (<>{kicker(t("s1.kicker"))}{big(t("s1.played", { games: num(p.totals.games) }))}
        {sub(t("s1.record", { wins: num(p.totals.wins), losses: num(p.totals.losses), draws: num(p.totals.draws) }))}
        {sub(t("s1.winPct", { pct }))}</>);
      break;
    }
    case 2:
      body = (<>{kicker(t("s2.kicker"))}
        {p.peak && big(t("s2.peak", { rating: num(p.peak.rating) }))}
        {p.peak && sub(t("s2.where", { timeClass: t(`timeClass.${p.peak.timeClass}`), date: formatIsoDate(p.peak.date, locale) }))}
        {p.streak > 0 && sub(t("s2.streak", { streak: num(p.streak) }))}</>);
      break;
    case 3:
      body = (<>{kicker(t("s3.kicker"))}
        {(["white", "black"] as const).map((c) => {
          const o = p.openings[c];
          return o && o.games >= 5 ? (
            <div key={c} style={{ marginTop: 56 }}>
              <p style={{ fontSize: 44, fontWeight: 600 }}>{t(`s3.${c}`)}</p>
              <h2 style={{ fontSize: 88, fontWeight: 900, lineHeight: 1.1, overflowWrap: "anywhere" }}>{o.name}</h2>
              <p style={{ fontSize: 48, fontWeight: 600 }}>{t("s3.stats", { games: num(o.games), pct: Math.round(o.winPct) })}</p>
            </div>
          ) : null;
        })}</>);
      break;
    case 4:
      body = p.clock ? (<>{kicker(t("s4.kicker"))}{big(t(`s4.band.${p.clock.band}`))}
        {sub(t("s4.afterMidnight", { pct: p.clock.afterMidnightPct }))}
        {sub(t("s4.bestHour", { hour: `${p.clock.bestHour}:00` }))}</>) : null;
      break;
    case 5:
      body = p.bestWin ? (<>{kicker(t("s5.kicker"))}
        {big(p.bestWin.ratingGap > 0
          ? t("s5.withGap", { opponent: p.bestWin.opponent, rating: num(p.bestWin.opponentRating), gap: num(p.bestWin.ratingGap) })
          : t("s5.plain", { opponent: p.bestWin.opponent, rating: num(p.bestWin.opponentRating) }))}</>) : null;
      break;
    case 6:
      body = p.nemesis ? (<>{kicker(t("s6.kicker"))}
        {big(t("s6.line", { opponent: p.nemesis.opponent, losses: num(p.nemesis.losses) }))}{sub(t("s6.sub"))}</>) : null;
      break;
    case 7: {
      const m = p.move;
      body = (<>{kicker(m?.kind === "brilliant" ? t("s7.brilliantKicker") : t("s7.kicker"))}
        {big(m ? t("s7.line", { san: m.san, opponent: m.opponent })
          : p.bestWin ? t("s7.bestWinLine", { opponent: p.bestWin.opponent }) : t("s7.none"))}</>);
      break;
    }
    case 8:
      body = p.persona ? (<>{kicker(t("s8.kicker"))}{big(t(`persona.title.${p.persona.band}_${p.persona.style}`))}
        {sub(t("s8.playsLike", { champion: CHAMPION[p.persona.style] }))}{sub(t(`persona.slogan.${p.persona.style}`))}</>) : null;
      break;
    default:
      body = (<>{kicker(t("s9.kicker"))}{big(t("s9.headline"))}</>);
  }

  return (
    <div
      ref={ref}
      data-slide={slide}
      style={{
        width: CARD_W, height: CARD_H, boxSizing: "border-box", padding: 96,
        backgroundColor: CARD_COLORS[slide] ?? CARD_COLORS[9], color: INK,
        display: "flex", flexDirection: "column", justifyContent: "space-between",
        fontFamily: "var(--font-body), var(--font-noto-deva, 'Noto Sans Devanagari'), var(--font-noto-guj, 'Noto Sans Gujarati'), system-ui, -apple-system, sans-serif",
      }}
    >
      <p style={{ fontSize: 48, fontWeight: 800 }}>ChessInt Wrapped {p.year}</p>
      <div>{body}</div>
      <div style={{ fontSize: 44, fontWeight: 700 }}>
        <p>chessmaster.cyou/wrapped</p>
        <p>@vaani.checkmate</p>
      </div>
    </div>
  );
});

export default Card;
