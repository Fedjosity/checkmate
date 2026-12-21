import Link from "next/link";
import Image from "next/image";
import { DecorativeBoard } from "@/components/chess/DecorativeBoard";
import { GameRail } from "@/components/landing/GameRail";
import {
  BlitzBoltIcon,
  BulletClockIcon,
  TournamentBracketIcon,
  CheckMateCrownIcon,
} from "@/components/icons/CheckMateIcons";

const TIME_CONTROL_PILLS = [
  { id: "bullet", label: "Bullet", tc: "1+0", href: "/play?tc=bullet", icon: "bullet" as const },
  { id: "blitz", label: "Blitz", tc: "3+0", href: "/play?tc=blitz", icon: "blitz" as const },
  { id: "rapid", label: "Rapid", tc: "10+0", href: "/play?tc=rapid", icon: "rapid" as const },
  { id: "classic", label: "Classic", tc: "30+0", href: "/play?tc=classic", icon: "classic" as const },
];

function TimeControlIcon({ type }: { type: (typeof TIME_CONTROL_PILLS)[number]["icon"] }) {
  if (type === "bullet") return <BulletClockIcon size={18} className="text-[#E5C76B]" />;
  if (type === "blitz") return <BlitzBoltIcon size={18} className="text-[#E5C76B]" />;
  if (type === "classic") return <CheckMateCrownIcon size={18} className="text-[#E5C76B]" />;
  return <TournamentBracketIcon size={18} className="text-[#E5C76B]" />;
}

export function GameFirstLanding() {
  return (
    <div className="min-h-screen bg-[#0D1017] text-[#F4F1EA] flex flex-col">
      <GameRail />

      {/* Mobile top brand bar */}
      <header className="md:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between bg-[#0B0E14]/95 backdrop-blur-md border-b border-[#1E2534]">
        <Link href="/" className="flex items-center gap-2 font-headline-md text-lg font-bold tracking-tight">
          <CheckMateCrownIcon size={22} className="text-[#E5C76B]" />
          <span>CheckMate</span>
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href="/login"
            className="min-h-[44px] px-3 rounded flex items-center text-xs font-stats-mono uppercase tracking-wider text-text-primary hover:text-primary"
          >
            Log In
          </Link>
          <Link
            href="/register"
            className="min-h-[44px] px-3.5 rounded flex items-center text-xs font-stats-mono font-bold uppercase tracking-wider bg-gold text-surface shadow-[0_2px_0_#7D6530]"
          >
            Sign Up
          </Link>
        </div>
      </header>

      <main className="flex-1 md:pl-[76px] pb-24 md:pb-8">
        <div className="max-w-[1260px] mx-auto px-4 sm:px-6 lg:px-10 pt-6 sm:pt-10 lg:pt-12 flex flex-col gap-10">
          {/* ─── Above-the-Fold Game-First Stage ─── */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Center-Left Board Stage */}
            <div className="lg:col-span-7 flex flex-col items-center">
              <div className="w-full max-w-[580px] flex flex-col gap-2.5">
                {/* Opponent bar */}
                <div className="flex items-center justify-between px-3 py-2 rounded-md bg-[#141923] border border-[#1E2534]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-[#C9A84C]/15 border border-[#C9A84C]/40 text-[#E5C76B] text-[10px] font-stats-mono font-bold">
                      GM
                    </span>
                    <span className="text-sm font-headline-md font-semibold truncate">
                      GM_Kuro
                    </span>
                    <span className="text-xs font-stats-mono text-[#8C93A4]">2140</span>
                  </div>
                  <div className="px-2.5 py-1 rounded bg-[#0D1017] border border-[#1E2534] font-stats-mono tabular-nums text-sm font-semibold text-[#F4F1EA]">
                    02:48
                  </div>
                </div>

                {/* Grandmaster Noir Board */}
                <DecorativeBoard />

                {/* Guest / You bar */}
                <div className="flex items-center justify-between px-3 py-2 rounded-md bg-[#141923] border border-[#C9A84C]/30">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                    <span className="text-sm font-headline-md font-semibold truncate">
                      You (Guest)
                    </span>
                    <span className="text-xs font-stats-mono text-[#8C93A4]">1200</span>
                  </div>
                  <div className="px-2.5 py-1 rounded bg-[#0D1017] border border-[#C9A84C]/50 font-stats-mono tabular-nums text-sm font-semibold text-[#E5C76B]">
                    03:00
                  </div>
                </div>
              </div>
            </div>

            {/* Right Primary Action Stack */}
            <div className="lg:col-span-5 flex flex-col gap-5">
              <div className="space-y-3">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#141923] border border-[#1E2534] text-[11px] font-stats-mono uppercase tracking-wider text-[#D0C5B2]">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse motion-reduce:animate-none" />
                  <span>0% 1v1 Match Rake • Escrow Protected</span>
                </div>

                <h1 className="font-headline-xl text-4xl sm:text-5xl font-bold tracking-tight leading-[1.08] text-[#F4F1EA]">
                  Play Chess.{" "}
                  <span className="text-[#E5C76B]">Win Crowns.</span>
                </h1>
              </div>

              {/* Tactile Beveled Game Launch Cards */}
              <div className="flex flex-col gap-3">
                <Link
                  href="/play"
                  className="group relative flex items-center gap-4 p-4 rounded-md bg-gradient-to-b from-[#DFBF66] to-[#B9963D] text-[#0D1017] border border-[#E5C76B]/80 shadow-[0_4px_0_#7D6530,0_12px_28px_rgba(201,168,76,0.2)] hover:brightness-105 active:translate-y-[2px] active:shadow-[0_2px_0_#7D6530] transition-all min-h-[76px]"
                >
                  <div className="w-14 h-14 rounded overflow-hidden bg-[#0D1017] shrink-0 border border-[#0D1017]/20">
                    <Image
                      src="/assets/icon-play-pvp.jpg"
                      alt="Play Online"
                      width={56}
                      height={56}
                      sizes="56px"
                      className="w-full h-full object-cover"
                      priority
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-headline-md text-lg font-bold leading-tight">
                      Play Online
                    </div>
                    <div className="text-xs font-medium text-[#0D1017]/80 mt-0.5">
                      1v1 Ranked &amp; Crown Stakes • Winner takes 100%
                    </div>
                  </div>
                  <span className="font-stats-mono text-lg font-bold pr-1 group-hover:translate-x-0.5 transition-transform">
                    →
                  </span>
                </Link>

                <Link
                  href="/tournaments"
                  className="group flex items-center gap-4 p-4 rounded-md bg-[#141923] border border-[#C9A84C]/35 shadow-[0_4px_0_#07090D] hover:border-[#E5C76B]/70 hover:bg-[#19202D] active:translate-y-[2px] active:shadow-[0_2px_0_#07090D] transition-all min-h-[76px]"
                >
                  <div className="w-14 h-14 rounded overflow-hidden bg-[#0D1017] shrink-0 border border-[#1E2534]">
                    <Image
                      src="/assets/icon-tournaments.jpg"
                      alt="Tournaments"
                      width={56}
                      height={56}
                      sizes="56px"
                      className="w-full h-full object-cover"
                      priority
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-headline-md text-lg font-bold text-[#F4F1EA] leading-tight">
                      Tournaments
                    </div>
                    <div className="text-xs text-[#9BA3B4] mt-0.5">
                      Single-Elimination Knockout • Official &amp; Community
                    </div>
                  </div>
                  <span className="font-stats-mono text-lg text-[#E5C76B] pr-1 group-hover:translate-x-0.5 transition-transform">
                    →
                  </span>
                </Link>

                <Link
                  href="/play?mode=ai"
                  className="group flex items-center gap-4 p-4 rounded-md bg-[#141923] border border-[#1E2534] shadow-[0_4px_0_#07090D] hover:border-[#C9A84C]/45 hover:bg-[#19202D] active:translate-y-[2px] active:shadow-[0_2px_0_#07090D] transition-all min-h-[76px]"
                >
                  <div className="w-14 h-14 rounded overflow-hidden bg-[#0D1017] shrink-0 border border-[#1E2534]">
                    <Image
                      src="/assets/icon-play-ai.jpg"
                      alt="Play vs AI"
                      width={56}
                      height={56}
                      sizes="56px"
                      className="w-full h-full object-cover"
                      priority
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-headline-md text-lg font-bold text-[#F4F1EA] leading-tight">
                      Play vs AI
                    </div>
                    <div className="text-xs text-[#9BA3B4] mt-0.5">
                      Free practice against Stockfish at any strength
                    </div>
                  </div>
                  <span className="font-stats-mono text-lg text-[#8C93A4] group-hover:text-[#E5C76B] pr-1 group-hover:translate-x-0.5 transition-all">
                    →
                  </span>
                </Link>
              </div>

              {/* Account Quick Actions */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <Link
                  href="/register"
                  className="min-h-[46px] rounded-md flex items-center justify-center font-headline-md text-sm font-bold border border-[#C9A84C]/60 text-[#E5C76B] hover:bg-[#C9A84C]/10 transition-colors"
                >
                  Sign Up
                </Link>
                <Link
                  href="/login"
                  className="min-h-[46px] rounded-md flex items-center justify-center font-headline-md text-sm font-semibold bg-[#141923] border border-[#1E2534] text-[#F4F1EA] hover:border-[#C9A84C]/40 transition-colors"
                >
                  Log In
                </Link>
              </div>

              <p className="text-[11px] font-stats-mono text-[#8C93A4] text-center lg:text-left tracking-wide">
                100 Crowns = $1.00 USD • Server-Authoritative Fair Play • Verified Payouts
              </p>
            </div>
          </section>

          {/* ─── Decluttered Lower Row (Time Controls + Single Tournament Banner) ─── */}
          <section className="flex flex-col gap-5 pt-2">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {TIME_CONTROL_PILLS.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  className="group min-h-[58px] px-4 py-3 rounded-md bg-[#141923] border border-[#1E2534] shadow-[0_3px_0_#07090D] hover:border-[#C9A84C]/55 hover:bg-[#19202D] transition-all flex items-center justify-between"
                >
                  <div className="flex items-center gap-2.5">
                    <TimeControlIcon type={item.icon} />
                    <div>
                      <div className="text-sm font-headline-md font-bold text-[#F4F1EA] leading-tight">
                        {item.label}
                      </div>
                      <div className="text-[11px] font-stats-mono tabular-nums text-[#8C93A4]">
                        {item.tc}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-stats-mono text-[#8C93A4] group-hover:text-[#E5C76B]">
                    →
                  </span>
                </Link>
              ))}
            </div>

            {/* Single Featured Knockout Banner */}
            <div className="rounded-md bg-[#141923] border border-[#C9A84C]/30 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_3px_0_#07090D]">
              <div className="flex items-center gap-3 min-w-0">
                <span className="px-2 py-0.5 rounded bg-[#C9A84C]/15 border border-[#C9A84C]/40 text-[#E5C76B] text-[10px] font-stats-mono font-bold uppercase tracking-wider shrink-0">
                  Official
                </span>
                <p className="text-sm text-[#F4F1EA] truncate">
                  <span className="font-headline-md font-bold">Single-Elimination Knockouts</span>
                  <span className="text-[#9BA3B4] ml-2 hidden sm:inline">
                    Escrow-protected prize pools • 5% entry fee
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 shrink-0">
                <Link
                  href="/tournaments?tab=host"
                  className="min-h-[44px] inline-flex items-center text-xs font-stats-mono text-[#D0C5B2] hover:text-primary transition-colors whitespace-nowrap"
                >
                  Host a Tournament <span aria-hidden="true" className="ml-1">→</span>
                </Link>
                <Link
                  href="/tournaments"
                  className="min-h-[44px] px-4 rounded flex items-center justify-center text-xs font-headline-md font-bold bg-gold text-surface shadow-[0_2px_0_#7D6530] hover:brightness-105 transition-all whitespace-nowrap"
                >
                  Browse Brackets
                </Link>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Minimal 1-line footer */}
      <footer className="md:pl-[76px] border-t border-[#1E2534] py-5 px-4 sm:px-6 lg:px-10 mb-16 md:mb-0">
        <div className="max-w-[1260px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#8C93A4]">
          <span>© {new Date().getFullYear()} CheckMate. All rights reserved.</span>
          <div className="flex items-center gap-5 font-stats-mono">
            <Link href="/leaderboard" className="min-h-[44px] inline-flex items-center hover:text-text-primary transition-colors">
              Leaderboard
            </Link>
            <Link href="/play" className="min-h-[44px] inline-flex items-center hover:text-text-primary transition-colors">
              Fair Play
            </Link>
            <Link href="/wallet" className="min-h-[44px] inline-flex items-center hover:text-text-primary transition-colors">
              Escrow
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
