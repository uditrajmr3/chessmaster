"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Chess } from "chess.js";
import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import TeachingBoard from "@/components/TeachingBoard";

type Ply = { from: string; to: string; promotion?: "q" };
type Demo = { key: string; start: string; plies: Ply[] };

const DEMOS: Demo[] = [
  {
    key: "castling",
    start: "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
    plies: [
      { from: "e1", to: "g1" },
    ],
  },
  {
    key: "enpassant",
    start: "rnbqkbnr/ppppp1pp/8/4Pp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3",
    plies: [
      { from: "e5", to: "f6" },
    ],
  },
  {
    key: "promotion",
    start: "4k3/P7/8/8/8/8/8/4K3 w - - 0 1",
    plies: [
      { from: "a7", to: "a8", promotion: "q" },
    ],
  },
];

export default function SpecialMovesLesson() {
  const t = useTranslations("specialMovesLesson");
  const [demoKey, setDemoKey] = useState(DEMOS[0].key);
  const [step, setStep] = useState(0);

  const demo = DEMOS.find((d) => d.key === demoKey)!;

  const game = new Chess(demo.start);
  let caption = t(`${demo.key}Intro` as const);
  let last: { from: string; to: string } | null = null;
  for (let i = 0; i < step; i++) {
    const p = demo.plies[i];
    try {
      game.move({ from: p.from, to: p.to, promotion: p.promotion });
    } catch {
      break;
    }
    if (i === step - 1) {
      caption = t(`${demo.key}Caption` as const);
      last = { from: p.from, to: p.to };
    }
  }

  const styles: Record<string, React.CSSProperties> = {};
  if (last) {
    styles[last.from] = { backgroundColor: "rgba(255,213,79,0.42)" };
    styles[last.to] = { backgroundColor: "rgba(255,213,79,0.55)" };
  }

  const atEnd = step >= demo.plies.length;

  function choose(key: string) {
    setDemoKey(key);
    setStep(0);
  }

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="flex flex-wrap justify-center gap-2">
        {DEMOS.map((d) => (
          <button
            key={d.key}
            type="button"
            onClick={() => choose(d.key)}
            className={`rounded-lg border px-4 py-2 text-sm font-medium btn-press transition-colors ${
              d.key === demoKey
                ? "border-accent-500/40 bg-accent-500/15 text-accent-300"
                : "border-white/10 bg-ink-800 text-gray-300 hover:border-white/20 hover:text-white"
            }`}
          >
            {t(`${d.key}Label` as const)}
          </button>
        ))}
      </div>

      <TeachingBoard
        position={game.fen()}
        squareStyles={styles}
        controls={["flip", "coords"]}
        caption={caption}
        footer={
          <>
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={step === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-ink-800 px-3 py-2 text-sm font-medium text-gray-300 btn-press transition-colors hover:border-white/20 hover:text-white disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" /> {t("back")}
            </button>
            {atEnd ? (
              <button
                type="button"
                onClick={() => setStep(0)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-ink-800 px-3 py-2 text-sm font-medium text-gray-300 btn-press transition-colors hover:border-white/20 hover:text-white"
              >
                <RotateCcw className="h-4 w-4" /> {t("replay")}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(demo.plies.length, s + 1))}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent-500 px-4 py-2 text-sm font-semibold text-[#1a120c] btn-press hover:bg-accent-400"
              >
                {t("play")} <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </>
        }
      />
    </div>
  );
}
