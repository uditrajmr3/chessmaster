"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Eye, EyeOff } from "lucide-react";
import TeachingBoard, { ControlBtn } from "@/components/TeachingBoard";
import { START_FEN, EMPTY_FEN, freeMove } from "@/lib/teaching";

export default function BoardSetupLesson() {
  const t = useTranslations("boardSetupLesson");
  const [fen, setFen] = useState(START_FEN);
  const [showPieces, setShowPieces] = useState(true);

  return (
    <TeachingBoard
      position={showPieces ? fen : EMPTY_FEN}
      allowDragging={showPieces}
      onPieceDrop={(from, to) => {
        setFen((f) => freeMove(f, from, to));
        return true;
      }}
      onReset={() => {
        setFen(START_FEN);
        setShowPieces(true);
      }}
      controls={["flip", "turn", "coords", "reset"]}
      caption={t("caption")}
      footer={
        <ControlBtn
          icon={showPieces ? EyeOff : Eye}
          label={showPieces ? t("hidePieces") : t("showPieces")}
          active={!showPieces}
          onClick={() => setShowPieces((s) => !s)}
        />
      }
    />
  );
}
