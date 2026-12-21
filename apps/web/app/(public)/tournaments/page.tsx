"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Tournament, TournamentMatch } from "@checkmate/shared-types";
import { GameRail } from "@/components/landing/GameRail";
import { CreateTournamentModal } from "@/components/tournaments/CreateTournamentModal";
import { TournamentBracketIcon, CheckMateCrownIcon } from "@/components/icons/CheckMateIcons";
import {
  TournamentTab,
  listTournaments,
  registerForTournament,
} from "@/lib/api/tournaments";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils/cn";

const TABS: { id: Exclude<TournamentTab, "all">; label: string }[] = [
  { id: "official", label: "Official" },
  { id: "community", label: "Community" },
  { id: "mine", label: "My Brackets" },
];

function BracketNode({ match, playerNameMap }: { match: TournamentMatch; playerNameMap: Map<string, string> }) {
  const whiteName = match.whiteUid ? playerNameMap.get(match.whiteUid) ?? "Player" : "TBD";
  const blackName = match.blackUid ? playerNameMap.get(match.blackUid) ?? "Player" : match.isBye ? "BYE" : "TBD";

  return (
    <div className="rounded bg-surface border border-[#1E2534] overflow-hidden text-xs font-stats-mono">
      <div
        className={cn(
          "px-2.5 py-1.5 flex items-center justify-between gap-2 border-b border-[#1E2534]",
          match.winnerUid === match.whiteUid && match.winnerUid ? "text-primary font-bold" : "text-text-primary"
        )}
      >
        <span className="truncate">{whiteName}</span>
        {match.winnerUid === match.whiteUid && match.winnerUid && <span>W</span>}
      </div>
      <div
        className={cn(
          "px-2.5 py-1.5 flex items-center justify-between gap-2",
          match.winnerUid === match.blackUid && match.winnerUid ? "text-primary font-bold" : "text-[#9BA3B4]"
        )}
      >
        <span className="truncate">{blackName}</span>
        {match.winnerUid === match.blackUid && match.winnerUid && <span>W</span>}
      </div>
    </div>
  );
}

function TournamentBracketPreview({ tournament }: { tournament: Tournament }) {
  if (!tournament.matches.length) return null;

  const playerNameMap = new Map<string, string>();
  tournament.players.forEach((p) => playerNameMap.set(p.uid, p.displayName));

  const maxRound = Math.max(...tournament.matches.map((m) => m.round));
  const rounds = Array.from({ length: maxRound }, (_, i) => i + 1);

  return (
    <div className="rounded-md bg-[#141923] border border-[#1E2534] p-4 space-y-3 overflow-x-auto">
      <div className="flex items-center justify-between">
        <h3 className="font-headline-md text-sm font-bold text-text-primary flex items-center gap-2">
          <TournamentBracketIcon size={16} className="text-primary" />
          Live Bracket — {tournament.title}
        </h3>
        <span className="text-[11px] font-stats-mono text-[#8C93A4] uppercase">{tournament.status}</span>
      </div>

      <div className="flex gap-4 min-w-[520px]">
        {rounds.map((r) => {
          const roundMatches = tournament.matches.filter((m) => m.round === r);
          const label =
            r === maxRound ? "Final" : r === maxRound - 1 ? "Semifinals" : `Round ${r}`;
          return (
            <div key={r} className="flex-1 min-w-[160px] space-y-2">
              <div className="text-[10px] font-stats-mono uppercase tracking-wider text-[#8C93A4]">
                {label}
              </div>
              <div className="flex flex-col justify-around gap-3">
                {roundMatches.map((m) => (
                  <BracketNode key={m.id} match={m} playerNameMap={playerNameMap} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function TournamentsPage() {
  const { user, isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<Exclude<TournamentTab, "all">>("official");
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const canFetch = activeTab !== "mine" || isAuthenticated;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["tournaments", activeTab],
    queryFn: () => listTournaments({ tab: activeTab, limit: 20 }),
    enabled: canFetch,
    staleTime: 25_000,
  });

  const joinMutation = useMutation({
    mutationFn: (tournamentId: string) => registerForTournament(tournamentId),
    onSuccess: () => {
      toast.success("You're locked into the bracket!");
      queryClient.invalidateQueries({ queryKey: ["tournaments"] });
    },
    onError: (err: unknown) => {
      const message =
        (err as { message?: string })?.message ||
        "Could not join tournament";
      toast.error(message);
    },
  });

  const tournaments = data?.data?.tournaments ?? [];
  const featured = tournaments[0] ?? null;
  const rest = tournaments.slice(1);

  return (
    <div className="min-h-screen bg-surface text-text-primary flex flex-col">
      <GameRail />

      <main className="flex-1 md:pl-[76px] pb-24 md:pb-12">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10 pt-8 space-y-6">
          {/* Header */}
          <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <h1 className="font-headline-lg text-3xl font-bold tracking-tight flex items-center gap-2.5">
                <CheckMateCrownIcon size={28} className="text-primary" />
                Tournaments
              </h1>
              <p className="text-xs font-stats-mono text-[#9BA3B4] tracking-wide">
                Single-Elimination Knockout • Strict Escrow • 5% Entry Fee • Auto Payouts
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                if (!isAuthenticated) {
                  toast.error("Please sign in to host a tournament.");
                  return;
                }
                setIsCreateOpen(true);
              }}
              className="min-h-[44px] px-4 rounded border border-gold/60 text-primary hover:bg-gold/10 font-headline-md text-xs font-bold uppercase tracking-wider transition-colors self-start sm:self-auto"
            >
              + Host a Tournament
            </button>
          </header>

          {/* Segmented Tabs */}
          <div className="flex w-full sm:inline-flex sm:w-auto overflow-x-auto rounded-md bg-[#141923] border border-[#1E2534] p-1 gap-1">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "min-h-[44px] px-4 rounded text-xs font-headline-md font-bold transition-colors whitespace-nowrap",
                  activeTab === tab.id
                    ? "bg-gold text-surface shadow-[0_2px_0_#7D6530]"
                    : "text-[#9BA3B4] hover:text-text-primary"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Unauthenticated prompt on My Brackets */}
          {activeTab === "mine" && !isAuthenticated ? (
            <div className="rounded-md bg-[#141923] border border-[#1E2534] p-10 text-center space-y-3">
              <h2 className="font-headline-md text-lg font-bold">Sign in to view your brackets</h2>
              <p className="text-xs text-[#9BA3B4]">
                Track your active Single-Elimination matches and escrow payouts.
              </p>
              <Link
                href="/login"
                className="inline-flex min-h-[44px] px-6 items-center justify-center rounded bg-gold text-surface font-headline-md text-sm font-bold"
              >
                Sign In
              </Link>
            </div>
          ) : isLoading ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-40 rounded-md bg-[#141923] border border-[#1E2534]" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="h-36 rounded-md bg-[#141923] border border-[#1E2534]" />
                <div className="h-36 rounded-md bg-[#141923] border border-[#1E2534]" />
                <div className="h-36 rounded-md bg-[#141923] border border-[#1E2534]" />
              </div>
            </div>
          ) : isError ? (
            <div className="rounded-md bg-[#141923] border border-error/40 p-8 text-center space-y-3">
              <p className="text-sm text-text-primary">Could not load tournaments right now.</p>
              <button
                type="button"
                onClick={() => refetch()}
                className="min-h-[44px] px-5 rounded bg-gold text-surface font-headline-md text-xs font-bold"
              >
                Retry
              </button>
            </div>
          ) : tournaments.length === 0 ? (
            <div className="rounded-md bg-[#141923] border border-[#1E2534] p-12 text-center space-y-3">
              <TournamentBracketIcon size={36} className="text-gold/60 mx-auto" />
              <h2 className="font-headline-md text-lg font-bold">No tournaments here yet</h2>
              <p className="text-xs text-[#9BA3B4] max-w-md mx-auto">
                Be the first to launch a Single-Elimination Knockout bracket for Crowns or a free community freeroll.
              </p>
              <button
                type="button"
                onClick={() => {
                  if (!isAuthenticated) {
                    toast.error("Please sign in to host a tournament.");
                    return;
                  }
                  setIsCreateOpen(true);
                }}
                className="inline-flex min-h-[44px] px-5 items-center justify-center rounded bg-gold text-surface font-headline-md text-xs font-bold shadow-[0_2px_0_#7D6530]"
              >
                + Host a Tournament
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Featured Spotlight */}
              {featured && (
                <section className="rounded-md bg-[#141923] border border-gold/40 p-5 sm:p-6 shadow-[0_4px_0_#07090D] flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-gold/15 border border-gold/40 text-primary text-[10px] font-stats-mono font-bold uppercase tracking-wider">
                        {featured.isOfficial ? "Official" : featured.fundingMode === "organizer_funded" ? "Sponsored" : "Community"}
                      </span>
                      <span className="text-xs font-stats-mono text-[#9BA3B4] capitalize">
                        {featured.timeControlCategory} • {featured.bracketSize} Players
                      </span>
                    </div>
                    <h2 className="font-headline-md text-2xl font-bold truncate">{featured.title}</h2>
                    <div className="flex flex-wrap gap-2 text-[11px] font-stats-mono">
                      <span className="px-2 py-1 rounded bg-surface border border-[#1E2534] text-primary">
                        Pot: {featured.totalEscrowPotCrowns.toLocaleString()} 👑
                      </span>
                      <span className="px-2 py-1 rounded bg-surface border border-[#1E2534] text-[#D0C5B2]">
                        1st {featured.prizeSplit.firstPercent}% • 2nd {featured.prizeSplit.secondPercent}% • 3rd {featured.prizeSplit.thirdPercent}%
                      </span>
                      {featured.entryFeeCrowns > 0 && (
                        <span className="px-2 py-1 rounded bg-surface border border-[#1E2534] text-[#8C93A4]">
                          {featured.platformFeePercent}% Fee
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
                    <div className="w-full sm:w-44 space-y-1">
                      <div className="flex justify-between text-[11px] font-stats-mono text-[#9BA3B4]">
                        <span>{featured.playerCount}/{featured.bracketSize} Joined</span>
                        <span>{Math.round((featured.playerCount / featured.bracketSize) * 100)}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-surface border border-[#1E2534] overflow-hidden">
                        <div
                          className="h-full bg-gold transition-all"
                          style={{ width: `${Math.min(100, (featured.playerCount / featured.bracketSize) * 100)}%` }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={
                        joinMutation.isPending ||
                        featured.status !== "REGISTRATION_OPEN" ||
                        (user ? featured.playerUids.includes(user.uid) : false)
                      }
                      onClick={() => {
                        if (!isAuthenticated) {
                          toast.error("Please sign in to join this tournament.");
                          return;
                        }
                        joinMutation.mutate(featured.id);
                      }}
                      className="min-h-[44px] px-5 rounded bg-gold text-surface font-headline-md text-xs font-bold shadow-[0_3px_0_#7D6530] hover:brightness-105 disabled:opacity-50 transition-all whitespace-nowrap"
                    >
                      {user && featured.playerUids.includes(user.uid)
                        ? "Already Joined"
                        : featured.status !== "REGISTRATION_OPEN"
                        ? featured.status.replace(/_/g, " ")
                        : featured.entryFeeCrowns > 0
                        ? `Join Bracket — ${featured.entryFeeCrowns} 👑`
                        : "Join Free Bracket"}
                    </button>
                  </div>
                </section>
              )}

              {/* Bracket Tree Preview (when started) */}
              {featured && featured.matches.length > 0 && (
                <TournamentBracketPreview tournament={featured} />
              )}

              {/* Remaining Cards */}
              {rest.length > 0 && (
                <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {rest.map((t) => {
                    const alreadyJoined = user ? t.playerUids.includes(user.uid) : false;
                    return (
                      <div
                        key={t.id}
                        className="rounded-md bg-[#141923] border border-[#1E2534] p-4 flex flex-col justify-between gap-4 shadow-[0_3px_0_#07090D]"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-stats-mono uppercase">
                            <span className="text-primary">{t.isOfficial ? "Official" : "Community"}</span>
                            <span className="text-[#8C93A4]">{t.playerCount}/{t.bracketSize}</span>
                          </div>
                          <h3 className="font-headline-md text-base font-bold truncate">{t.title}</h3>
                          <p className="text-xs font-stats-mono text-[#9BA3B4] capitalize">
                            {t.timeControlCategory} • Pot {t.totalEscrowPotCrowns.toLocaleString()} 👑
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={alreadyJoined || t.status !== "REGISTRATION_OPEN" || joinMutation.isPending}
                          onClick={() => {
                            if (!isAuthenticated) {
                              toast.error("Please sign in to join this tournament.");
                              return;
                            }
                            joinMutation.mutate(t.id);
                          }}
                          className="min-h-[44px] w-full rounded border border-gold/45 text-primary hover:bg-gold/10 font-headline-md text-xs font-bold disabled:opacity-50 transition-colors"
                        >
                          {alreadyJoined
                            ? "Joined"
                            : t.status !== "REGISTRATION_OPEN"
                            ? t.status.replace(/_/g, " ")
                            : t.entryFeeCrowns > 0
                            ? `Join — ${t.entryFeeCrowns} 👑`
                            : "Join Free"}
                        </button>
                      </div>
                    );
                  })}
                </section>
              )}
            </div>
          )}
        </div>
      </main>

      <CreateTournamentModal isOpen={isCreateOpen} onClose={() => setIsCreateOpen(false)} />
    </div>
  );
}
