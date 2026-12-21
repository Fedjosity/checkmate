"use client";

import React from "react";
import { Chessboard } from "react-chessboard";
import { cn } from "@/lib/utils/cn";

/**
 * Single source of truth for CheckMate's "Grandmaster Noir" chessboard theme.
 * Matches board-hero-preview.jpg and the Stitch design system:
 * - Obsidian Slate dark squares (#2B3345)
 * - Warm Champagne Ivory light squares (#D8CFBC)
 * - Antique Gold (#C9A84C) reserved strictly for trim, active moves, and legal-move cues
 */
export const CHECKMATE_BOARD_THEME = {
  darkSquare: "#2B3345",
  lightSquare: "#D8CFBC",
  canvasBg: "#0D1017",
  frameGradient: "linear-gradient(135deg, rgba(229, 199, 107, 0.45), rgba(201, 168, 76, 0.25), rgba(125, 101, 48, 0.4))",
  frameGlow: "0 18px 50px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(201, 168, 76, 0.25)",
  lastMoveOverlay: "rgba(201, 168, 76, 0.38)",
  selectedSquareOverlay: "rgba(229, 199, 107, 0.32)",
  legalMoveDot: "radial-gradient(circle, rgba(201, 168, 76, 0.65) 22%, transparent 24%)",
  legalCaptureRing:
    "radial-gradient(circle, transparent 62%, rgba(201, 168, 76, 0.72) 64%, rgba(201, 168, 76, 0.72) 76%, transparent 78%)",
} as const;

export const BOARD_HIGHLIGHT_STYLES = {
  lastMove: {
    backgroundColor: CHECKMATE_BOARD_THEME.lastMoveOverlay,
    boxShadow: "inset 0 0 0 1px rgba(229, 199, 107, 0.45)",
  },
  selected: {
    backgroundColor: CHECKMATE_BOARD_THEME.selectedSquareOverlay,
  },
  legalMove: {
    background: CHECKMATE_BOARD_THEME.legalMoveDot,
    borderRadius: "50%",
  },
  legalCapture: {
    background: CHECKMATE_BOARD_THEME.legalCaptureRing,
    borderRadius: "50%",
  },
} as const;

type PublicChessboardProps = React.ComponentProps<typeof Chessboard>;

interface CheckMateBoardProps
  extends Omit<
    PublicChessboardProps,
    "customDarkSquareStyle" | "customLightSquareStyle" | "customBoardStyle" | "boardWidth" | "ref"
  > {
  boardWidthPx?: number;
  containerClassName?: string;
}

export function CheckMateBoard({
  boardWidthPx,
  containerClassName,
  showBoardNotation = true,
  animationDuration = 180,
  ...chessboardProps
}: CheckMateBoardProps) {
  const safeBoardWidth =
    typeof boardWidthPx === "number" && Number.isFinite(boardWidthPx) && boardWidthPx > 0
      ? Math.max(200, Math.round(boardWidthPx))
      : undefined;

  return (
    <div
      className={cn("relative overflow-hidden rounded-md p-[3px]", containerClassName)}
      style={{
        width: safeBoardWidth ? safeBoardWidth + 6 : "100%",
        height: safeBoardWidth ? safeBoardWidth + 6 : undefined,
        backgroundImage: CHECKMATE_BOARD_THEME.frameGradient,
        boxShadow: CHECKMATE_BOARD_THEME.frameGlow,
      }}
    >
      <div
        className="relative w-full h-full overflow-hidden rounded-[3px]"
        style={{ backgroundColor: CHECKMATE_BOARD_THEME.canvasBg }}
      >
        <Chessboard
          {...chessboardProps}
          boardWidth={safeBoardWidth}
          customDarkSquareStyle={{ backgroundColor: CHECKMATE_BOARD_THEME.darkSquare }}
          customLightSquareStyle={{ backgroundColor: CHECKMATE_BOARD_THEME.lightSquare }}
          customBoardStyle={{
            borderRadius: "3px",
          }}
          showBoardNotation={showBoardNotation}
          animationDuration={animationDuration}
        />
      </div>
    </div>
  );
}
