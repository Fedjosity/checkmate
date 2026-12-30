"use client";

import React, { useEffect, useRef } from "react";
import { Chessboard, type ChessboardOptions } from "react-chessboard";
import { cn } from "@/lib/utils/cn";
import { CHECKMATE_BOARD_THEME, BOARD_HIGHLIGHT_STYLES } from "./boardTheme";

export { CHECKMATE_BOARD_THEME, BOARD_HIGHLIGHT_STYLES };

const STARTING_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export interface CheckMateBoardProps {
  id?: string;
  position?: string;
  boardOrientation?: "white" | "black";
  arePiecesDraggable?: boolean;
  isDraggablePiece?: (args: { piece: string; sourceSquare: string }) => boolean;
  onPieceDrop?: (sourceSquare: string, targetSquare: string, piece: string) => boolean;
  onSquareClick?: (square: string) => void;
  onPieceDragBegin?: (piece: string, sourceSquare: string) => void;
  onPieceDragEnd?: () => void;
  customSquareStyles?: Record<string, React.CSSProperties>;
  showBoardNotation?: boolean;
  animationDuration?: number;
  allowDrawingArrows?: boolean;
  boardWidthPx?: number;
  containerClassName?: string;
}

export function CheckMateBoard({
  id = "checkmate-board",
  position = STARTING_FEN,
  boardOrientation = "white",
  arePiecesDraggable = true,
  isDraggablePiece,
  onPieceDrop,
  onSquareClick,
  onPieceDragBegin,
  onPieceDragEnd,
  customSquareStyles,
  showBoardNotation = true,
  animationDuration = 180,
  allowDrawingArrows,
  boardWidthPx,
  containerClassName,
}: CheckMateBoardProps) {
  const explicitWidth =
    typeof boardWidthPx === "number" && Number.isFinite(boardWidthPx) && boardWidthPx > 0
      ? Math.max(200, Math.round(boardWidthPx))
      : undefined;

  // react-chessboard@5 memoizes handleDragStart on [currentPosition] only, so we
  // read the latest drag callback from a ref to avoid stale closures on Move 1.
  const onPieceDragBeginRef = useRef(onPieceDragBegin);
  useEffect(() => {
    onPieceDragBeginRef.current = onPieceDragBegin;
  }, [onPieceDragBegin]);

  const normalizedPosition = !position || position === "start" ? STARTING_FEN : position;

  const options: ChessboardOptions = {
    id,
    position: normalizedPosition,
    boardOrientation,
    allowDragging: arePiecesDraggable,
    allowDrawingArrows: allowDrawingArrows ?? arePiecesDraggable,
    showNotation: showBoardNotation,
    animationDurationInMs: animationDuration,
    squareStyles: customSquareStyles,
    darkSquareStyle: { backgroundColor: CHECKMATE_BOARD_THEME.darkSquare },
    lightSquareStyle: { backgroundColor: CHECKMATE_BOARD_THEME.lightSquare },
    darkSquareNotationStyle: { color: CHECKMATE_BOARD_THEME.lightSquare },
    lightSquareNotationStyle: { color: CHECKMATE_BOARD_THEME.darkSquare },
    canDragPiece: isDraggablePiece
      ? ({ piece, square }) =>
          isDraggablePiece({
            piece: piece.pieceType,
            sourceSquare: square ?? "",
          })
      : undefined,
    onPieceDrop: onPieceDrop
      ? ({ sourceSquare, targetSquare, piece }) => {
          if (!targetSquare) {
            onPieceDragEnd?.();
            return false;
          }
          const moved = onPieceDrop(sourceSquare, targetSquare, piece.pieceType);
          if (!moved) {
            onPieceDragEnd?.();
          }
          return moved;
        }
      : undefined,
    onSquareClick: onSquareClick ? ({ square }) => onSquareClick(square) : undefined,
    onPieceDrag: onPieceDragBegin
      ? ({ piece, square }) => {
          if (square) {
            onPieceDragBeginRef.current?.(piece.pieceType, square);
          }
        }
      : undefined,
    onPieceDragCancel: onPieceDragEnd,
  };

  return (
    <div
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
      <Chessboard options={options} />
    </div>
  );
}
