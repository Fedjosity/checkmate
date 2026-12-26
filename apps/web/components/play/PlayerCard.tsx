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
  rankLabel?: string;
  avatarUrl?: string | null;
  timeRemainingMs?: number;
  isUnlimited?: boolean;
  isActive: boolean;
  color: "white" | "black";
  isBot?: boolean;
  isMe?: boolean;
  soundEnabled?: boolean;
}

function formatClockTime(ms: number): string {
  if (ms <= 0) return "00:00";
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 1) return (parts[0] || "PL").slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

const PlayerClock = memo(function PlayerClock({
  color,
  isActive,
  overrideMs,
  isUnlimited,
  soundEnabled = true,
}: {
  color: "white" | "black";
  isActive: boolean;
  overrideMs?: number;
  isUnlimited?: boolean;
  soundEnabled?: boolean;
}) {
  const storeMs = useGameStore((s) =>
    color === "white" ? s.whiteTimeRemainingMs : s.blackTimeRemainingMs
  );
  const timeRemainingMs = typeof overrideMs === "number" ? overrideMs : storeMs;
  const isLowTime = !isUnlimited && timeRemainingMs <= 30000 && timeRemainingMs > 0;
  const isCriticalTime = !isUnlimited && timeRemainingMs <= 10000 && timeRemainingMs > 0;
  const lastSecondRef = useRef<number | null>(null);

  useEffect(() => {
    if (soundEnabled && isActive && isCriticalTime) {
      const currentSecond = Math.floor(timeRemainingMs / 1000);
      if (lastSecondRef.current !== currentSecond) {
        lastSecondRef.current = currentSecond;
        playLowTimeSound();
      }
    } else if (!isCriticalTime) {
      lastSecondRef.current = null;
    }
  }, [timeRemainingMs, isActive, isCriticalTime, soundEnabled]);

  const clockClass = isLowTime
    ? "bg-[#C2555A]/15 text-[#E07A7F] ring-1 ring-[#C2555A]/40"
    : isActive
    ? "bg-[#C9A84C] text-[#101216] shadow-[0_3px_0_#8E732F]"
    : "bg-[#1E222B] text-[#9BA3B4]";

  return (
    <div
      className={cn(
        "font-tabular text-[18px] sm:text-[20px] font-bold px-3.5 py-2 rounded-lg min-w-[84px] sm:min-w-[92px] text-center tracking-tight shrink-0 transition-colors",
        clockClass
      )}
      aria-label={`${color} remaining time`}
    >
      {isUnlimited ? "∞" : formatClockTime(timeRemainingMs)}
    </div>
  );
});

export const PlayerCard = memo(function PlayerCard({
  uid,
  name,
  elo,
  rankLabel,
  avatarUrl,
  timeRemainingMs,
  isUnlimited,
  isActive,
  color,
  isBot,
  isMe,
  soundEnabled = true,
}: PlayerCardProps) {
  return (
    <div className="w-full py-2 flex items-center justify-between gap-2.5 min-w-0">
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {/* Avatar */}
        {isBot ? (
          <div className="w-9 h-9 rounded-lg overflow-hidden bg-[#1E222B] border border-[#282E3A] shrink-0">
            <Image
              src="/assets/icon-play-ai.jpg"
              alt="Stockfish AI"
              width={36}
              height={36}
              className="w-full h-full object-cover"
            />
          </div>
        ) : avatarUrl ? (
          <div
            className={cn(
              "w-9 h-9 rounded-lg overflow-hidden bg-[#1E222B] border shrink-0",
              isMe ? "border-[#C9A84C]/40" : "border-[#282E3A]"
            )}
          >
            <Image
              src={avatarUrl}
              alt={name}
              width={36}
              height={36}
              unoptimized
              className="w-full h-full object-cover"
            />
          </div>
        ) : (
          <div
            className={cn(
              "w-9 h-9 rounded-lg flex items-center justify-center text-[12px] font-bold shrink-0",
              isMe
                ? "bg-[#2B3345] border border-[#C9A84C]/40 text-[#F4F1EA]"
                : "bg-[#1E222B] border border-[#282E3A] text-[#F4F1EA]"
            )}
          >
            {getInitials(name)}
          </div>
        )}

        {/* Identity + Captured Pieces */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-wrap">
            <span className="text-[14px] font-bold text-[#F4F1EA] truncate leading-tight">
              {name}
            </span>
            {typeof elo === "number" && elo > 0 && (
              <span className="font-tabular text-[12px] font-medium text-[#9BA3B4] shrink-0">
                ({elo})
              </span>
            )}
            {rankLabel && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#1E222B] text-[10px] font-semibold text-[#9BA3B4] shrink-0">
                {rankLabel}
              </span>
            )}
            <span
              className={cn(
                "w-2.5 h-2.5 rounded-[2px] border shrink-0",
                color === "white"
                  ? "bg-[#F4F1EA] border-[#282E3A]"
                  : "bg-[#101216] border-[#9BA3B4]/50"
              )}
              aria-label={`${color} pieces`}
            />
          </div>

          <div className="mt-0.5 min-h-[16px] flex items-center">
            <CapturedPieces color={color} />
          </div>
        </div>
      </div>

      <PlayerClock
        color={color}
        isActive={isActive}
        overrideMs={timeRemainingMs}
        isUnlimited={isUnlimited}
        soundEnabled={soundEnabled}
      />
    </div>
  );
});
