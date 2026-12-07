"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import TeachingBoard from "@/components/TeachingBoard";
import { pieceMoves, singlePieceFen, type PieceType } from "@/lib/teaching";

type PieceDef = {
  t: PieceType;
  char: string;
  name: string;
  home: string;
};

const PIECES: PieceDef[] = [
  { t: "k", char: "K", name: "king", home: "d4" },
  { t: "q", char: "Q", name: "queen", home: "d4" },
  { t: "r", char: "R", name: "rook", home: "d4" },
  { t: "b", char: "B", name: "bishop", home: "d4" },
  { t: "n", char: "N", name: "knight", home: "d4" },
  { t: "p", char: "P", name: "pawn", home: "d2" },
];

export default function PieceMovesLesson() {
  const t = useTranslations("pieceMovesLesson");
  const [idx, setIdx] = useState(2); // rook — simplest to read first
  const [square, setSquare] = useState(PIECES[2].home);

  const piece = PIECES[idx];
  const fen = singlePieceFen(piece.char, square);
  const { dots, rings } = pieceMoves(piece.t, square, "w");

  function select(i: number) {
    setIdx(i);
    setSquare(PIECES[i].home);
  }

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="flex flex-wrap justify-center gap-2">
        {PIECES.map((p, i) => (
          <button
            key={p.t}
            type="button"
            onClick={() => select(i)}
            className={`rounded-lg border px-3.5 py-2 text-sm font-medium btn-press transition-colors ${
              i === idx
                ? "border-accent-500/40 bg-accent-500/15 text-accent-300"
                : "border-white/10 bg-ink-800 text-gray-300 hover:border-white/20 hover:text-white"
            }`}
          >
            {t(`${p.name}Label` as const)}
          </button>
        ))}
      </div>

      <TeachingBoard
        position={fen}
        dots={dots}
        rings={rings}
        allowDragging
        onPieceDrop={(_from, to) => {
          setSquare(to);
          return true;
        }}
        controls={["flip", "coords"]}
        caption={
          <>
            {t(`${piece.name}Caption` as const)}
            <span className="mt-1 block text-gray-500">
              {t("dragHint", { piece: t(`${piece.name}Label` as const).toLowerCase() })}
            </span>
          </>
        }
      />
    </div>
  );
}
