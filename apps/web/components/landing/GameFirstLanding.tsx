"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { DecorativeBoard } from "@/components/chess/DecorativeBoard";
import { GameRail } from "@/components/landing/GameRail";
import { useAuth } from "@/hooks/useAuth";
import {
  BlitzBoltIcon,
  BulletClockIcon,
  RapidClockIcon,
  ClassicHourglassIcon,
} from "@/components/icons/CheckMateIcons";

const TIME_CONTROLS = [
  { id: "bullet", tc: "1+0", label: "Bullet", href: "/play?tc=bullet", icon: "bullet" as const },
  { id: "blitz", tc: "3+0", label: "Blitz", href: "/play?tc=blitz", icon: "blitz" as const },
  { id: "rapid", tc: "10+0", label: "Rapid", href: "/play?tc=rapid", icon: "rapid" as const },
  { id: "classic", tc: "30+0", label: "Classic", href: "/play?tc=classic", icon: "classic" as const },
];

function TimeControlGlyph({ type }: { type: (typeof TIME_CONTROLS)[number]["icon"] }) {
  if (type === "bullet") return <BulletClockIcon size={16} className="text-[#9BA3B4]" />;
  if (type === "blitz") return <BlitzBoltIcon size={16} className="text-[#C9A84C]" />;
  if (type === "rapid") return <RapidClockIcon size={16} className="text-[#9BA3B4]" />;
  return <ClassicHourglassIcon size={16} className="text-[#9BA3B4]" />;
}

export function GameFirstLanding() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const showAuthed = mounted && !isLoading && isAuthenticated && Boolean(user);

  return (
    <div className="min-h-screen bg-[#161920] text-[#F4F1EA] flex flex-col">
      <GameRail />

      {/* Mobile top bar */}
      <header className="md:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between gap-2 bg-[#101216] border-b border-[#282E3A]">
        <Link href="/" className="min-h-[44px] flex items-center shrink-0">
          <Image
            src="/logo2.png"
            alt="CheckMate"
            width={132}
            height={26}
            sizes="132px"
            className="w-[128px] h-auto object-contain"
          />
        </Link>

        {!mounted || isLoading ? (
          <div className="w-24 h-8 rounded bg-[#1E222B]/60 animate-pulse" aria-hidden="true" />
        ) : showAuthed && user ? (
          <Link
            href="/profile/me"
            className="min-h-[44px] min-w-0 px-2.5 rounded flex items-center gap-2 text-xs font-semibold text-[#F4F1EA]"
          >
            <span className="font-stats-mono tabular-nums text-[#C9A84C]">
              {(user.wallet?.availableBalance ?? 0).toLocaleString()} 👑
            </span>
            <span className="truncate max-w-[96px]">{user.displayName || "Player"}</span>
          </Link>
        ) : (
          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="min-h-[44px] px-3 rounded flex items-center text-xs font-medium text-[#9BA3B4] hover:text-[#F4F1EA]"
            >
              Log In
            </Link>
            <Link
              href="/register"
              className="min-h-[44px] px-3.5 rounded flex items-center text-xs font-headline-md font-bold bg-[#C9A84C] text-[#0B0D11] shadow-[0_3px_0_#8E732F]"
            >
              Sign Up
            </Link>
          </div>
        )}
      </header>

      {/* Chess.com-inspired calm 2-column hero */}
      <main className="flex-1 md:pl-[180px] pb-24 md:pb-10 flex flex-col justify-center">
        <div className="max-w-[1160px] mx-auto w-full px-4 sm:px-8 lg:px-12 py-8 lg:py-12 space-y-12">
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            {/* Left: Bare, crisp Grandmaster Noir Board */}
            <div className="lg:col-span-7 flex flex-col items-center">
              <div className="w-full max-w-[540px]">
                <DecorativeBoard />
              </div>
            </div>

            {/* Right: One dominant 3D-lip Gold CTA + quiet secondary actions */}
            <div className="lg:col-span-5 flex flex-col gap-6 max-w-[420px] mx-auto lg:mx-0 w-full">
              <div className="space-y-3">
                <h1 className="font-headline-xl text-4xl sm:text-[46px] font-bold tracking-tight leading-[1.08] text-[#F4F1EA]">
                  Play Chess.{" "}
                  <span className="text-[#C9A84C]">Win Crowns.</span>
                </h1>
                <p className="text-[15px] leading-relaxed text-[#9BA3B4]">
                  Zero match rake on 1v1 games. Escrow-protected Single-Elimination Knockout tournaments.
                </p>
              </div>

              {/* Single Dominant Chess.com-style 3D-Lip Primary CTA */}
              <div className="space-y-3">
                <Link
                  href="/play"
                  className="group flex items-center gap-4 px-5 py-4 rounded-[8px] bg-[#C9A84C] text-[#0B0D11] shadow-[0_5px_0_#8E732F] hover:brightness-105 active:translate-y-[2px] active:shadow-[0_3px_0_#8E732F] transition-all min-h-[72px]"
                >
                  <div className="w-11 h-11 rounded-[6px] overflow-hidden bg-[#0B0D11] shrink-0">
                    <Image
                      src="/assets/icon-play-pvp.jpg"
                      alt=""
                      width={44}
                      height={44}
                      sizes="44px"
                      className="w-full h-full object-cover"
                      priority
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-headline-md text-xl font-bold leading-tight">
                      Play Online
                    </div>
                    <div className="text-xs font-medium text-[#0B0D11]/75 mt-0.5">
                      1v1 Ranked &amp; Crown Stakes • 0% Rake
                    </div>
                  </div>
                </Link>

                {/* Quiet Matte Secondary Actions */}
                <Link
                  href="/tournaments"
                  className="flex items-center gap-4 px-5 py-3.5 rounded-[8px] bg-[#1E222B] hover:bg-[#252A36] text-[#F4F1EA] transition-colors min-h-[64px]"
                >
                  <div className="w-9 h-9 rounded-[6px] overflow-hidden bg-[#0B0D11] shrink-0">
                    <Image
                      src="/assets/icon-tournaments.jpg"
                      alt=""
                      width={36}
                      height={36}
                      sizes="36px"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-headline-md text-base font-bold leading-tight">
                      Knockout Tournaments
                    </div>
                    <div className="text-xs text-[#9BA3B4] mt-0.5">
                      Official &amp; community brackets • Escrow-protected pots
                    </div>
                  </div>
                </Link>

                <Link
                  href="/play?mode=ai"
                  className="flex items-center gap-4 px-5 py-3.5 rounded-[8px] bg-[#1E222B] hover:bg-[#252A36] text-[#F4F1EA] transition-colors min-h-[64px]"
                >
                  <div className="w-9 h-9 rounded-[6px] overflow-hidden bg-[#0B0D11] shrink-0">
                    <Image
                      src="/assets/icon-play-ai.jpg"
                      alt=""
                      width={36}
                      height={36}
                      sizes="36px"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-headline-md text-base font-bold leading-tight">
                      Play vs Stockfish AI
                    </div>
                    <div className="text-xs text-[#9BA3B4] mt-0.5">
                      Free practice at any rating level
                    </div>
                  </div>
                </Link>
              </div>

              {/* Auth-aware quick links */}
              {!mounted || isLoading ? (
                <div className="h-11 w-56 rounded bg-[#1E222B]/50 animate-pulse" aria-hidden="true" />
              ) : showAuthed ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:gap-x-5 pt-1 text-xs font-stats-mono text-[#9BA3B4]">
                  <Link href="/dashboard" className="min-h-[44px] inline-flex items-center text-[#C9A84C] hover:underline font-bold">
                    Dashboard
                  </Link>
                  <span aria-hidden="true">•</span>
                  <Link href="/wallet" className="min-h-[44px] inline-flex items-center hover:text-[#F4F1EA]">
                    Wallet
                  </Link>
                  <span aria-hidden="true">•</span>
                  <Link href="/tournaments" className="min-h-[44px] inline-flex items-center hover:text-[#F4F1EA]">
                    Host a Bracket
                  </Link>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:gap-x-5 pt-1 text-xs font-stats-mono text-[#9BA3B4]">
                  <Link href="/register" className="min-h-[44px] inline-flex items-center text-[#C9A84C] hover:underline font-bold">
                    Create Account
                  </Link>
                  <span aria-hidden="true">•</span>
                  <Link href="/login" className="min-h-[44px] inline-flex items-center hover:text-[#F4F1EA]">
                    Log In
                  </Link>
                  <span aria-hidden="true">•</span>
                  <Link href="/tournaments" className="min-h-[44px] inline-flex items-center hover:text-[#F4F1EA]">
                    Host a Bracket
                  </Link>
                </div>
              )}
            </div>
          </section>

          {/* Clean Lichess-style Numeral Time Controls */}
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {TIME_CONTROLS.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className="min-h-[84px] rounded-[6px] bg-[#1E222B] hover:bg-[#252A36] transition-colors flex flex-col items-center justify-center gap-1 p-3"
              >
                <span className="font-stats-mono tabular-nums text-2xl font-bold text-[#F4F1EA]">
                  {item.tc}
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs text-[#9BA3B4]">
                  <TimeControlGlyph type={item.icon} />
                  {item.label}
                </span>
              </Link>
            ))}
          </section>
        </div>
      </main>

      <footer className="md:pl-[180px] border-t border-[#282E3A]/60 py-4 px-4 sm:px-8 mb-16 md:mb-0">
        <div className="max-w-[1160px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#9BA3B4]">
          <span>CheckMate — 100 Crowns = $1.00 USD</span>
          <div className="flex items-center gap-5 font-stats-mono">
            <Link href="/leaderboard" className="min-h-[44px] inline-flex items-center hover:text-[#F4F1EA]">
              Leaderboard
            </Link>
            <Link href="/tournaments" className="min-h-[44px] inline-flex items-center hover:text-[#F4F1EA]">
              Tournaments
            </Link>
            <Link href="/wallet" className="min-h-[44px] inline-flex items-center hover:text-[#F4F1EA]">
              Wallet
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
