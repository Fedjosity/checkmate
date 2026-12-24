"use client";

import { Suspense } from "react";
import { useMatchmaking } from "@/hooks/useMatchmaking";
import { SearchingModal } from "@/components/matchmaking/SearchingModal";
import { DecorativeBoard } from "@/components/chess/DecorativeBoard";
import { ModeSelector } from "@/components/play/ModeSelector";
import { LiveStatsBar } from "@/components/play/LiveStatsBar";
import { GameRail } from "@/components/landing/GameRail";
import Link from "next/link";

export default function PlayPage() {
  const { state, matchData, leaveQueue, resetState } = useMatchmaking();

  return (
    <div className="min-h-screen bg-[#161920] text-[#F4F1EA] flex flex-col">
      <GameRail />

      <SearchingModal
        state={state}
        matchData={matchData}
        onCancel={leaveQueue}
        onClose={resetState}
      />

      <main className="flex-1 md:pl-[180px] pb-24 md:pb-10 flex flex-col">
        <div className="max-w-[1260px] mx-auto w-full px-4 sm:px-6 lg:px-10 pt-6 sm:pt-10 flex-1 flex flex-col justify-center gap-8">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h1 className="font-headline-lg text-3xl sm:text-4xl font-bold tracking-tight">
                Play <span className="text-primary">Arena</span>
              </h1>
              <p className="text-xs font-stats-mono text-[#9BA3B4] mt-1">
                0% 1v1 Match Rake • Winner takes 100% of the pot
              </p>
            </div>
            <Link
              href="/tournaments"
              className="min-h-[44px] px-4 rounded border border-gold/50 text-primary hover:bg-gold/10 inline-flex items-center text-xs font-headline-md font-bold transition-colors whitespace-nowrap"
            >
              Tournaments →
            </Link>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Left: Grandmaster Noir Board & Live Stats */}
            <div className="hidden md:flex lg:col-span-7 flex-col gap-4 max-w-[580px] w-full mx-auto">
              <DecorativeBoard />
              <LiveStatsBar />
            </div>

            {/* Right: Mode & Stake Selector */}
            <div className="lg:col-span-5 w-full max-w-[480px] mx-auto lg:mx-0">
              <Suspense
                fallback={
                  <div className="h-96 rounded-xl bg-[#1E222B] animate-pulse" />
                }
              >
                <ModeSelector />
              </Suspense>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
