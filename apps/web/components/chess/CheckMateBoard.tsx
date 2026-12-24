"use client";

import React, { useEffect, useRef, useState } from "react";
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
  const containerRef = useRef<HTMLDivElement>(null);
  const [measuredWidth, setMeasuredWidth] = useState<number>(480);

  const explicitWidth =
    typeof boardWidthPx === "number" && Number.isFinite(boardWidthPx) && boardWidthPx > 0
      ? Math.max(200, Math.round(boardWidthPx))
      : undefined;

  useEffect(() => {
    if (explicitWidth !== undefined) return;
    const el = containerRef.current;
    if (!el) return;

    const update = (width?: number) => {
      const next = Math.floor(width ?? el.clientWidth);
      if (next >= 200) {
        setMeasuredWidth(next);
      }
    };

    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      update(entries[0]?.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [explicitWidth]);

  const safeBoardWidth = explicitWidth ?? measuredWidth;

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative overflow-hidden rounded-[4px]",
        explicitWidth === undefined && "aspect-square",
        containerClassName
      )}
      style={{
        width: explicitWidth ?? "100%",
        height: explicitWidth ?? undefined,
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
