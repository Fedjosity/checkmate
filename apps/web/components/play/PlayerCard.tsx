"use client";

import { memo, useEffect, useRef } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils/cn";
import { playLowTimeSound } from "@/lib/sounds";
import { useGameStore } from "@/stores/game.store";
import { CapturedPieces } from "./CapturedPieces";

interface PlayerCardProps {
  uid: string;
  name: string;
  elo?: number;
  timeRemainingMs?: number;
  isActive: boolean;
  color: "white" | "black";
  isBot?: boolean;
}

function formatClockTime(ms: number): string {
  if (ms <= 0) return "00:00";
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

const PlayerClock = memo(function PlayerClock({
  color,
  isActive,
  overrideMs,
}: {
  color: "white" | "black";
  isActive: boolean;
  overrideMs?: number;
}) {
  const storeMs = useGameStore((s) =>
    color === "white" ? s.whiteTimeRemainingMs : s.blackTimeRemainingMs
  );
  const timeRemainingMs = typeof overrideMs === "number" ? overrideMs : storeMs;
  const isLowTime = timeRemainingMs <= 10000 && timeRemainingMs > 0;
  const lastSecondRef = useRef<number | null>(null);

  useEffect(() => {
    if (isActive && isLowTime) {
      const currentSecond = Math.floor(timeRemainingMs / 1000);
      if (lastSecondRef.current !== currentSecond) {
        lastSecondRef.current = currentSecond;
        playLowTimeSound();
      }
    } else if (!isLowTime) {
      lastSecondRef.current = null;
    }
  }, [timeRemainingMs, isActive, isLowTime]);

  return (
    <div
      className={cn(
        "font-stats-mono tabular-nums text-xl sm:text-2xl font-bold tracking-wider px-3 py-1.5 rounded border shrink-0 transition-colors",
        isActive &&
          !isLowTime &&
          "bg-surface border-gold/60 text-primary shadow-[inset_0_1px_0_rgba(229,199,107,0.2)]",
        !isActive && "bg-surface border-[#1E2534] text-[#9BA3B4]",
        isLowTime &&
          isActive &&
          "bg-red-950/60 border-red-500/60 text-red-400 animate-pulse motion-reduce:animate-none"
      )}
    >
      {formatClockTime(timeRemainingMs)}
    </div>
  );
});

export const PlayerCard = memo(function PlayerCard({
  uid,
  name,
  elo,
  timeRemainingMs,
  isActive,
  color,
  isBot,
}: PlayerCardProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 px-3 py-2.5 sm:px-4 sm:py-3 rounded-md transition-all duration-200 w-full border",
        isActive
          ? "bg-[#19202D] border-gold/55 shadow-[0_0_20px_rgba(201,168,76,0.14)]"
          : "bg-[#141923] border-[#1E2534]"
      )}
    >
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <div className="relative w-10 h-10 rounded overflow-hidden border border-[#1E2534] bg-surface shrink-0">
          {isBot ? (
            <Image
              src="/assets/icon-play-ai.jpg"
              alt="Stockfish AI"
              width={40}
              height={40}
              className="w-full h-full object-cover"
            />
          ) : (
            <Image
              src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(uid)}`}
              alt={name}
              width={40}
              height={40}
              unoptimized
              className="w-full h-full object-cover"
            />
          )}
        </div>

        <div className="flex flex-col gap-0.5 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="font-headline-md text-sm sm:text-base text-text-primary font-bold truncate">
              {name}
            </h3>
            <span
              className={cn(
                "w-2.5 h-2.5 rounded-[2px] border shrink-0",
                color === "white"
                  ? "bg-[#F4F1EA] border-[#1E2534]"
                  : "bg-[#0D1017] border-[#4D4637]"
              )}
              aria-label={`${color} pieces`}
            />
          </div>
          <div className="flex items-center gap-2.5 min-w-0 overflow-hidden">
            {typeof elo === "number" && elo > 0 && (
              <span className="text-[11px] font-stats-mono tabular-nums text-[#8C93A4]">
                {elo}
              </span>
            )}
            <CapturedPieces color={color} />
          </div>
        </div>
      </div>

      <PlayerClock color={color} isActive={isActive} overrideMs={timeRemainingMs} />
    </div>
  );
});
