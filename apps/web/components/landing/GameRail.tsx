"use client";

import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import MoreHorizIcon from "@mui/icons-material/MoreHoriz";
import LogoutIcon from "@mui/icons-material/Logout";
import SettingsIcon from "@mui/icons-material/Settings";
import AddIcon from "@mui/icons-material/Add";
import PersonIcon from "@mui/icons-material/Person";
import {
  CheckMateCrownIcon,
  WalletCardIcon,
  PlayerProfileIcon,
  BlitzBoltIcon,
  TournamentBracketIcon,
} from "@/components/icons/CheckMateIcons";
import { useAuth } from "@/hooks/useAuth";
import { signOut } from "@/lib/firebase/auth";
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
  { label: "Play", mobileLabel: "Play", href: "/", assetSrc: "/assets/icon-play-pvp.jpg", icon: "play", showOnMobile: true },
  { label: "Tournaments", mobileLabel: "Brackets", href: "/tournaments", assetSrc: "/assets/icon-tournaments.jpg", icon: "tournaments", showOnMobile: true },
  { label: "Play vs AI", mobileLabel: "AI", href: "/play?mode=ai", assetSrc: "/assets/icon-play-ai.jpg", icon: "ai", showOnMobile: false },
  { label: "Leaderboard", mobileLabel: "Ranks", href: "/leaderboard", assetSrc: "/Crown Coin Logo Official.png", icon: "leaderboard", showOnMobile: true },
  { label: "Wallet", mobileLabel: "Wallet", href: "/wallet", assetSrc: "/assets/icon-wallet.jpg", icon: "wallet", showOnMobile: true },
  { label: "Profile", mobileLabel: "Profile", href: "/profile/me", icon: "profile", showOnMobile: true },
];

function isNavItemActive(pathname: string, href: string, modeParam: string | null): boolean {
  if (href === "/play?mode=ai") {
    return (pathname === "/" || pathname === "/play") && modeParam === "ai";
  }
  if (href === "/") {
    if ((pathname === "/" || pathname === "/play") && modeParam === "ai") return false;
    return pathname === "/" || pathname === "/play" || pathname === "/dashboard";
  }
  const baseHref = href.split("?")[0];
  return pathname === baseHref || pathname.startsWith(`${baseHref}/`);
}

function getInitials(displayName?: string | null): string {
  if (!displayName?.trim()) return "CM";
  const parts = displayName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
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

interface GameRailProps {
  showMobileHeader?: boolean;
}

const emptySubscribe = () => () => {};

function GameRailInner({ showMobileHeader = true }: GameRailProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const modeParam = searchParams.get("mode");
  const router = useRouter();
  const { user, isAuthenticated, isLoading, clear } = useAuth();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const handleSignOut = async () => {
    setMenuOpen(false);
    try {
      await signOut();
    } finally {
      clear();
      router.push("/");
    }
  };

  const mobileItems = RAIL_ITEMS.filter((item) => item.showOnMobile);
  const showAuthed = mounted && !isLoading && isAuthenticated && Boolean(user);
  const crownBalance = user?.wallet?.availableBalance ?? 0;

  return (
    <>
      {/* Desktop Chess.com-style 180px Matte Left Navigation Rail (#101216) */}
      <aside
        aria-label="Primary navigation"
        className="hidden md:flex fixed inset-y-0 left-0 z-40 w-[180px] flex-col bg-[#101216] border-r border-[#282E3A]"
      >
        {/* Brand Logo */}
        <div className="px-4 pt-5 pb-4 shrink-0">
          <Link
            href="/"
            aria-label="CheckMate Home"
            className="w-full min-h-[44px] flex items-center"
          >
            <Image
              src="/logo2.png"
              alt="CheckMate"
              width={144}
              height={28}
              sizes="144px"
              className="w-[140px] h-auto object-contain"
              priority
            />
          </Link>
        </div>

        {/* Primary Nav Items */}
        <nav className="flex-1 px-2.5 space-y-1 overflow-y-auto">
          {RAIL_ITEMS.map((item) => {
            const isActive = isNavItemActive(pathname, item.href, modeParam);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative w-full min-h-[44px] px-2.5 rounded-lg flex items-center gap-2.5 text-[14px] font-semibold transition-colors",
                  isActive
                    ? "bg-[#1E222B] text-[#F4F1EA]"
                    : "text-[#9BA3B4] hover:bg-[#181C24] hover:text-[#F4F1EA]"
                )}
              >
                {isActive && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-[#C9A84C]"
                    aria-hidden="true"
                  />
                )}
                {item.assetSrc ? (
                  <span className="w-6 h-6 rounded-[4px] overflow-hidden bg-[#0B0D11] shrink-0">
                    <Image
                      src={item.assetSrc}
                      alt=""
                      width={24}
                      height={24}
                      sizes="24px"
                      className={cn(
                        "w-full h-full object-cover transition-opacity",
                        isActive ? "opacity-100" : "opacity-85"
                      )}
                    />
                  </span>
                ) : item.icon === "profile" ? (
                  <span className="w-6 h-6 rounded-md bg-[#252A36] border border-[#282E3A] flex items-center justify-center text-[10px] font-bold text-[#F4F1EA] shrink-0">
                    {showAuthed ? getInitials(user?.displayName) : <PersonIcon sx={{ fontSize: 14 }} className="text-[#9BA3B4]" />}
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

        {/* Bottom Auth / Compact Player Card */}
        <div className="p-3 border-t border-[#282E3A] shrink-0">
          {!mounted || isLoading ? (
            <div className="min-h-[56px] rounded-lg bg-[#1E222B]/60 animate-pulse" aria-hidden="true" />
          ) : showAuthed && user ? (
            <div ref={menuRef} className="relative">
              {menuOpen && (
                <div className="absolute bottom-full left-0 right-0 mb-2 bg-[#1E222B] border border-[#282E3A] rounded-lg p-1.5 space-y-1 z-50 shadow-xl">
                  <Link
                    href="/profile/me"
                    onClick={() => setMenuOpen(false)}
                    className="w-full min-h-[44px] px-2.5 rounded-md flex items-center gap-2 text-xs font-medium text-[#F4F1EA] hover:bg-[#252A36]"
                  >
                    <PersonIcon sx={{ fontSize: 16 }} className="text-[#9BA3B4]" />
                    <span>Player Profile</span>
                  </Link>
                  <Link
                    href="/wallet?action=deposit"
                    onClick={() => setMenuOpen(false)}
                    className="w-full min-h-[44px] px-2.5 rounded-md flex items-center gap-2 text-xs font-medium text-[#C9A84C] hover:bg-[#252A36]"
                  >
                    <AddIcon sx={{ fontSize: 16 }} />
                    <span>Buy Crowns</span>
                  </Link>
                  <Link
                    href="/settings"
                    onClick={() => setMenuOpen(false)}
                    className="w-full min-h-[44px] px-2.5 rounded-md flex items-center gap-2 text-xs font-medium text-[#F4F1EA] hover:bg-[#252A36]"
                  >
                    <SettingsIcon sx={{ fontSize: 16 }} className="text-[#9BA3B4]" />
                    <span>Settings</span>
                  </Link>
                  <div className="h-px bg-[#282E3A] my-1" />
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="w-full min-h-[44px] px-2.5 rounded-md flex items-center gap-2 text-xs font-medium text-[#9BA3B4] hover:bg-[#252A36] hover:text-[#F4F1EA] cursor-pointer"
                  >
                    <LogoutIcon sx={{ fontSize: 16 }} />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}

              <div className="bg-[#1E222B] rounded-lg p-2 flex items-center gap-1.5">
                <Link
                  href="/profile/me"
                  className="flex items-center gap-2 min-w-0 flex-1 min-h-[44px]"
                >
                  <span className="w-8 h-8 rounded-md overflow-hidden bg-[#2B3345] border border-[#C9A84C]/35 flex items-center justify-center text-xs font-bold text-[#F4F1EA] shrink-0">
                    {user.avatarUrl ? (
                      <Image
                        src={user.avatarUrl}
                        alt=""
                        width={32}
                        height={32}
                        unoptimized
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      getInitials(user.displayName)
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[12px] font-semibold text-[#F4F1EA] truncate leading-tight">
                      {user.displayName || "Player"}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1">
                      <Image
                        src="/Crown Coin Logo Official.png"
                        alt="Crowns"
                        width={14}
                        height={14}
                        className="w-3.5 h-3.5 object-contain shrink-0"
                      />
                      <span className="font-tabular text-[11px] font-semibold text-[#C9A84C] leading-none">
                        {crownBalance.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </Link>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  className="min-h-[44px] w-7 rounded-md flex items-center justify-center text-[#9BA3B4] hover:text-[#F4F1EA] hover:bg-[#252A36] transition-colors shrink-0 cursor-pointer"
                  aria-label="Account menu"
                  aria-expanded={menuOpen}
                >
                  <MoreHorizIcon sx={{ fontSize: 18 }} />
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <Link
                href="/register"
                className="btn-gold-3d-sm w-full min-h-[44px] rounded-lg flex items-center justify-center text-[14px] font-bold tracking-tight"
              >
                Sign Up
              </Link>
              <Link
                href="/login"
                className="w-full min-h-[44px] rounded-lg bg-[#1E222B] hover:bg-[#252A36] text-[#F4F1EA] text-[14px] font-semibold flex items-center justify-center transition-colors"
              >
                Log In
              </Link>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Top Header (< md, fits 360px cleanly) */}
      {showMobileHeader && (
        <header className="md:hidden sticky top-0 z-30 bg-[#101216] border-b border-[#282E3A] px-3 py-2 flex items-center justify-between gap-2">
          <Link
            href="/"
            className="min-h-[44px] flex items-center shrink-0"
            aria-label="CheckMate Home"
          >
            <Image
              src="/logo2.png"
              alt="CheckMate"
              width={118}
              height={24}
              sizes="118px"
              className="h-[22px] w-auto object-contain"
              priority
            />
          </Link>

          <div className="flex items-center gap-1.5 shrink-0">
            {!mounted || isLoading ? (
              <div className="w-24 h-10 rounded-lg bg-[#1E222B]/60 animate-pulse" aria-hidden="true" />
            ) : showAuthed && user ? (
              <Link
                href="/wallet?action=deposit"
                className="min-h-[44px] px-2.5 rounded-lg bg-[#1E222B] hover:bg-[#252A36] flex items-center gap-1.5 transition-colors"
                aria-label="Crown balance"
              >
                <Image
                  src="/Crown Coin Logo Official.png"
                  alt=""
                  width={16}
                  height={16}
                  className="w-4 h-4 object-contain"
                />
                <span className="font-tabular text-[13px] font-semibold text-[#F4F1EA]">
                  {crownBalance.toLocaleString()}
                </span>
                <span className="text-[11px] font-semibold text-[#C9A84C] pl-0.5">+</span>
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="min-h-[44px] px-3 rounded-lg bg-[#1E222B] hover:bg-[#252A36] text-[13px] font-semibold text-[#F4F1EA] flex items-center"
                >
                  Log In
                </Link>
                <Link
                  href="/register"
                  className="btn-gold-3d-sm min-h-[44px] px-3.5 rounded-lg text-[13px] font-bold flex items-center"
                >
                  Sign Up
                </Link>
              </>
            )}
          </div>
        </header>
      )}

      {/* Mobile Fixed 5-Tab Bottom Bar (< md) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#101216] border-t border-[#282E3A] grid grid-cols-5"
      >
        {mobileItems.map((item) => {
          const isActive = isNavItemActive(pathname, item.href, modeParam);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "relative min-h-[58px] flex flex-col items-center justify-center gap-1 px-1 transition-colors",
                isActive ? "text-[#F4F1EA]" : "text-[#9BA3B4]"
              )}
            >
              {isActive && (
                <span
                  className="absolute top-0 inset-x-3 h-[2px] bg-[#C9A84C] rounded-b"
                  aria-hidden="true"
                />
              )}
              {item.assetSrc ? (
                <span className="w-5 h-5 rounded-[3px] overflow-hidden bg-[#0B0D11]">
                  <Image
                    src={item.assetSrc}
                    alt=""
                    width={20}
                    height={20}
                    sizes="20px"
                    className={cn("w-full h-full object-cover", isActive ? "opacity-100" : "opacity-75")}
                  />
                </span>
              ) : item.icon === "profile" ? (
                <span className="w-5 h-5 rounded bg-[#252A36] border border-[#282E3A] flex items-center justify-center text-[9px] font-bold text-[#F4F1EA]">
                  {showAuthed ? getInitials(user?.displayName) : <PersonIcon sx={{ fontSize: 12 }} className="text-[#9BA3B4]" />}
                </span>
              ) : (
                <FallbackGlyph name={item.icon} />
              )}
              <span className="text-[11px] font-semibold leading-none">{item.mobileLabel}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}

export function GameRail(props: GameRailProps) {
  return (
    <Suspense fallback={null}>
      <GameRailInner {...props} />
    </Suspense>
  );
}
