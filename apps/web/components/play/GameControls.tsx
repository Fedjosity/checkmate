"use client";

type GameStatus = "connecting" | "waiting" | "active" | "completed" | "error";

interface GameControlsProps {
  onResign: () => void;
  onOfferDraw: () => void;
  status: GameStatus;
}

export function GameControls({ onResign, onOfferDraw, status }: GameControlsProps) {
  if (status !== "active") return null;

  return (
    <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-[#1E2534]">
      <button
        type="button"
        onClick={onOfferDraw}
        className="min-h-[44px] px-3 rounded bg-surface border border-[#1E2534] text-text-primary hover:border-gold/50 font-headline-md text-xs font-bold shadow-[0_2px_0_#07090D] active:translate-y-[1px] transition-all"
      >
        Offer Draw
      </button>
      <button
        type="button"
        onClick={onResign}
        className="min-h-[44px] px-3 rounded bg-red-950/30 border border-red-500/40 text-red-400 hover:bg-red-950/55 font-headline-md text-xs font-bold shadow-[0_2px_0_#07090D] active:translate-y-[1px] transition-all"
      >
        Resign
      </button>
    </div>
  );
}
