"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import AddIcon from "@mui/icons-material/Add";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import {
  NO_TIMER_ID,
  rpToRank,
  type GameArchiveEntry,
  type Tournament,
} from "@checkmate/shared-types";
import { DecorativeBoard } from "@/components/chess/DecorativeBoard";
import { GameRail } from "@/components/landing/GameRail";
import { SearchingModal } from "@/components/matchmaking/SearchingModal";
import { useAuth } from "@/hooks/useAuth";
import { useMatchmaking } from "@/hooks/useMatchmaking";
import { createBotGame } from "@/lib/api/games";
import { getUserGameHistory } from "@/lib/api/users";
import { listTournaments } from "@/lib/api/tournaments";
import { cn } from "@/lib/utils/cn";

type PlayModeId = "play_online" | "competitive" | "online_pro" | "bot";
type PlayAsOption = "random" | "white" | "black";

const PLAY_MODES: {
  id: PlayModeId;
  title: string;
  subtitle: string;
  icon: string;
}[] = [
  { id: "play_online", title: "Play Online", subtitle: "Free 1v1 casual", icon: "/assets/icon-play-pvp.jpg" },
  { id: "competitive", title: "Competitive", subtitle: "Ranked 1v1 ELO/RP", icon: "/assets/icon-blitz.jpg" },
  { id: "online_pro", title: "Online Pro", subtitle: "Wagered Crowns", icon: "/Crown Coin Logo Official.png" },
  { id: "bot", title: "Play vs AI", subtitle: "Stockfish engine", icon: "/assets/icon-play-ai.jpg" },
];

const TIME_CONTROLS: {
  id: string;
  label: string;
  category: string;
  aiOnly?: boolean;
}[] = [
  { id: "1+0", label: "1+0", category: "Bullet" },
  { id: "3+0", label: "3+0", category: "Blitz" },
  { id: "3+2", label: "3+2", category: "Blitz" },
  { id: "10+0", label: "10+0", category: "Rapid" },
  { id: "30+0", label: "30+0", category: "Classic" },
  { id: NO_TIMER_ID, label: "∞", category: "No Timer", aiOnly: true },
];

const TC_PARAM_MAP: Record<string, string> = {
  bullet: "1+0",
  blitz: "3+0",
  rapid: "10+0",
  classic: "30+0",
};

const PRO_STAKES = [100, 250, 500, 1000] as const;

const STOCKFISH_LEVELS = [
  { id: "novice", label: "Novice", elo: "800" },
  { id: "casual", label: "Casual", elo: "1100" },
  { id: "intermediate", label: "Intermediate", elo: "1450" },
  { id: "advanced", label: "Advanced", elo: "1850" },
  { id: "grandmaster", label: "Grandmaster", elo: "2400+" },
] as const;

function formatCrownsUsd(crowns: number): string {
  return `$${(crowns / 100).toFixed(2)}`;
}

const emptySubscribe = () => () => {};

export function PlayHub() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isAuthenticated, isLoading, availableBalance } = useAuth();
  const { state, matchData, joinQueue, leaveQueue, resetState } = useMatchmaking();

  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const paramString = searchParams.toString();
  const initialMode: PlayModeId =
    searchParams.get("mode") === "ai" ? "bot" : "play_online";
  const initialTcParam = searchParams.get("tc")?.toLowerCase();
  const initialTc = (initialTcParam && TC_PARAM_MAP[initialTcParam]) || "3+0";

  const [playMode, setPlayMode] = useState<PlayModeId>(initialMode);
  const [timeControlId, setTimeControlId] = useState<string>(initialTc);
  const [prevParamString, setPrevParamString] = useState(paramString);
  const [proStake, setProStake] = useState<number>(250);
  const [aiDifficulty, setAiDifficulty] = useState<string>("casual");
  const [aiPlayAs, setAiPlayAs] = useState<PlayAsOption>("random");

  if (prevParamString !== paramString) {
    setPrevParamString(paramString);
    setPlayMode(initialMode);
    if (initialTcParam && TC_PARAM_MAP[initialTcParam]) {
      setTimeControlId(TC_PARAM_MAP[initialTcParam]);
    }
  }

  const showAuthed = mounted && !isLoading && isAuthenticated && Boolean(user);

  const recentGamesQuery = useQuery({
    queryKey: ["playhub-recent-games", user?.uid],
    enabled: Boolean(showAuthed && user?.uid),
    staleTime: 30_000,
    queryFn: async () => {
      const res = await getUserGameHistory(user!.uid, 4);
      return (res as unknown as { data?: { games?: GameArchiveEntry[] } })?.data?.games ?? [];
    },
  });

  const upcomingTournamentsQuery = useQuery({
    queryKey: ["playhub-upcoming-tournaments"],
    enabled: showAuthed,
    staleTime: 30_000,
    queryFn: async () => {
      const res = await listTournaments({
        tab: "all",
        status: "REGISTRATION_OPEN",
        limit: 2,
      });
      return res?.data?.tournaments ?? [];
    },
  });

  const botMutation = useMutation({
    mutationFn: () => createBotGame(aiDifficulty, timeControlId, aiPlayAs),
    onSuccess: ({ gameId }) => {
      router.push(`/game/${gameId}`);
    },
    onError: (err: unknown) => {
      const message =
        err && typeof err === "object" && "message" in err && typeof err.message === "string"
          ? err.message
          : "Failed to start bot game";
      toast.error(message);
    },
  });

  const handleChangePlayMode = (mode: PlayModeId) => {
    setPlayMode(mode);
    if (mode !== "bot" && timeControlId === NO_TIMER_ID) {
      setTimeControlId("3+0");
    }
  };

  const handleStartPrimaryAction = () => {
    if (isLoading) return;

    if (playMode === "bot") {
      if (!showAuthed) {
        toast.error("Sign in to play against Stockfish AI.");
        router.push("/login");
        return;
      }
      botMutation.mutate();
      return;
    }

    if (!showAuthed && (playMode === "online_pro" || playMode === "competitive")) {
      toast.error(
        playMode === "online_pro"
          ? "Sign in to play wagered Crown matches."
          : "Sign in to play ranked matches."
      );
      router.push("/login");
      return;
    }

    if (playMode === "online_pro" && availableBalance < proStake) {
      toast.error("Insufficient Crowns balance.");
      router.push("/wallet?action=deposit");
      return;
    }

    if (timeControlId === NO_TIMER_ID) {
      toast.error("No Timer is only available for Stockfish AI games.");
      return;
    }

    const stake = playMode === "online_pro" ? proStake : 0;
    joinQueue(playMode, timeControlId, stake);
  };

  const visibleTimeControls = TIME_CONTROLS.filter(
    (tc) => !tc.aiOnly || playMode === "bot"
  );

  const primaryCtaLabel = (() => {
    if (botMutation.isPending) return "Starting AI Match...";
    switch (playMode) {
      case "play_online":
        return "Play Now";
      case "competitive":
      case "online_pro":
        return "Find Match";
      case "bot":
        return "Start vs AI";
    }
  })();

  const insufficientCrowns =
    showAuthed && playMode === "online_pro" && availableBalance < proStake;

  const blitzElo = user?.elo?.blitz ?? 1200;
  const blitzRP = user?.elo?.blitzRP ?? 0;
  const rankInfo = rpToRank(blitzRP, user?.elo?.isTop500);

  const recentGames = recentGamesQuery.data ?? [];
  const upcomingTournaments: Tournament[] = upcomingTournamentsQuery.data ?? [];

  return (
    <div className="min-h-screen bg-[#161920] text-[#F4F1EA] flex flex-col">
      <GameRail />

      <SearchingModal
        state={state}
        matchData={matchData}
        onCancel={leaveQueue}
        onClose={resetState}
      />

      <main className="flex-1 md:pl-[180px] pb-24 md:pb-12 min-w-0">
        <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-7">
          {/* ABOVE THE FOLD — 2-Column 7 / 5 Layout */}
          <section
            aria-label="Play Hub"
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-9 items-start"
          >
            {/* LEFT COLUMN (7 cols): Pure Borderless Grandmaster Noir Chessboard + Live Presence Strip */}
            <div className="lg:col-span-7 min-w-0">
              <DecorativeBoard
                boardOrientation={playMode === "bot" && aiPlayAs === "black" ? "black" : "white"}
              />

              <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] sm:text-[13px] text-[#9BA3B4]">
                <span className="inline-flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full bg-[#4B9B6E] shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="font-tabular font-semibold text-[#F4F1EA]">Live</strong>{" "}
                    Arena
                  </span>
                </span>
                <span className="text-[#282E3A]" aria-hidden="true">•</span>
                <span>
                  <strong className="font-tabular font-semibold text-[#F4F1EA]">0%</strong> 1v1 Match Rake
                </span>
                <span className="text-[#282E3A]" aria-hidden="true">•</span>
                <span>
                  <strong className="font-tabular font-semibold text-[#F4F1EA]">100</strong> Crowns ={" "}
                  <strong className="font-tabular font-semibold text-[#F4F1EA]">$1.00</strong> USD
                </span>
              </div>
            </div>

            {/* RIGHT COLUMN (5 cols): Player HUD or Guest Headline + Play Mode Selector + Secondary Links */}
            <div className="lg:col-span-5 min-w-0 space-y-4">
              {!mounted || isLoading ? (
                <div className="h-[68px] rounded-xl bg-[#1E222B]/60 animate-pulse" aria-hidden="true" />
              ) : showAuthed && user ? (
                <div className="bg-[#1E222B] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4]">
                      Blitz ELO
                    </div>
                    <div className="font-tabular text-[19px] font-bold text-[#F4F1EA] leading-tight mt-0.5">
                      {blitzElo}
                    </div>
                  </div>

                  <div className="h-8 w-px bg-[#282E3A]" aria-hidden="true" />

                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4]">
                      Rank
                    </div>
                    <div className="text-[14px] font-bold text-[#F4F1EA] leading-tight mt-0.5 truncate">
                      {rankInfo.label}
                    </div>
                  </div>

                  <div className="h-8 w-px bg-[#282E3A] hidden sm:block" aria-hidden="true" />

                  <div className="flex items-center gap-2 ml-auto sm:ml-0">
                    <div className="flex items-center gap-1.5">
                      <Image
                        src="/Crown Coin Logo Official.png"
                        alt="Crowns"
                        width={20}
                        height={20}
                        className="w-5 h-5 object-contain shrink-0"
                      />
                      <div className="text-right sm:text-left">
                        <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4]">
                          Crowns
                        </div>
                        <div className="font-tabular text-[15px] font-bold text-[#F4F1EA] leading-tight mt-0.5">
                          {availableBalance.toLocaleString()}
                        </div>
                      </div>
                    </div>
                    <Link
                      href="/wallet?action=deposit"
                      className="min-h-[44px] px-2.5 rounded-lg bg-[#161920] hover:bg-[#252A36] text-[12px] font-bold text-[#C9A84C] inline-flex items-center transition-colors shrink-0"
                    >
                      + Buy
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="pt-0.5 pb-1">
                  <h1 className="font-headline-xl text-[32px] sm:text-[36px] font-bold tracking-[-0.03em] leading-[1.06] text-[#F4F1EA]">
                    Play Chess. <span className="text-[#C9A84C]">Win Crowns.</span>
                  </h1>
                  <p className="mt-2 text-[14px] sm:text-[15px] text-[#9BA3B4] leading-snug">
                    Zero-rake 1v1 Crown matches and knockout brackets. Built for serious play.
                  </p>
                </div>
              )}

              {/* INTERACTIVE PLAY MODE SELECTOR PANEL (#1E222B) */}
              <div className="bg-[#1E222B] rounded-xl p-4 sm:p-5 space-y-4">
                <div
                  className="grid grid-cols-2 gap-2"
                  role="tablist"
                  aria-label="Play mode"
                >
                  {PLAY_MODES.map((mode) => {
                    const selected = playMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => handleChangePlayMode(mode.id)}
                        className={cn(
                          "min-h-[60px] px-3 py-2.5 rounded-lg text-left flex items-center gap-2.5 transition-colors cursor-pointer",
                          selected
                            ? "bg-[#252A36] ring-1 ring-[#C9A84C]"
                            : "bg-[#161920] hover:bg-[#252A36]"
                        )}
                      >
                        <span className="w-8 h-8 rounded-[5px] overflow-hidden bg-[#0B0D11] shrink-0">
                          <Image
                            src={mode.icon}
                            alt=""
                            width={32}
                            height={32}
                            sizes="32px"
                            className="w-full h-full object-cover"
                          />
                        </span>
                        <div className="min-w-0">
                          <div
                            className={cn(
                              "text-[13px] font-bold leading-tight truncate",
                              selected ? "text-[#F4F1EA]" : "text-[#F4F1EA]/90"
                            )}
                          >
                            {mode.title}
                          </div>
                          <div className="text-[11px] text-[#9BA3B4] leading-tight mt-0.5 truncate">
                            {mode.subtitle}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Online Pro Stakes */}
                {playMode === "online_pro" && (
                  <div className="space-y-2.5 pt-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4]">
                        Crown Stake
                      </span>
                      <span className="text-[11px] font-medium text-[#9BA3B4]">
                        Winner takes <span className="text-[#F4F1EA] font-semibold">100%</span> • 0% rake
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Match stake">
                      {PRO_STAKES.map((stake) => {
                        const active = proStake === stake;
                        return (
                          <button
                            key={stake}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setProStake(stake)}
                            className={cn(
                              "min-h-[44px] px-1.5 rounded-lg flex items-center justify-center gap-1 transition-colors cursor-pointer",
                              active
                                ? "bg-[#252A36] ring-1 ring-[#C9A84C] text-[#C9A84C]"
                                : "bg-[#161920] hover:bg-[#252A36] text-[#F4F1EA]"
                            )}
                          >
                            <Image
                              src="/Crown Coin Logo Official.png"
                              alt=""
                              width={14}
                              height={14}
                              className="w-3.5 h-3.5 object-contain shrink-0"
                            />
                            <span className="font-tabular text-[13px] font-bold">
                              {stake.toLocaleString()}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="bg-[#161920] rounded-lg px-3 py-2 flex items-center justify-between text-[12px]">
                      <span className="text-[#9BA3B4]">Winner Payout</span>
                      <span className="font-tabular font-semibold text-[#C9A84C] inline-flex items-center gap-1.5">
                        <Image
                          src="/Crown Coin Logo Official.png"
                          alt=""
                          width={14}
                          height={14}
                          className="w-3.5 h-3.5 object-contain"
                        />
                        {(proStake * 2).toLocaleString()} Crowns ({formatCrownsUsd(proStake * 2)})
                      </span>
                    </div>

                    {insufficientCrowns && (
                      <div className="flex items-center justify-between gap-2 text-[12px] text-[#E07A7F]">
                        <span>Insufficient balance for this stake.</span>
                        <Link
                          href="/wallet?action=deposit"
                          className="min-h-[44px] px-2 inline-flex items-center font-semibold text-[#C9A84C] underline underline-offset-2"
                        >
                          Buy Crowns
                        </Link>
                      </div>
                    )}
                  </div>
                )}

                {/* Stockfish AI Settings */}
                {playMode === "bot" && (
                  <div className="space-y-3 pt-0.5">
                    <div>
                      <label
                        htmlFor="stockfish-difficulty"
                        className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4] mb-1.5"
                      >
                        Stockfish Difficulty
                      </label>
                      <div className="relative">
                        <select
                          id="stockfish-difficulty"
                          value={aiDifficulty}
                          onChange={(e) => setAiDifficulty(e.target.value)}
                          className="w-full min-h-[44px] appearance-none bg-[#161920] hover:bg-[#252A36] text-[#F4F1EA] text-[13px] font-semibold rounded-lg pl-3.5 pr-10 border border-[#282E3A] cursor-pointer"
                        >
                          {STOCKFISH_LEVELS.map((lvl) => (
                            <option key={lvl.id} value={lvl.id} className="bg-[#161920] text-[#F4F1EA]">
                              {lvl.label} — {lvl.elo} ELO
                            </option>
                          ))}
                        </select>
                        <ExpandMoreIcon
                          sx={{ fontSize: 18 }}
                          className="pointer-events-none text-[#9BA3B4] absolute right-3 top-1/2 -translate-y-1/2"
                          aria-hidden="true"
                        />
                      </div>
                    </div>

                    <div>
                      <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4] mb-1.5">
                        Play As
                      </span>
                      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Play as color">
                        {(["random", "white", "black"] as PlayAsOption[]).map((side) => {
                          const active = aiPlayAs === side;
                          return (
                            <button
                              key={side}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => setAiPlayAs(side)}
                              className={cn(
                                "min-h-[44px] rounded-lg text-[13px] font-semibold capitalize flex items-center justify-center gap-2 transition-colors cursor-pointer",
                                active
                                  ? "bg-[#252A36] ring-1 ring-[#C9A84C] text-[#F4F1EA]"
                                  : "bg-[#161920] hover:bg-[#252A36] text-[#9BA3B4]"
                              )}
                            >
                              <span
                                className={cn(
                                  "w-3 h-3 rounded-full border shrink-0",
                                  side === "white"
                                    ? "bg-[#F4F1EA] border-[#9BA3B4]"
                                    : side === "black"
                                    ? "bg-[#101216] border-[#9BA3B4]"
                                    : "border-[#9BA3B4]"
                                )}
                                style={
                                  side === "random"
                                    ? { background: "linear-gradient(90deg, #F4F1EA 50%, #101216 50%)" }
                                    : undefined
                                }
                                aria-hidden="true"
                              />
                              <span>{side}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Lichess-style Numeral Time Control Grid */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4]">
                      Time Control
                    </span>
                    {playMode === "competitive" && (
                      <span className="text-[11px] font-medium text-[#9BA3B4]">
                        Rated ELO &amp; Season RP
                      </span>
                    )}
                    {playMode === "play_online" && (
                      <span className="text-[11px] font-medium text-[#9BA3B4]">
                        Unrated • Free to play
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-6 gap-2" role="radiogroup" aria-label="Time control">
                    {visibleTimeControls.map((tc, index) => {
                      const active = timeControlId === tc.id;
                      const spanClass =
                        visibleTimeControls.length === 5 && index >= 3
                          ? "col-span-3"
                          : "col-span-2";

                      return (
                        <button
                          key={tc.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setTimeControlId(tc.id)}
                          className={cn(
                            spanClass,
                            "min-h-[58px] rounded-lg px-2 py-2 flex flex-col items-center justify-center transition-colors cursor-pointer",
                            active
                              ? "bg-[#252A36] ring-1 ring-[#C9A84C]"
                              : "bg-[#161920] hover:bg-[#252A36]"
                          )}
                        >
                          <span
                            className={cn(
                              "font-tabular text-[18px] font-bold leading-none",
                              active ? "text-[#C9A84C]" : "text-[#F4F1EA]"
                            )}
                          >
                            {tc.label}
                          </span>
                          <span className="text-[11px] font-medium text-[#9BA3B4] mt-1 leading-none">
                            {tc.category}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Single Dominant 3D-Lip Antique Gold Primary CTA */}
                <div className="pt-1 pb-[5px]">
                  <button
                    type="button"
                    disabled={botMutation.isPending || isLoading}
                    onClick={handleStartPrimaryAction}
                    className="btn-gold-3d w-full min-h-[52px] rounded-xl px-5 text-[16px] font-bold tracking-[-0.01em] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <span>{primaryCtaLabel}</span>
                    {playMode === "online_pro" && (
                      <span className="font-tabular text-[14px] font-bold opacity-90">
                        • {proStake.toLocaleString()} Crowns
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* Subtle Secondary Links Below Play Panel */}
              <div className="space-y-2">
                <Link
                  href="/tournaments"
                  className="w-full min-h-[60px] bg-[#1E222B] hover:bg-[#252A36] rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-[6px] overflow-hidden bg-[#0B0D11] shrink-0">
                      <Image
                        src="/assets/icon-tournaments.jpg"
                        alt=""
                        width={36}
                        height={36}
                        sizes="36px"
                        className="w-full h-full object-cover"
                      />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[14px] font-bold text-[#F4F1EA] leading-tight">
                        Knockout Tournaments
                      </div>
                      <div className="text-[12px] text-[#9BA3B4] mt-0.5 truncate">
                        Official &amp; community brackets • 5% entry fee
                      </div>
                    </div>
                  </div>
                  <ChevronRightIcon sx={{ fontSize: 18 }} className="text-[#9BA3B4] shrink-0" aria-hidden="true" />
                </Link>

                <div className="flex items-center justify-between px-1 gap-2">
                  <span className="text-[12px] text-[#9BA3B4] truncate">
                    Running a club event or wager bracket?
                  </span>
                  <Link
                    href="/tournaments"
                    className="min-h-[44px] px-2 inline-flex items-center gap-1 text-[13px] font-semibold text-[#C9A84C] hover:text-[#D4B45B] transition-colors shrink-0"
                  >
                    <AddIcon sx={{ fontSize: 15 }} aria-hidden="true" />
                    <span>Host a Bracket</span>
                  </Link>
                </div>
              </div>
            </div>
          </section>

          {/* BELOW THE FOLD — Logged-In View Only */}
          {showAuthed && user && (
            <section
              aria-label="Recent Matches and Upcoming Tournaments"
              className="mt-10 pt-8 border-t border-[#282E3A] grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-9"
            >
              {/* LEFT: Recent Matches */}
              <div className="lg:col-span-7 min-w-0">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-[16px] font-bold tracking-[-0.01em] text-[#F4F1EA]">
                    Recent Matches
                  </h2>
                  <Link
                    href="/profile/me"
                    className="min-h-[44px] px-2 inline-flex items-center text-[12px] font-semibold text-[#9BA3B4] hover:text-[#F4F1EA] transition-colors"
                  >
                    Full history
                  </Link>
                </div>

                {recentGamesQuery.isLoading ? (
                  <div className="bg-[#1E222B] rounded-xl p-4 space-y-3 animate-pulse">
                    <div className="h-12 rounded bg-[#252A36]" />
                    <div className="h-12 rounded bg-[#252A36]" />
                  </div>
                ) : recentGamesQuery.isError ? (
                  <div className="bg-[#1E222B] rounded-xl p-6 text-center space-y-3">
                    <p className="text-[13px] text-[#E07A7F]">
                      Couldn&apos;t load recent matches right now.
                    </p>
                    <button
                      type="button"
                      onClick={() => void recentGamesQuery.refetch()}
                      className="min-h-[44px] px-4 rounded-lg bg-[#252A36] hover:bg-[#2E3544] text-[13px] font-semibold text-[#F4F1EA] cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                ) : recentGames.length === 0 ? (
                  <div className="bg-[#1E222B] rounded-xl p-6 text-center text-[13px] text-[#9BA3B4]">
                    No completed matches yet — start a game above to build your match history.
                  </div>
                ) : (
                  <div className="bg-[#1E222B] rounded-xl divide-y divide-[#282E3A]">
                    {recentGames.map((g) => {
                      const isWin = g.result === "win";
                      const isDraw = g.result === "draw";
                      const opponentName = g.opponent?.displayName || "Opponent";
                      const opponentElo = g.opponent?.elo;
                      const resultLabel = isDraw ? "DRAW" : isWin ? "WIN" : "LOSS";

                      return (
                        <div
                          key={g.id}
                          className="px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-[#252A36]/55 transition-colors first:rounded-t-xl last:rounded-b-xl"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[14px] font-semibold text-[#F4F1EA] truncate">
                                {opponentName}
                              </span>
                              {typeof opponentElo === "number" && (
                                <span className="font-tabular text-[12px] text-[#9BA3B4] shrink-0">
                                  ({opponentElo})
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 text-[12px] text-[#9BA3B4]">
                              <span className="font-tabular font-semibold text-[#F4F1EA]/85">
                                {g.timeControlId}
                              </span>
                              <span aria-hidden="true">•</span>
                              <span className="capitalize truncate">{g.timeControlCategory}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 ml-auto">
                            <span
                              className={cn(
                                "px-2 py-1 rounded text-[11px] font-tabular font-bold tracking-wider",
                                isWin
                                  ? "bg-[#4B9B6E]/15 text-[#67C28D]"
                                  : isDraw
                                  ? "bg-[#282E3A] text-[#9BA3B4]"
                                  : "bg-[#C2555A]/15 text-[#E07A7F]"
                              )}
                            >
                              {resultLabel}
                            </span>

                            {g.stakeAmountCrowns > 0 && (
                              <span
                                className={cn(
                                  "font-tabular text-[13px] font-semibold inline-flex items-center gap-1",
                                  isWin ? "text-[#C9A84C]" : "text-[#9BA3B4]"
                                )}
                              >
                                <Image
                                  src="/Crown Coin Logo Official.png"
                                  alt=""
                                  width={14}
                                  height={14}
                                  className="w-3.5 h-3.5 object-contain shrink-0"
                                />
                                {isWin ? `+${g.netCrownsWon}` : g.netCrownsWon}
                              </span>
                            )}

                            <Link
                              href={`/game/${g.id}`}
                              className="min-h-[44px] px-3.5 rounded-lg bg-[#161920] hover:bg-[#252A36] text-[12px] font-semibold text-[#F4F1EA] inline-flex items-center transition-colors"
                            >
                              Review
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* RIGHT: Live Upcoming Tournaments */}
              <div className="lg:col-span-5 min-w-0">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-[16px] font-bold tracking-[-0.01em] text-[#F4F1EA]">
                    Live Upcoming Tournaments
                  </h2>
                  <Link
                    href="/tournaments"
                    className="min-h-[44px] px-2 inline-flex items-center text-[12px] font-semibold text-[#9BA3B4] hover:text-[#F4F1EA] transition-colors"
                  >
                    All brackets
                  </Link>
                </div>

                {upcomingTournamentsQuery.isLoading ? (
                  <div className="bg-[#1E222B] rounded-xl p-4 h-36 animate-pulse" />
                ) : upcomingTournamentsQuery.isError ? (
                  <div className="bg-[#1E222B] rounded-xl p-6 text-center space-y-3">
                    <p className="text-[13px] text-[#E07A7F]">
                      Couldn&apos;t load upcoming brackets right now.
                    </p>
                    <button
                      type="button"
                      onClick={() => void upcomingTournamentsQuery.refetch()}
                      className="min-h-[44px] px-4 rounded-lg bg-[#252A36] hover:bg-[#2E3544] text-[13px] font-semibold text-[#F4F1EA] cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                ) : upcomingTournaments.length === 0 ? (
                  <div className="bg-[#1E222B] rounded-xl p-6 text-center space-y-3">
                    <p className="text-[13px] text-[#9BA3B4]">
                      No open brackets right now.
                    </p>
                    <Link
                      href="/tournaments"
                      className="min-h-[44px] px-4 rounded-lg bg-[#252A36] hover:bg-[#2E3544] text-[13px] font-semibold text-[#C9A84C] inline-flex items-center"
                    >
                      Host the First Bracket
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {upcomingTournaments.map((t) => {
                      const fillPct = Math.min(
                        100,
                        Math.round((t.playerCount / Math.max(1, t.bracketSize)) * 100)
                      );
                      return (
                        <div key={t.id} className="bg-[#1E222B] rounded-xl p-4 space-y-3">
                          <div className="flex items-start gap-3">
                            <span className="w-9 h-9 rounded-[6px] overflow-hidden bg-[#0B0D11] shrink-0 mt-0.5">
                              <Image
                                src="/assets/icon-tournaments.jpg"
                                alt=""
                                width={36}
                                height={36}
                                sizes="36px"
                                className="w-full h-full object-cover"
                              />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className={cn(
                                    "px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider",
                                    t.isOfficial
                                      ? "bg-[#C9A84C]/15 text-[#C9A84C]"
                                      : "bg-[#282E3A] text-[#9BA3B4]"
                                  )}
                                >
                                  {t.isOfficial ? "Official" : "Community"}
                                </span>
                                <span className="font-tabular text-[11px] text-[#9BA3B4]">
                                  {t.timeControlId}
                                </span>
                              </div>
                              <h3 className="text-[14px] font-bold text-[#F4F1EA] leading-snug mt-1 truncate">
                                {t.title}
                              </h3>
                            </div>
                          </div>

                          <div className="flex items-end justify-between gap-3 pt-1">
                            <div className="grid grid-cols-3 gap-3 flex-1 min-w-0">
                              <div>
                                <div className="text-[10px] uppercase tracking-[0.06em] text-[#9BA3B4]">
                                  Entry
                                </div>
                                <div className="font-tabular text-[13px] font-semibold text-[#F4F1EA] mt-0.5">
                                  {t.entryFeeCrowns === 0 ? "Free" : t.entryFeeCrowns.toLocaleString()}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] uppercase tracking-[0.06em] text-[#9BA3B4]">
                                  Pool
                                </div>
                                <div className="font-tabular text-[13px] font-semibold text-[#C9A84C] mt-0.5">
                                  {t.totalEscrowPotCrowns.toLocaleString()}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] uppercase tracking-[0.06em] text-[#9BA3B4]">
                                  Players
                                </div>
                                <div className="font-tabular text-[13px] font-semibold text-[#F4F1EA] mt-0.5">
                                  {t.playerCount}/{t.bracketSize}
                                </div>
                              </div>
                            </div>

                            <Link
                              href="/tournaments"
                              className="min-h-[44px] px-4 rounded-lg bg-[#252A36] hover:bg-[#2E3544] text-[13px] font-semibold text-[#F4F1EA] inline-flex items-center shrink-0 transition-colors"
                            >
                              View
                            </Link>
                          </div>

                          <div className="h-1 w-full bg-[#161920] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#C9A84C] rounded-full transition-all duration-300"
                              style={{ width: `${fillPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
