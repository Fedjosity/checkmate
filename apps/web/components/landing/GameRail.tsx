"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  CheckMateCrownIcon,
  WalletCardIcon,
  PlayerProfileIcon,
  BlitzBoltIcon,
  TournamentBracketIcon,
} from "@/components/icons/CheckMateIcons";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils/cn";

interface RailItem {
  label: string;
  mobileLabel: string;
  href: string;
  assetSrc?: string;
  icon: "play" | "tournaments" | "ai" | "leaderboard" | "wallet" | "profile";
  showOnMobile?: boolean;
}

const RAIL_ITEMS: RailItem[] = [
  { label: "Play", mobileLabel: "Play", href: "/play", assetSrc: "/assets/icon-play-pvp.jpg", icon: "play", showOnMobile: true },
  { label: "Tournaments", mobileLabel: "Brackets", href: "/tournaments", assetSrc: "/assets/icon-tournaments.jpg", icon: "tournaments", showOnMobile: true },
  { label: "Play vs AI", mobileLabel: "AI", href: "/play?mode=ai", assetSrc: "/assets/icon-play-ai.jpg", icon: "ai", showOnMobile: false },
  { label: "Leaderboard", mobileLabel: "Ranks", href: "/leaderboard", icon: "leaderboard", showOnMobile: true },
  { label: "Wallet", mobileLabel: "Wallet", href: "/wallet", assetSrc: "/assets/icon-wallet.jpg", icon: "wallet", showOnMobile: true },
  { label: "Profile", mobileLabel: "Profile", href: "/profile/me", icon: "profile", showOnMobile: true },
];

function isNavItemActive(pathname: string, href: string): boolean {
  const baseHref = href.split("?")[0];
  if (href.includes("?")) return false;
  return pathname === baseHref || (baseHref !== "/" && pathname.startsWith(baseHref));
}

function FallbackGlyph({ name }: { name: RailItem["icon"] }) {
  switch (name) {
    case "play":
    case "ai":
      return <BlitzBoltIcon size={20} />;
    case "tournaments":
      return <TournamentBracketIcon size={20} />;
    case "leaderboard":
      return <CheckMateCrownIcon size={20} />;
    case "wallet":
      return <WalletCardIcon size={20} />;
    case "profile":
      return <PlayerProfileIcon size={20} />;
  }
}

export function GameRail() {
  const pathname = usePathname();
  const { user, isAuthenticated, isLoading } = useAuth();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const mobileItems = RAIL_ITEMS.filter((item) => item.showOnMobile);

  return (
    <>
      {/* Desktop Chess.com-style 180px Matte Left Navigation Rail (#101216) */}
      <aside
        aria-label="Primary navigation"
        className="hidden md:flex fixed inset-y-0 left-0 z-40 w-[180px] flex-col justify-between overflow-y-auto bg-[#101216] border-r border-[#282E3A]/60 py-5 px-3"
      >
        <div className="flex flex-col gap-6">
          <Link
            href="/"
            aria-label="CheckMate Home"
            className="min-h-[44px] px-2 flex items-center"
          >
            <Image
              src="/logo2.png"
              alt="CheckMate"
              width={140}
              height={28}
              sizes="140px"
              className="w-[136px] h-auto object-contain"
            />
          </Link>

          <nav className="flex flex-col gap-1">
            {RAIL_ITEMS.map((item) => {
              const isActive = isNavItemActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "w-full min-h-[44px] px-3 rounded-[6px] flex items-center gap-3 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-[#1E222B] text-[#F4F1EA] font-semibold"
                      : "text-[#9BA3B4] hover:text-[#F4F1EA] hover:bg-[#1E222B]/60"
                  )}
                >
                  {item.assetSrc ? (
                    <span className="w-6 h-6 rounded-[4px] overflow-hidden bg-[#0B0D11] shrink-0">
                      <Image
                        src={item.assetSrc}
                        alt=""
                        width={24}
                        height={24}
                        sizes="24px"
                        className="w-full h-full object-cover"
                      />
                    </span>
                  ) : (
                    <span className={cn("w-6 h-6 flex items-center justify-center shrink-0", isActive ? "text-[#C9A84C]" : "text-[#9BA3B4]")}>
                      <FallbackGlyph name={item.icon} />
                    </span>
                  )}
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Rail Auth Actions */}
        {!mounted || isLoading ? (
          <div className="min-h-[48px] rounded-[6px] bg-[#1E222B]/60 animate-pulse" aria-hidden="true" />
        ) : isAuthenticated && user ? (
          <Link
            href="/profile/me"
            className="min-h-[48px] px-2.5 py-2 rounded-[6px] bg-[#1E222B] hover:bg-[#252A36] flex items-center gap-2.5 transition-colors"
          >
            <span className="w-7 h-7 rounded-[4px] overflow-hidden bg-[#0B0D11] shrink-0">
              <Image
                src={user.avatarUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(user.uid)}`}
                alt=""
                width={28}
                height={28}
                unoptimized
                className="w-full h-full object-cover"
              />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#F4F1EA] truncate">
                {user.displayName || "Player"}
              </div>
              <div className="text-[10px] font-stats-mono tabular-nums text-[#C9A84C]">
                {(user.wallet?.availableBalance ?? 0).toLocaleString()} 👑
              </div>
            </div>
          </Link>
        ) : (
          <div className="flex flex-col gap-2">
            <Link
              href="/register"
              className="min-h-[44px] rounded-[6px] flex items-center justify-center font-headline-md text-sm font-bold bg-[#C9A84C] text-[#0B0D11] shadow-[0_4px_0_#8E732F] hover:brightness-105 active:translate-y-[1px] transition-all"
            >
              Sign Up
            </Link>
            <Link
              href="/login"
              className="min-h-[44px] rounded-[6px] flex items-center justify-center text-sm font-semibold text-[#F4F1EA] bg-[#1E222B] hover:bg-[#252A36] transition-colors"
            >
              Log In
            </Link>
          </div>
        )}
      </aside>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-[#101216]/95 backdrop-blur-md border-t border-[#282E3A] flex items-center justify-around px-1"
      >
        {mobileItems.map((item) => {
          const isActive = isNavItemActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "min-w-[56px] min-h-[44px] rounded-md flex flex-col items-center justify-center gap-0.5 text-[10px] font-stats-mono uppercase tracking-wider",
                isActive ? "text-[#C9A84C]" : "text-[#9BA3B4]"
              )}
            >
              <FallbackGlyph name={item.icon} />
              <span>{item.mobileLabel}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
