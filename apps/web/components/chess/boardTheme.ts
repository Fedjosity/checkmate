/**
 * Single source of truth for CheckMate's "Grandmaster Noir" chessboard theme.
 * Pure TS module (zero react-chessboard import) so next/dynamic code-splitting stays intact.
 */
export const CHECKMATE_BOARD_THEME = {
  darkSquare: "#2B3345",
  lightSquare: "#D8CFBC",
  canvasBg: "#0B0D11",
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
