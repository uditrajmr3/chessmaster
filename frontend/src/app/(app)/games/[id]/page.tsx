"use client";

import { Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { fmtDate } from "@/lib/format-date";
import Link from "next/link";
import { Chess } from "chess.js";
import { Chessboard } from "react-chessboard";
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { api } from "@/lib/api";
import type { GameDetail, MoveAnalysis } from "@/lib/types";
import { gameAccuracy } from "@/lib/accuracy";
import AccuracyBadge from "@/components/insight/AccuracyBadge";
import { EmptyState } from "@/components/ui/page-kit";
import Term from "@/components/Term";
import InstagramLink from "@/components/InstagramLink";
import PageAnswer from "@/components/insight/PageAnswer";
import ShowNumbers from "@/components/insight/ShowNumbers";
import MistakeCard, { safeVerdict, useVerdictText } from "@/components/insight/MistakeCard";
import { MOTIF_ID } from "@/lib/verdict";
import { ERROR_LABELS, labelMoves, moverCpl, type Label } from "@/lib/moveLabel";
import type { ReviewLabel } from "@/lib/greatMoves";
import { useGreatMoves } from "@/lib/useGreatMoves";
import { useOpeningBook, withBook } from "@/lib/openingBook";
import { useReviewEngine, type ReviewEngine } from "@/lib/reviewEngine";
import MoveBadge from "@/components/insight/MoveBadge";
import {
  CHIP_GROUPS,
  fullMoveNumber,
  groupChipCounts,
  keyMoments,
  keyStep, parseMoveParam,
  toMistakeInput,
  turningPoint,
  type ChipGroup,
  type KeyMoment,
} from "@/lib/gameReview";
import {
  ArrowLeft,
  Swords,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronDown,
} from "lucide-react";
import { darkSquareStyle, lightSquareStyle } from "@/lib/boardTheme";

// chess.com-style move classifications; labels come from lib/moveLabel.
// "book" comes from lib/openingBook, "great" is filled in later by lib/useGreatMoves.

const CLASS_META: Record<
  string,
  { symbol: string; color: string; chip: string }
> = {
  brilliant: { symbol: "!!", color: "text-cyan-300", chip: "bg-cyan-400/15 text-cyan-300" },
  great: { symbol: "!", color: "text-blue-300", chip: "bg-blue-400/15 text-blue-300" },
  best: { symbol: "★", color: "text-green-400", chip: "bg-green-400/15 text-green-400" },
  excellent: { symbol: "", color: "text-emerald-300", chip: "bg-emerald-400/12 text-emerald-300" },
  good: { symbol: "", color: "text-gray-300", chip: "bg-white/10 text-gray-300" },
  book: { symbol: "", color: "text-amber-300/80", chip: "bg-amber-400/10 text-amber-300/80" },
  inaccuracy: { symbol: "?!", color: "text-yellow-400", chip: "bg-yellow-400/15 text-yellow-400" },
  miss: { symbol: "✗", color: "text-rose-400", chip: "bg-rose-400/15 text-rose-400" },
  mistake: { symbol: "?", color: "text-orange-400", chip: "bg-orange-400/15 text-orange-400" },
  blunder: { symbol: "??", color: "text-red-400", chip: "bg-red-400/15 text-red-400" },
};

function involvesMate(m: MoveAnalysis): boolean {
  return (
    (m.eval_before !== null && Math.abs(m.eval_before) >= 9000) ||
    (m.eval_after !== null && Math.abs(m.eval_after) >= 9000)
  );
}

function evalToStr(cp: number | null): string {
  if (cp === null) return "?";
  if (cp >= 9000) return "+M";
  if (cp <= -9000) return "−M";
  const v = cp / 100;
  return (v > 0 ? "+" : "") + v.toFixed(2);
}

function phaseGrade(cpl: number | null): { key: "excellent" | "good" | "ok" | "shaky" | null; color: string } {
  if (cpl === null) return { key: null, color: "text-white/40" };
  if (cpl <= 30) return { key: "excellent", color: "text-green-400" };
  if (cpl <= 70) return { key: "good", color: "text-green-300" };
  if (cpl <= 130) return { key: "ok", color: "text-yellow-400" };
  return { key: "shaky", color: "text-red-400" };
}

interface SideSummary {
  n: number;
  accuracy: number | null;
  counts: Record<string, number>;
  phaseCpl: Record<string, number | null>;
}

function summarize(rows: { move: MoveAnalysis; label: ReviewLabel }[]): SideSummary {
  const moves = rows.map((r) => r.move);
  const counts: Record<string, number> = {};
  const phases: Record<string, { sum: number; n: number }> = {};
  for (const { move: m, label } of rows) {
    if (label) counts[label] = (counts[label] || 0) + 1;
    // From the evals: opponent rows always store a centipawn_loss of 0.
    const cpl = moverCpl(m);
    if (cpl === null) continue;
    const p = m.game_phase || "middlegame";
    phases[p] = phases[p] || { sum: 0, n: 0 };
    phases[p].sum += cpl;
    phases[p].n += 1;
  }
  const phaseCpl: Record<string, number | null> = {};
  for (const p of ["opening", "middlegame", "endgame"]) {
    phaseCpl[p] = phases[p]?.n ? phases[p].sum / phases[p].n : null;
  }
  return {
    n: moves.length,
    accuracy: gameAccuracy(
      // Evals are player-POV; negate for the opponent's moves so the shared
      // helper scores them from the mover's side (same result as the old loop).
      moves.map((m) => ({
        eval_before: m.is_player_move || m.eval_before === null ? m.eval_before : -m.eval_before,
        eval_after: m.is_player_move || m.eval_after === null ? m.eval_after : -m.eval_after,
        is_player_move: true,
      })),
    ),
    counts,
    phaseCpl,
  };
}

export default function GameReviewPageWrapper() {
  // useSearchParams (?move=N) needs a Suspense boundary under the app router.
  return (
    <Suspense fallback={<GameReviewSkeleton />}>
      <GameReviewPage />
    </Suspense>
  );
}

function GameReviewPage() {
  const t = useTranslations("gameDetail");
  const locale = useLocale();
  const params = useParams();
  const searchParams = useSearchParams();
  const moveParam = searchParams.get("move");
  const boardRef = useRef<HTMLDivElement>(null);
  const [game, setGame] = useState<GameDetail | null>(null);
  const [ply, setPly] = useState(0);
  // The board takes a deferred ply. Fed the live one, fast stepping chains its per-piece
  // effects into one synchronous cascade and React gives up (error 185).
  const boardPly = useDeferredValue(ply);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadGame();
  }, [params.id]);

  async function loadGame() {
    try {
      const data = await api.getGame(params.id as string);
      setGame(data);
    } catch {
      // handled by !game state
    }
    setLoading(false);
  }

  // Replay the PGN into a per-ply list of positions (works for analyzed AND
  // unanalyzed games), so the board can step through the whole game.
  const plies = useMemo(() => {
    const out: { fen: string; uci: string; san: string }[] = [];
    try {
      const loaded = new Chess();
      loaded.loadPgn(game!.pgn);
      const startFen = (loaded.header() as Record<string, string>)["FEN"];
      const replay = startFen ? new Chess(startFen) : new Chess();
      out.push({ fen: replay.fen(), uci: "", san: "" });
      for (const mv of loaded.history({ verbose: true })) {
        replay.move(mv.san);
        out.push({ fen: replay.fen(), uci: mv.lan, san: mv.san });
      }
    } catch {
      out.push({ fen: new Chess().fen(), uci: "", san: "" });
    }
    return out;
  }, [game]);

  const totalPlies = plies.length - 1;
  const isAnalyzed = !!game && game.moves.length > 0;

  // Labelled once for the whole game: several rules look at neighbouring moves.
  const engineLabels = useMemo(() => (game ? labelMoves(game.moves) : []), [game]);
  // Known opening moves are "book", so they are never great candidates.
  const book = useOpeningBook();
  // One engine for every "try it" card on the page.
  const reviewEngine = useReviewEngine();
  const baseLabels = useMemo(
    () => withBook(engineLabels, game?.moves ?? [], book),
    [game, book, engineLabels],
  );
  // Some "best" moves turn into "great" once the in-browser search finishes. It waits
  // for the book to load or fail, so it does not start twice.
  const labels = useGreatMoves(game, baseLabels, book !== undefined);

  const summary = useMemo(() => {
    if (!game || !isAnalyzed) return null;
    const rows = game.moves.map((move, i) => ({ move, label: labels[i] }));
    return {
      you: summarize(rows.filter((r) => r.move.is_player_move)),
      opp: summarize(rows.filter((r) => !r.move.is_player_move)),
    };
  }, [game, isAnalyzed, labels]);

  const go = useCallback(
    (p: number) => setPly(Math.max(0, Math.min(totalPlies, p))),
    [totalPlies]
  );

  // ?move=N: open the board at that ply (1-based over all plies; see lib/gameReview).
  useEffect(() => {
    if (!game) return;
    const target = parseMoveParam(moveParam, totalPlies);
    if (target !== null) setPly(target);
  }, [game, moveParam, totalPlies]);

  const turning = useMemo(() => (game && isAnalyzed ? turningPoint(game.moves) : null), [game, isAnalyzed]);
  const moments = useMemo(
    () => (game && isAnalyzed ? keyMoments(game.moves, game.player_color, game.id) : []),
    [game, isAnalyzed],
  );

  // "See it on the board": jump to the ply and bring the board into view.
  const seeOnBoard = useCallback(
    (p: number) => {
      go(p);
      boardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [go],
  );

  // Keyboard navigation through the game.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const step = keyStep(e);
      if (step === "prev") { e.preventDefault(); setPly((p) => Math.max(0, p - 1)); }
      else if (step === "next") { e.preventDefault(); setPly((p) => Math.min(totalPlies, p + 1)); }
      else if (step === "start") setPly(0);
      else if (step === "end") setPly(totalPlies);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [totalPlies]);

  if (loading) return <GameReviewSkeleton />;
  if (!game)
    return (
      <div className="space-y-6">
        <BackLink label={t("back")} />
        <EmptyState
          icon={Swords}
          title={t("notFound.title")}
          description={t("notFound.desc")}
          action={
            <Link href="/games" className="inline-flex items-center gap-2 bg-accent-600 hover:bg-accent-500 text-white font-medium rounded-lg btn-press px-4 py-2 text-sm">
              {t("notFound.cta")}
            </Link>
          }
        />
      </div>
    );

  const boardPosition = plies[boardPly];
  const currentMove: MoveAnalysis | null = isAnalyzed && ply > 0 ? game.moves[ply - 1] ?? null : null;
  const orientation = game.player_color === "black" ? "black" : "white";

  const colorLabel = t(`color.${orientation}`);
  const resultKey = game.result === "win" || game.result === "loss" ? game.result : "draw";
  const resultLabel = t(`result.${resultKey}`);
  const resultSentence = t(`answer.${resultKey === "win" ? "won" : resultKey === "loss" ? "lost" : "drew"}`);
  let answerText: string;
  if (!isAnalyzed) answerText = `${resultSentence} ${t("notAnalyzed")}`;
  else if (!turning) answerText = `${resultSentence} ${t("cleanGame")}`;
  else {
    const n = fullMoveNumber(turning.ply);
    answerText = `${resultSentence} ${t(turning.winBefore >= 55 ? "turningPoint" : "turningPointOther", { n })}`;
  }
  const answerTone = !isAnalyzed ? "neutral" : resultKey === "win" ? "good" : resultKey === "loss" ? "bad" : "warn";

  const lastMoveStyles: Record<string, React.CSSProperties> = {};
  if (boardPosition.uci && boardPosition.uci.length >= 4) {
    lastMoveStyles[boardPosition.uci.slice(0, 2)] = { background: "rgba(223, 168, 104, 0.35)" };
    lastMoveStyles[boardPosition.uci.slice(2, 4)] = { background: "rgba(223, 168, 104, 0.48)" };
  }

  // Best move FROM the current position (the move analyzed at this ply). Shown
  // as a green arrow when the move actually played here wasn't the best.
  const nextMove: MoveAnalysis | null =
    isAnalyzed && boardPly < game.moves.length ? game.moves[boardPly] ?? null : null;
  const bestArrows =
    nextMove &&
    nextMove.best_move_uci &&
    nextMove.best_move_uci.length >= 4 &&
    nextMove.move_uci !== nextMove.best_move_uci
      ? [
          {
            startSquare: nextMove.best_move_uci.slice(0, 2),
            endSquare: nextMove.best_move_uci.slice(2, 4),
            color: "rgba(34,197,94,0.55)",
          },
        ]
      : [];

  // Build the move-pair rows (analyzed → with classification; else plain SAN).
  const rows: Array<{ n: number; white: number | null; black: number | null }> = [];
  for (let i = 1; i <= totalPlies; i += 2) {
    rows.push({ n: Math.floor((i - 1) / 2) + 1, white: i, black: i + 1 <= totalPlies ? i + 1 : null });
  }

  return (
    <div className="space-y-6">
      <BackLink label={t("back")} />

      <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-[1.75rem] font-bold tracking-tight text-white">{t("vs", { opponent: game.opponent_name })}</h1>
          <p className="mt-1 text-sm text-white/55">
            {fmtDate(game.played_at, locale) ?? ""} · {game.opening_name || game.opening_eco || t("unknownOpening")} · {game.time_class}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap shrink-0">
          <span className="text-xs uppercase tracking-wider text-white/45 font-medium">{colorLabel}</span>
          <ResultChip result={game.result} label={resultLabel} />
          <span className="text-white/55 font-mono text-sm">{game.player_rating || "–"} vs {game.opponent_rating || "–"}</span>
        </div>
      </header>

      <PageAnswer question={t("question")} answer={answerText} tone={answerTone} />

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Board + controls */}
        <div className="lg:col-span-3 space-y-3">
          <div ref={boardRef} className="surface-card p-3 sm:p-4 scroll-mt-4">
            <div className="relative isolate mx-auto w-full max-w-[560px]">
              <Chessboard
                options={{
                  position: boardPosition.fen,
                  allowDragging: false,
                  boardOrientation: orientation,
                  squareStyles: lastMoveStyles,
                  arrows: bestArrows,
                  showAnimations: true,
                  animationDurationInMs: 150,
                  boardStyle: { borderRadius: "12px", boxShadow: "0 8px 32px rgba(0,0,0,0.5)" },
                  darkSquareStyle,
                  lightSquareStyle,
                }}
              />
              {isAnalyzed && boardPly > 0 && (
                <MoveBadge
                  label={labels[boardPly - 1] ?? null}
                  symbol={CLASS_META[labels[boardPly - 1] ?? ""]?.symbol ?? ""}
                  square={boardPosition.uci.slice(2, 4)}
                  orientation={orientation}
                />
              )}
            </div>
            {/* Nav controls */}
            <div className="mt-3 flex items-center justify-center gap-2">
              <NavBtn onClick={() => go(0)} disabled={ply === 0} label={t("nav.start")}><ChevronsLeft className="h-4 w-4" /></NavBtn>
              <NavBtn onClick={() => go(ply - 1)} disabled={ply === 0} label={t("nav.previous")}><ChevronLeft className="h-4 w-4" /></NavBtn>
              <span className="px-3 text-sm font-mono text-white/60 tabular-nums">{ply} / {totalPlies}</span>
              <NavBtn onClick={() => go(ply + 1)} disabled={ply === totalPlies} label={t("nav.next")}><ChevronRight className="h-4 w-4" /></NavBtn>
              <NavBtn onClick={() => go(totalPlies)} disabled={ply === totalPlies} label={t("nav.end")}><ChevronsRight className="h-4 w-4" /></NavBtn>
            </div>
            <p className="mt-2 text-center text-[0.7rem] text-white/35">{t("nav.hint")}</p>
          </div>

          {/* Evaluation graph — scrub the game, click to jump */}
          {isAnalyzed && <EvalGraph moves={game.moves} ply={ply} onSeek={go} />}

          {/* Current move detail */}
          {currentMove && (
            <MoveDetail
              move={currentMove}
              label={labels[ply - 1] ?? null}
              prevLabel={labels[ply - 2] ?? null}
              input={currentMove.is_player_move ? toMistakeInput(game.moves, ply - 1, game.player_color, game.id) : null}
            />
          )}
        </div>

        {/* Right column: review summary + move list */}
        <div className="lg:col-span-2 space-y-6">
          {moments.length > 0 && <KeyMoments moments={moments} onSee={seeOnBoard} engine={reviewEngine} />}

          {isAnalyzed && summary ? (
            <ReviewSummary you={summary.you} opp={summary.opp} opponent={game.opponent_name} />
          ) : (
            <div className="surface-card p-5">
              <h2 className="text-base font-semibold text-white mb-1">{t("review.title")}</h2>
              <p className="text-sm text-white/55">{t("analyze")}</p>
            </div>
          )}

          {/* Move list */}
          <div className="surface-card overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/5">
              <h2 className="text-base font-semibold text-white">{t("moves.title")}</h2>
              <span className="text-xs text-white/45">{t("moves.count", { count: fullMoveNumber(totalPlies) })}</span>
            </div>
            <div className="max-h-[460px] overflow-y-auto divide-y divide-white/5">
              {rows.map((row) => (
                <div key={row.n} className="grid grid-cols-[2.5rem_1fr_1fr] items-stretch">
                  <div className="flex items-center justify-center text-xs text-white/40 font-mono">{row.n}.</div>
                  <PlyCell plyIdx={row.white} plies={plies} labels={labels} selected={ply} onSelect={go} />
                  <PlyCell plyIdx={row.black} plies={plies} labels={labels} selected={ply} onSelect={go} />
                </div>
              ))}
            </div>
          </div>

          <p className="text-xs text-white/45 px-1">
            {t.rich("instagramCta", {
              handle: (chunks) => (
                <InstagramLink placement="game_review" className="underline underline-offset-2 hover:text-white/70">
                  {chunks}
                </InstagramLink>
              ),
            })}
          </p>
        </div>
      </div>
    </div>
  );
}

function PlyCell({
  plyIdx, plies, labels, selected, onSelect,
}: {
  plyIdx: number | null;
  plies: { san: string }[];
  labels: ReviewLabel[];
  selected: number;
  onSelect: (p: number) => void;
}) {
  if (plyIdx === null) return <div className="py-0.5 pr-1" />;
  const san = plies[plyIdx]?.san ?? "";
  const cls = labels[plyIdx - 1] ?? null;
  const meta = cls ? CLASS_META[cls] : null;
  const isSel = selected === plyIdx;
  return (
    <div className="py-0.5 pr-1">
      <button
        onClick={() => onSelect(plyIdx)}
        className={`px-2 py-1 rounded-md text-left w-full font-mono text-sm transition-colors btn-press flex items-center gap-1 ${
          isSel ? "bg-accent-500/15 ring-1 ring-accent-500/30" : "hover:bg-white/5"
        } ${meta ? meta.color : "text-white/70"}`}
      >
        <span>{san}</span>
        {meta?.symbol && <span className="text-xs">{meta.symbol}</span>}
      </button>
    </div>
  );
}

function ReviewSummary({ you, opp, opponent }: { you: SideSummary; opp: SideSummary; opponent: string }) {
  const t = useTranslations("gameDetail");
  const tg = useTranslations("plain");
  const [showAll, setShowAll] = useState(false);
  const youGroups = groupChipCounts(you.counts);
  const oppGroups = groupChipCounts(opp.counts);
  const groupMeta: Record<ChipGroup, string> = {
    good: "text-green-400",
    slips: "text-yellow-400",
    big: "text-red-400",
  };
  const groupOrder: ChipGroup[] = ["good", "slips", "big"];
  const row = (label: string, color: string, a: number, b: number, key: string, small = false) => (
    <div key={key} className="grid grid-cols-[2rem_1fr_2rem] items-center text-sm">
      <span className={`text-right font-mono ${color}`}>{a}</span>
      <span className={`text-center ${small ? "text-xs" : "text-sm font-medium"} ${color}`}>{label}</span>
      <span className="text-left font-mono text-white/60">{b}</span>
    </div>
  );
  return (
    <div className="surface-card p-5 animate-fade-in-up">
      <h2 className="text-base font-semibold text-white mb-4">{t("review.title")}</h2>

      {/* Accuracy */}
      <div className="grid grid-cols-2 gap-3 mb-5">
        <AccuracyCard label={t("review.you")} accuracy={you.accuracy} highlight />
        <AccuracyCard label={opponent || t("review.opponent")} accuracy={opp.accuracy} />
      </div>

      {/* Classification groups: three headline groups, full ten-way on expand */}
      <div className="space-y-1.5 mb-2">
        {groupOrder.map((g) => row(t(`groups.${g}`), groupMeta[g], youGroups[g], oppGroups[g], g))}
      </div>
      <button
        type="button"
        aria-expanded={showAll}
        onClick={() => setShowAll((v) => !v)}
        className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-accent-300 hover:text-accent-200"
      >
        <ChevronDown className={`h-4 w-4 transition-transform ${showAll ? "rotate-180" : ""}`} aria-hidden="true" />
        {showAll ? t("groups.hideAll") : t("groups.showAll")}
      </button>
      {showAll && (
        <div className="space-y-1.5 mb-5">
          {(Object.keys(CHIP_GROUPS) as ChipGroup[]).flatMap((g) =>
            CHIP_GROUPS[g].map((c) =>
              row(t(`classes.${c}`), CLASS_META[c].color, you.counts[c] || 0, opp.counts[c] || 0, c, true),
            ),
          )}
        </div>
      )}

      {/* Phase grades: words first, the average loss lives under Show numbers */}
      <div className="border-t border-white/5 pt-4">
        <h3 className="text-xs uppercase tracking-wider text-white/45 font-medium mb-2">{t("phases.title")}</h3>
        <div className="grid grid-cols-3 gap-2">
          {["opening", "middlegame", "endgame"].map((p) => {
            const g = phaseGrade(you.phaseCpl[p]);
            return (
              <div key={p} className="rounded-lg bg-white/[0.03] px-3 py-2.5 text-center">
                <p className="text-[0.65rem] uppercase tracking-wider text-white/40">{tg(`phase.${p}`)}</p>
                <p className={`text-sm font-semibold mt-0.5 ${g.color}`}>{g.key ? tg(`grade.${g.key}`) : "—"}</p>
              </div>
            );
          })}
        </div>
        <ShowNumbers>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm text-white/75">
            {["opening", "middlegame", "endgame"].map((p) => (
              <div key={p} className="contents">
                <dt className="text-white/50">
                  {tg(`phase.${p}`)} · <Term id="cpl">{t("phases.avgLoss")}</Term>
                </dt>
                <dd className="font-mono">{you.phaseCpl[p] !== null ? you.phaseCpl[p]!.toFixed(0) : "—"}</dd>
              </div>
            ))}
          </dl>
        </ShowNumbers>
      </div>
    </div>
  );
}

function KeyMoments({
  moments,
  onSee,
  engine,
}: {
  moments: KeyMoment[];
  onSee: (ply: number) => void;
  engine: ReviewEngine;
}) {
  const t = useTranslations("gameDetail");
  return (
    <section aria-label={t("keyMoments")} className="space-y-3">
      <h2 className="text-base font-semibold text-white">{t("keyMoments")}</h2>
      {moments.map((m) => (
        <MistakeCard
          key={m.ply}
          compact
          hideGameLink
          engine={engine}
          mistake={m.mistake}
          context={
            <button
              type="button"
              onClick={() => onSee(m.ply)}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent-500 px-4 text-sm font-semibold text-white hover:bg-accent-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-300"
            >
              {t("seeOnBoard")}
            </button>
          }
        />
      ))}
    </section>
  );
}

function ResultChip({ result, label }: { result: string; label: string }) {
  const tone =
    result === "win"
      ? "bg-green-500/15 text-green-400"
      : result === "loss"
      ? "bg-red-500/15 text-red-400"
      : "bg-yellow-500/15 text-yellow-400";
  return <span className={`px-2.5 py-1 rounded-md text-xs font-semibold uppercase tracking-wide ${tone}`}>{label}</span>;
}

function AccuracyCard({ label, accuracy, highlight }: { label: string; accuracy: number | null; highlight?: boolean }) {
  return (
    <div className={`min-w-0 rounded-xl px-4 py-3 ${highlight ? "bg-accent-500/12 border border-accent-500/25" : "bg-white/[0.03] border border-white/5"}`}>
      <p className="text-xs text-white/50 truncate">{label}</p>
      <div className="mt-1">
        <AccuracyBadge value={accuracy} source={accuracy === null ? null : "chessint"} size="lg" />
      </div>
    </div>
  );
}

function EvalGraph({
  moves,
  ply,
  onSeek,
}: {
  moves: MoveAnalysis[];
  ply: number;
  onSeek: (p: number) => void;
}) {
  const t = useTranslations("gameDetail");
  const data = moves.map((m, i) => ({
    ply: i + 1,
    advantage: Math.max(-1000, Math.min(1000, m.eval_after ?? 0)) / 100,
  }));
  if (data.length === 0) return null;
  return (
    <div className="surface-card p-3">
      <div className="flex items-center justify-between px-1 pb-1.5">
        <span className="text-xs font-semibold text-white/70">{t("advantage.title")}</span>
        <span className="text-[0.65rem] text-white/35">{t("advantage.hint")}</span>
      </div>
      <ResponsiveContainer width="100%" height={110}>
        <AreaChart
          data={data}
          margin={{ top: 4, right: 6, bottom: 0, left: 6 }}
          onClick={(state) => {
            if (state && typeof state.activeTooltipIndex === "number") {
              onSeek(state.activeTooltipIndex + 1);
            }
          }}
        >
          <defs>
            <linearGradient id="evalFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#c2ad95" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#c2ad95" stopOpacity={0.04} />
            </linearGradient>
          </defs>
          <XAxis dataKey="ply" type="number" domain={[1, data.length]} hide />
          <YAxis domain={[-8, 8]} hide />
          <ReferenceLine y={0} stroke="#33495a" strokeWidth={1} />
          {ply > 0 && <ReferenceLine x={ply} stroke="#a78368" strokeWidth={1.5} />}
          <Area
            type="monotone"
            dataKey="advantage"
            stroke="#c2ad95"
            strokeWidth={1.5}
            fill="url(#evalFill)"
            isAnimationActive={false}
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function MoveDetail({
  move, label, prevLabel, input,
}: {
  move: MoveAnalysis;
  label: ReviewLabel;
  prevLabel: ReviewLabel;
  input: ReturnType<typeof toMistakeInput> | null;
}) {
  const t = useTranslations("gameDetail");
  const tm = useTranslations("mistakeCard");
  const tc = useTranslations("plain");
  const tmo = useTranslations("motif");
  const td = useTranslations("digest");
  const vText = useVerdictText();
  const meta = label ? CLASS_META[label] : null;
  const loss = move.is_player_move ? move.centipawn_loss : moverCpl(move);
  const mate = involvesMate(move);
  const v = useMemo(() => (input ? safeVerdict(input) : null), [input]);
  // Lead with the plain sentence; opponent moves have no player-POV verdict.
  const great = label === "great";
  const book = label === "book";
  const punished = !!move.is_player_move && label === "best" && ERROR_LABELS.includes(prevLabel as Label);
  const brilliant = !!move.is_player_move && label === "brilliant";
  const opponentKey =
    move.is_player_move ? "opponentMove"
    : label === "miss" ? "opponentMiss"
    : label === "mistake" ? "opponentMistake"
    : label === "blunder" ? "opponentBlunder"
    : "opponentMove";
  const headline = book
    ? t(move.is_player_move ? "moveDetail.book" : "moveDetail.opponentBook")
    : great
    ? t(move.is_player_move ? "moveDetail.great" : "moveDetail.opponentGreat")
    : punished
    ? t("moveDetail.punished")
    : brilliant ? td("bestMoment.brilliant", { move: move.move_san })
    : v ? vText(v.primaryKey, v.primaryParams) : t(`moveDetail.${opponentKey}`);
  const missed = (move.tactical_motifs ?? []).map((x) => {
    const id = MOTIF_ID[x];
    return { raw: x, name: id && tmo.has(`${id}.name`) ? tmo(`${id}.name`) : x.replace("_", " ") };
  });
  return (
    <div className="surface-card p-5 animate-fade-in">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <span className={`text-xl font-bold font-mono ${meta?.color ?? "text-white"}`}>{move.move_san}{meta?.symbol}</span>
        {meta && <span className={`text-xs px-2 py-0.5 rounded-md ${meta.chip}`}>{t(`classes.${label}`)}</span>}
        {v && v.isSlip && !book && (
          <span className="inline-flex items-center rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-xs text-white/80">
            {tc(`cost.${v.cost}`)}
          </span>
        )}
      </div>
      <p className="text-base font-semibold leading-snug text-white">{headline}</p>
      {!book && !great && !punished && !brilliant && v?.secondaryKey && <p className="mt-1 text-sm text-white/70">{vText(v.secondaryKey, v.secondaryParams)}</p>}
      {missed.length > 0 && (
        <div className="mt-3 flex items-center gap-2 flex-wrap">
          <span className="text-white/45 text-xs uppercase tracking-wider font-medium">{t("moveDetail.missedTactics")}</span>
          {missed.map((m) => (
            <span key={m.raw} className="px-2 py-0.5 bg-red-500/15 text-red-400 rounded-md text-xs capitalize">{m.name}</span>
          ))}
        </div>
      )}
      <ShowNumbers>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <Field label={tm("evalLabel")}>
            <span className="font-mono text-white/75">{evalToStr(move.eval_before)} → {evalToStr(move.eval_after)}</span>
          </Field>
          <Field label={<Term id="cpl">{tm("lossLabel")}</Term>}>
            <span className="font-mono">{mate ? t("moveDetail.mateSwing") : loss === null ? "—" : loss.toFixed(0)}</span>
          </Field>
          {move.best_move_san && move.best_move_san !== move.move_san && (
            <Field label={tm("best")}><span className="text-green-400 font-mono font-semibold">{move.best_move_san}</span></Field>
          )}
          <Field label={t("moveDetail.phase")}><span>{tc(`phase.${move.game_phase}`)}</span></Field>
        </div>
      </ShowNumbers>
    </div>
  );
}

function Field({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <span className="text-white/45 text-xs uppercase tracking-wider font-medium">{label}</span>
      <div className="mt-0.5">{children}</div>
    </div>
  );
}

function NavBtn({ onClick, disabled, label, children }: { onClick: () => void; disabled: boolean; label: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-white/70 hover:bg-white/5 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed btn-press"
    >
      {children}
    </button>
  );
}

function BackLink({ label }: { label: string }) {
  return (
    <Link href="/games" className="inline-flex items-center gap-1.5 text-sm text-white/55 hover:text-white transition-colors">
      <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
      {label}
    </Link>
  );
}

function GameReviewSkeleton() {
  return (
    <div className="space-y-6 animate-fade-in">
      <div className="skeleton h-4 w-28" />
      <div className="flex justify-between gap-3">
        <div className="space-y-2"><div className="skeleton h-7 w-48" /><div className="skeleton h-4 w-64" /></div>
        <div className="skeleton h-6 w-24" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 surface-card p-4"><div className="skeleton aspect-square w-full max-w-[560px] mx-auto rounded-xl" /></div>
        <div className="lg:col-span-2 surface-card p-5 space-y-3">{[...Array(6)].map((_, i) => <div key={i} className="skeleton h-8 w-full" />)}</div>
      </div>
    </div>
  );
}
