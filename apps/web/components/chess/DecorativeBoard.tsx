"use client";

import dynamic from "next/dynamic";
import { BOARD_HIGHLIGHT_STYLES } from "./CheckMateBoard";

const CheckMateBoard = dynamic(
  () => import("./CheckMateBoard").then((mod) => mod.CheckMateBoard),
  {
    ssr: false,
    loading: () => (
      <div className="w-full aspect-square rounded-md bg-[#141923] border border-[#C9A84C]/25 animate-pulse" />
    ),
  }
);

const HERO_PREVIEW_FEN = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3";

export function DecorativeBoard() {
  return (
    <div className="w-full max-w-[580px] aspect-square">
      <CheckMateBoard
        id="checkmate-hero-board"
        position={HERO_PREVIEW_FEN}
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
