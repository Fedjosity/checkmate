"use client";

import dynamic from "next/dynamic";
import { BOARD_HIGHLIGHT_STYLES } from "./boardTheme";

const CheckMateBoard = dynamic(
  () => import("./CheckMateBoard").then((mod) => mod.CheckMateBoard),
  {
    ssr: false,
    loading: () => (
      <div className="w-full aspect-square rounded-[4px] bg-[#1E222B] animate-pulse" />
    ),
  }
);

const HERO_PREVIEW_FEN =
  "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3";

interface DecorativeBoardProps {
  boardOrientation?: "white" | "black";
}

export function DecorativeBoard({ boardOrientation = "white" }: DecorativeBoardProps) {
  return (
    <div className="w-full max-w-[580px] aspect-square">
      <CheckMateBoard
        id="checkmate-hero-board"
        position={HERO_PREVIEW_FEN}
        boardOrientation={boardOrientation}
        arePiecesDraggable={false}
        showBoardNotation={true}
        customSquareStyles={{
          e2: BOARD_HIGHLIGHT_STYLES.lastMove,
          e4: BOARD_HIGHLIGHT_STYLES.lastMove,
        }}
      />
    </div>
  );
}
