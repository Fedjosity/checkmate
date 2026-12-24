"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  CheckMateCrownIcon,
  BlitzBoltIcon,
  TournamentBracketIcon,
  CheckMateShieldIcon,
  PlayerProfileIcon,
} from "@/components/icons/CheckMateIcons";
import { cn } from "@/lib/utils/cn";

interface RailItem {
  label: string;
  href: string;
  icon: "play" | "tournaments" | "leaderboard" | "wallet" | "profile";
}

const RAIL_ITEMS: RailItem[] = [
  { label: "Play", href: "/play", icon: "play" },
  { label: "Brackets", href: "/tournaments", icon: "tournaments" },
  { label: "Ranks", href: "/leaderboard", icon: "leaderboard" },
  { label: "Wallet", href: "/wallet", icon: "wallet" },
  { label: "Profile", href: "/profile/me", icon: "profile" },
];

function isNavItemActive(pathname: string, href: string): boolean {
  return pathname === href || (href !== "/" && pathname.startsWith(href));
}

function RailIcon({ name }: { name: RailItem["icon"] }) {
  switch (name) {
    case "play":
      return <BlitzBoltIcon size={20} />;
    case "tournaments":
      return <TournamentBracketIcon size={20} />;
    case "leaderboard":
      return <CheckMateCrownIcon size={20} />;
    case "wallet":
      return <CheckMateShieldIcon size={20} />;
    case "profile":
      return <PlayerProfileIcon size={20} />;
  }
}

export function GameRail() {
  const pathname = usePathname();

  return (
    <>
      {/* Desktop slim left icon rail (76px) */}
      <aside
        aria-label="Primary navigation"
        className="hidden md:flex fixed inset-y-0 left-0 z-40 w-[76px] flex-col items-center justify-between bg-[#0B0E14] border-r border-[#1E2534] py-4"
      >
        <div className="flex flex-col items-center gap-6 w-full">
          <Link
            href="/"
            aria-label="CheckMate Home"
            className="w-11 h-11 rounded-md overflow-hidden flex items-center justify-center bg-[#0B0D11] border border-[#282E3A] hover:border-gold transition-colors"
          >
            <Image
              src="/Crown Coin Logo Official.png"
              alt="CheckMate"
              width={40}
              height={40}
              sizes="40px"
              className="w-full h-full object-contain"
              priority
            />
          </Link>

          <nav className="flex flex-col items-center gap-1.5 w-full px-2">
            {RAIL_ITEMS.map((item) => {
              const isActive = isNavItemActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "w-full min-h-[52px] rounded-md flex flex-col items-center justify-center gap-1 text-[10px] font-stats-mono uppercase tracking-wider transition-all",
                    isActive
                      ? "bg-gold/15 text-primary border border-gold/35"
                      : "text-[#8C93A4] hover:text-text-primary hover:bg-[#141923] border border-transparent"
                  )}
                >
                  <RailIcon name={item.icon} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <Link
          href="/login"
          className="w-[60px] min-h-[44px] rounded-md flex items-center justify-center text-[10px] font-stats-mono font-semibold uppercase tracking-wider text-text-primary bg-[#141923] border border-[#1E2534] hover:border-gold/60 transition-colors"
        >
          Log In
        </Link>
      </aside>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-[#0B0E14]/95 backdrop-blur-md border-t border-[#1E2534] flex items-center justify-around px-1"
      >
        {RAIL_ITEMS.map((item) => {
          const isActive = isNavItemActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "min-w-[56px] min-h-[44px] rounded-md flex flex-col items-center justify-center gap-0.5 text-[10px] font-stats-mono uppercase tracking-wider",
                isActive ? "text-primary" : "text-[#8C93A4]"
              )}
            >
              <RailIcon name={item.icon} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
