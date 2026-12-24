"use client";

import React from "react";
import { Chessboard } from "react-chessboard";
import { cn } from "@/lib/utils/cn";
import { CHECKMATE_BOARD_THEME, BOARD_HIGHLIGHT_STYLES } from "./boardTheme";

export { CHECKMATE_BOARD_THEME, BOARD_HIGHLIGHT_STYLES };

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
      className={cn("relative overflow-hidden rounded-[4px]", containerClassName)}
      style={{
        width: safeBoardWidth ?? "100%",
        height: safeBoardWidth ?? undefined,
        backgroundColor: CHECKMATE_BOARD_THEME.canvasBg,
      }}
    >
      <Chessboard
        {...chessboardProps}
        boardWidth={safeBoardWidth}
        customDarkSquareStyle={{ backgroundColor: CHECKMATE_BOARD_THEME.darkSquare }}
        customLightSquareStyle={{ backgroundColor: CHECKMATE_BOARD_THEME.lightSquare }}
        customBoardStyle={{
          borderRadius: "4px",
        }}
        showBoardNotation={showBoardNotation}
        animationDuration={animationDuration}
      />
    </div>
  );
}
