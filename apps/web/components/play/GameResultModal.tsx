"use client";

import { useEffect } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import CloseIcon from "@mui/icons-material/Close";
import { cn } from "@/lib/utils/cn";

export interface EloChangeSide {
  newElo?: number;
  eloChange?: number;
  rpChange?: number;
}

export interface EloChangesPayload {
  white?: EloChangeSide;
  black?: EloChangeSide;
}

interface GameResultModalProps {
  isOpen: boolean;
  result: "white" | "black" | "draw" | null;
  reason: string | null;
  playerColor: "white" | "black" | null;
  playerName: string;
  opponentName: string;
  payout: number;
  eloChanges: EloChangesPayload | null;
  onReviewBoard: () => void;
}

function formatUsd(crowns: number): string {
  return `$${(crowns / 100).toFixed(2)}`;
}

export function GameResultModal({
  isOpen,
  result,
  reason,
  playerColor,
  playerName,
  opponentName,
  payout,
  eloChanges,
  onReviewBoard,
}: GameResultModalProps) {
  const router = useRouter();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onReviewBoard();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onReviewBoard]);

  if (!isOpen || !result) return null;

  const isDraw = result === "draw";
  const isWin = !isDraw && Boolean(playerColor) && result === playerColor;

  const formattedReason = reason ? reason.replace(/_/g, " ") : "match complete";
  const headline = isWin
    ? "Victory!"
    : isDraw
    ? reason === "agreed"
      ? "Draw Agreed"
      : "Draw"
    : playerColor
    ? "Defeat"
    : `${result === "white" ? "White" : "Black"} Wins`;

  const leftWon = playerColor ? isWin : result === "white";
  const scoreLeft = isDraw ? "½" : leftWon ? "1" : "0";
  const scoreRight = isDraw ? "½" : leftWon ? "0" : "1";

  const myEloChange =
    eloChanges && playerColor
      ? playerColor === "black"
        ? eloChanges.black
        : eloChanges.white
      : null;

  const eloDelta = myEloChange?.eloChange ?? 0;
  const rpDelta = myEloChange?.rpChange ?? 0;
  const wonCrowns = isWin ? payout : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0A0C10]/80 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Match Result"
      onClick={onReviewBoard}
    >
      <div
        className="relative w-full max-w-[440px] max-h-[90vh] overflow-y-auto bg-[#1E222B] border border-[#282E3A] rounded-2xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onReviewBoard}
          aria-label="Close result modal"
          className="absolute top-3.5 right-3.5 min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-[#9BA3B4] hover:text-[#F4F1EA] hover:bg-[#252A36] cursor-pointer"
        >
          <CloseIcon sx={{ fontSize: 20 }} />
        </button>

        {/* Top Icon + Headline */}
        <div className="text-center pt-1">
          <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#101216] mx-auto">
            <Image
              src={isWin ? "/assets/icon-tournaments.jpg" : "/Crown Coin Logo Official.png"}
              alt=""
              width={64}
              height={64}
              className="w-full h-full object-cover"
            />
          </div>
          <h2 className="mt-3 text-[24px] font-bold tracking-[-0.02em] text-[#F4F1EA]">
            {headline}
          </h2>
          <p className="mt-1 text-[13px] text-[#9BA3B4] capitalize">{formattedReason}</p>
        </div>

        {/* Side-by-side Player Summary */}
        <div className="bg-[#161920] rounded-xl px-4 py-3.5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="min-w-0">
            <div className="text-[13px] font-bold text-[#F4F1EA] truncate">{playerName}</div>
            <div className="font-tabular text-[11px] text-[#9BA3B4] capitalize">
              {playerColor || "white"}
            </div>
          </div>

          <div className="font-tabular text-[18px] font-bold text-[#F4F1EA] px-2">
            {scoreLeft} – {scoreRight}
          </div>

          <div className="min-w-0 text-right">
            <div className="text-[13px] font-bold text-[#F4F1EA] truncate">{opponentName}</div>
            <div className="font-tabular text-[11px] text-[#9BA3B4] capitalize">
              {playerColor === "black" ? "white" : "black"}
            </div>
          </div>
        </div>

        {/* 2-Column Stat Strip */}
        {(myEloChange || payout > 0) && (
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-[#161920] rounded-xl p-3.5 min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4]">
                Rating Change
              </div>
              <div
                className={cn(
                  "mt-1 font-tabular text-[18px] font-bold leading-tight",
                  eloDelta >= 0 ? "text-[#67C28D]" : "text-[#E07A7F]"
                )}
              >
                {myEloChange
                  ? `${eloDelta >= 0 ? "+" : ""}${eloDelta} ELO`
                  : "Unrated"}
              </div>
              {myEloChange?.newElo !== undefined && (
                <div className="mt-1 font-tabular text-[11px] text-[#9BA3B4]">
                  {myEloChange.newElo}
                  {rpDelta !== 0 ? ` • ${rpDelta > 0 ? "+" : ""}${rpDelta} RP` : ""}
                </div>
              )}
            </div>

            <div className="bg-[#161920] rounded-xl p-3.5 min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4]">
                Crown Payout
              </div>
              <div className="mt-1 font-tabular text-[18px] font-bold text-[#C9A84C] leading-tight inline-flex items-center gap-1.5">
                <Image
                  src="/Crown Coin Logo Official.png"
                  alt=""
                  width={16}
                  height={16}
                  className="w-4 h-4 object-contain shrink-0"
                />
                <span>{wonCrowns > 0 ? `+${wonCrowns.toLocaleString()}` : "0"}</span>
              </div>
              <div className="mt-1 text-[11px] text-[#9BA3B4]">
                <span className="font-tabular">{formatUsd(wonCrowns)}</span> USD • 0% Rake
              </div>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="space-y-2.5 pt-1">
          <div className="pb-[5px]">
            <button
              type="button"
              onClick={() => router.push("/play")}
              className="btn-gold-3d w-full min-h-[50px] rounded-xl text-[15px] font-bold cursor-pointer"
            >
              Play Again
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onReviewBoard}
              className="min-h-[44px] rounded-xl bg-[#161920] hover:bg-[#252A36] text-[13px] font-semibold text-[#F4F1EA] transition-colors cursor-pointer"
            >
              Review Board
            </button>
            <button
              type="button"
              onClick={() => router.push("/")}
              className="min-h-[44px] rounded-xl bg-[#161920] hover:bg-[#252A36] text-[13px] font-semibold text-[#F4F1EA] transition-colors cursor-pointer"
            >
              Play Hub
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
