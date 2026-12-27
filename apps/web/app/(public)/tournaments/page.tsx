"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import AddIcon from "@mui/icons-material/Add";
import CheckIcon from "@mui/icons-material/Check";
import AccountTreeOutlinedIcon from "@mui/icons-material/AccountTreeOutlined";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import type { Tournament, TournamentStatus } from "@checkmate/shared-types";
import { GameRail } from "@/components/landing/GameRail";
import { CreateTournamentModal } from "@/components/tournaments/CreateTournamentModal";
import {
  KnockoutBracketView,
  TournamentFundingBadge,
  TournamentStatusPill,
  formatCrownsUsd,
} from "@/components/tournaments/KnockoutBracketView";
import {
  TournamentTab,
  getTournamentById,
  listTournaments,
  registerForTournament,
  startTournament,
} from "@/lib/api/tournaments";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils/cn";

const HUB_TABS: { id: Exclude<TournamentTab, "all">; label: string }[] = [
  { id: "official", label: "Official CheckMate" },
  { id: "community", label: "Community Brackets" },
  { id: "mine", label: "My Brackets" },
];

type StatusFilterId = "ALL" | "REGISTRATION_OPEN" | "IN_PROGRESS" | "COMPLETED";

const STATUS_FILTERS: { id: StatusFilterId; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "REGISTRATION_OPEN", label: "Open" },
  { id: "IN_PROGRESS", label: "Live" },
  { id: "COMPLETED", label: "Completed" },
];

function formatStartsLabel(startsAt: string, status: TournamentStatus): string {
  if (status === "IN_PROGRESS" || status === "SETTLING") return "In progress";
  if (status === "COMPLETED") return "Finished";
  if (status === "CANCELLED" || status === "CANCELLING") return "Cancelled";
  const diffMs = new Date(startsAt).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return "Starting soon";
  const mins = Math.round(diffMs / 60000);
  if (mins < 60) return `Starts in ${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `Starts in ${hrs}h ${remMins}m` : `Starts in ${hrs}h`;
}

export default function TournamentsPage() {
  const { user, isAuthenticated, isLoading: isAuthLoading, availableBalance, updateWalletBalance } = useAuth();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<Exclude<TournamentTab, "all">>("official");
  const [statusFilter, setStatusFilter] = useState<StatusFilterId>("ALL");
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const canFetchList = activeTab !== "mine" || isAuthenticated;

  const listQuery = useQuery({
    queryKey: ["tournaments", activeTab, statusFilter],
    enabled: canFetchList,
    staleTime: 15_000,
    queryFn: () =>
      listTournaments({
        tab: activeTab,
        status: statusFilter === "ALL" ? undefined : statusFilter,
        limit: 20,
      }),
  });

  const detailQuery = useQuery({
    queryKey: ["tournament-detail", selectedTournamentId],
    enabled: Boolean(selectedTournamentId),
    staleTime: 10_000,
    queryFn: () => getTournamentById(selectedTournamentId!),
  });

  const joinMutation = useMutation({
    mutationFn: (tournamentId: string) => registerForTournament(tournamentId),
    onSuccess: (res) => {
      const joined = res?.data?.tournament;
      if (joined && joined.entryFeeCrowns > 0) {
        updateWalletBalance(Math.max(0, availableBalance - joined.entryFeeCrowns));
      }
      toast.success("Seat locked in tournament escrow!");
      void queryClient.invalidateQueries({ queryKey: ["tournaments"] });
      void queryClient.invalidateQueries({ queryKey: ["tournament-detail", selectedTournamentId] });
      void queryClient.invalidateQueries({ queryKey: ["wallet"] });
    },
    onError: (err: unknown) => {
      const message =
        err && typeof err === "object" && "message" in err && typeof err.message === "string"
          ? err.message
          : "Could not join tournament";
      toast.error(message);
    },
  });

  const startMutation = useMutation({
    mutationFn: (tournamentId: string) => startTournament(tournamentId),
    onSuccess: (res) => {
      const updated = res?.data?.tournament;
      if (updated?.status === "CANCELLED") {
        toast.info("Minimum players not met — 100% of escrowed Crowns refunded.");
      } else {
        toast.success("Bracket generated and tournament started!");
      }
      void queryClient.invalidateQueries({ queryKey: ["tournaments"] });
      void queryClient.invalidateQueries({ queryKey: ["tournament-detail", selectedTournamentId] });
    },
    onError: (err: unknown) => {
      const message =
        err && typeof err === "object" && "message" in err && typeof err.message === "string"
          ? err.message
          : "Could not start tournament";
      toast.error(message);
    },
  });

  const tournaments: Tournament[] = listQuery.data?.data?.tournaments ?? [];
  const selectedTournament: Tournament | null =
    detailQuery.data?.data?.tournament ??
    tournaments.find((t) => t.id === selectedTournamentId) ??
    null;

  const handleOpenHostModal = () => {
    if (!isAuthenticated) {
      toast.error("Please sign in to host a tournament.");
      return;
    }
    setIsCreateOpen(true);
  };

  const handleJoin = (tournamentId: string) => {
    if (!isAuthenticated) {
      toast.error("Please sign in to join this tournament.");
      return;
    }
    joinMutation.mutate(tournamentId);
  };

  return (
    <div className="min-h-screen bg-[#161920] text-[#F4F1EA] flex flex-col">
      <GameRail />

      <main className="flex-1 md:pl-[180px] pb-24 md:pb-12 min-w-0">
        {selectedTournamentId ? (
          detailQuery.isLoading && !selectedTournament ? (
            <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 space-y-5 animate-pulse">
              <div className="h-11 w-36 rounded-lg bg-[#1E222B]" />
              <div className="h-44 rounded-xl bg-[#1E222B]" />
              <div className="h-80 rounded-xl bg-[#1E222B]" />
            </div>
          ) : detailQuery.isError && !selectedTournament ? (
            <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 pt-8">
              <div className="bg-[#1E222B] border border-[#C2555A]/40 rounded-xl p-8 text-center space-y-4">
                <p className="text-[15px] font-semibold text-[#F4F1EA]">
                  Could not load tournament bracket right now.
                </p>
                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => void detailQuery.refetch()}
                    className="btn-gold-3d-sm min-h-[44px] px-5 rounded-lg text-[13px] font-bold cursor-pointer"
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTournamentId(null)}
                    className="min-h-[44px] px-5 rounded-lg bg-[#161920] hover:bg-[#252A36] text-[13px] font-semibold text-[#F4F1EA] cursor-pointer"
                  >
                    Back to Hub
                  </button>
                </div>
              </div>
            </div>
          ) : selectedTournament ? (
            <KnockoutBracketView
              tournament={selectedTournament}
              currentUid={user?.uid}
              isJoining={joinMutation.isPending}
              isStarting={startMutation.isPending}
              onJoin={handleJoin}
              onStart={(id) => startMutation.mutate(id)}
              onBack={() => setSelectedTournamentId(null)}
            />
          ) : null
        ) : (
          <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-7 space-y-6">
            {/* Header */}
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <span className="w-11 h-11 rounded-lg overflow-hidden bg-[#101216] shrink-0 mt-0.5">
                  <Image
                    src="/assets/icon-tournaments.jpg"
                    alt=""
                    width={44}
                    height={44}
                    className="w-full h-full object-cover"
                  />
                </span>
                <div className="min-w-0">
                  <h1 className="text-[24px] sm:text-[28px] font-bold tracking-[-0.02em] text-[#F4F1EA] leading-tight">
                    Knockout Tournaments
                  </h1>
                  <p className="text-[12px] sm:text-[13px] text-[#9BA3B4] mt-0.5">
                    Single-Elimination Brackets • Strict Server Escrow • 5% Platform Fee on Paid Entries
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleOpenHostModal}
                className="btn-gold-3d-sm min-h-[44px] px-4 rounded-lg text-[13px] font-bold inline-flex items-center justify-center gap-1.5 self-start sm:self-auto shrink-0 cursor-pointer"
              >
                <AddIcon sx={{ fontSize: 18 }} aria-hidden="true" />
                <span>Host a Tournament</span>
              </button>
            </header>

            {/* Filter Bar: 3 Segmented Tabs + Compact Status Pills */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div
                className="inline-flex items-center bg-[#101216] border border-[#282E3A] rounded-lg p-1 gap-1 overflow-x-auto max-w-full"
                role="tablist"
                aria-label="Tournament category"
              >
                {HUB_TABS.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveTab(tab.id)}
                      className={cn(
                        "min-h-[44px] px-3.5 rounded-md text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer",
                        active
                          ? "bg-[#1E222B] text-[#F4F1EA] ring-1 ring-[#C9A84C]/60"
                          : "text-[#9BA3B4] hover:text-[#F4F1EA]"
                      )}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Status filter">
                {STATUS_FILTERS.map((st) => {
                  const active = statusFilter === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStatusFilter(st.id)}
                      className={cn(
                        "min-h-[44px] px-3.5 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer",
                        active
                          ? "bg-[#252A36] ring-1 ring-[#C9A84C] text-[#F4F1EA]"
                          : "bg-[#1E222B] hover:bg-[#252A36] text-[#9BA3B4]"
                      )}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Content States */}
            {activeTab === "mine" && isAuthLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
                <div className="h-56 rounded-xl bg-[#1E222B]" />
                <div className="h-56 rounded-xl bg-[#1E222B]" />
              </div>
            ) : activeTab === "mine" && !isAuthenticated ? (
              <div className="bg-[#1E222B] border border-[#282E3A] rounded-xl p-10 text-center space-y-3">
                <h2 className="text-[18px] font-bold text-[#F4F1EA]">
                  Sign in to view your brackets
                </h2>
                <p className="text-[13px] text-[#9BA3B4] max-w-md mx-auto">
                  Track your active Single-Elimination matches, hosted events, and escrow payouts.
                </p>
                <Link
                  href="/login"
                  className="btn-gold-3d-sm inline-flex min-h-[44px] px-6 items-center justify-center rounded-lg text-[13px] font-bold"
                >
                  Sign In
                </Link>
              </div>
            ) : listQuery.isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
                <div className="h-56 rounded-xl bg-[#1E222B]" />
                <div className="h-56 rounded-xl bg-[#1E222B]" />
                <div className="h-56 rounded-xl bg-[#1E222B]" />
                <div className="h-56 rounded-xl bg-[#1E222B]" />
              </div>
            ) : listQuery.isError ? (
              <div className="bg-[#1E222B] border border-[#C2555A]/40 rounded-xl p-8 text-center space-y-3">
                <p className="text-[14px] text-[#F4F1EA]">
                  Could not load tournaments right now.
                </p>
                <button
                  type="button"
                  onClick={() => void listQuery.refetch()}
                  className="btn-gold-3d-sm min-h-[44px] px-5 rounded-lg text-[13px] font-bold cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : tournaments.length === 0 ? (
              <div className="bg-[#1E222B] border border-[#282E3A] rounded-xl p-12 text-center space-y-3">
                <AccountTreeOutlinedIcon sx={{ fontSize: 38 }} className="text-[#C9A84C]/70 mx-auto" />
                <h2 className="text-[18px] font-bold text-[#F4F1EA]">
                  No tournaments found
                </h2>
                <p className="text-[13px] text-[#9BA3B4] max-w-md mx-auto">
                  Launch a Single-Elimination Knockout bracket for Crowns or a free community freeroll.
                </p>
                <button
                  type="button"
                  onClick={handleOpenHostModal}
                  className="btn-gold-3d-sm inline-flex min-h-[44px] px-5 items-center justify-center gap-1.5 rounded-lg text-[13px] font-bold cursor-pointer"
                >
                  <AddIcon sx={{ fontSize: 18 }} />
                  <span>Host a Tournament</span>
                </button>
              </div>
            ) : (
              /* 2-Column Matte Tournament Cards */
              <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {tournaments.map((t) => {
                  const isJoined = Boolean(user && t.playerUids.includes(user.uid));
                  const isOrganizer = Boolean(user && t.organizerUid === user.uid);
                  const isBracketFull = t.playerCount >= t.bracketSize;
                  const cannotJoinOwnPaid =
                    isOrganizer &&
                    (t.entryFeeCrowns > 0 ||
                      t.totalEscrowPotCrowns > 0 ||
                      t.sponsoredPoolCrowns > 0);
                  const hasLockedEscrow = t.totalEscrowPotCrowns > 0;
                  const fillPct = Math.min(
                    100,
                    Math.round((t.playerCount / Math.max(1, t.bracketSize)) * 100)
                  );
                  const displayPot =
                    hasLockedEscrow
                      ? t.totalEscrowPotCrowns
                      : t.fundingMode === "player_funded"
                      ? t.entryFeeCrowns * t.bracketSize
                      : t.sponsoredPoolCrowns;

                  return (
                    <article
                      key={t.id}
                      className="bg-[#1E222B] rounded-xl p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        {/* Top Badges */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <TournamentFundingBadge fundingMode={t.fundingMode} />
                            <TournamentStatusPill status={t.status} />
                          </div>
                          <span className="font-tabular text-[12px] text-[#9BA3B4] capitalize">
                            {t.timeControlCategory} • {t.timeControlId}
                          </span>
                        </div>

                        {/* Title & Organizer */}
                        <div>
                          <h2 className="text-[17px] font-bold text-[#F4F1EA] leading-snug truncate">
                            {t.title}
                          </h2>
                          <p className="text-[12px] text-[#9BA3B4] mt-0.5">
                            Hosted by{" "}
                            <span className="text-[#F4F1EA] font-semibold">
                              {t.isOfficial ? "CheckMate" : t.organizerName}
                            </span>
                          </p>
                        </div>

                        {/* 3-Column Metrics Strip */}
                        <div className="bg-[#161920] rounded-lg px-3.5 py-3 grid grid-cols-3 gap-2">
                          <div className="min-w-0">
                            <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#9BA3B4]">
                              Entry
                            </div>
                            <div className="font-tabular text-[14px] font-bold text-[#F4F1EA] mt-0.5 inline-flex items-center gap-1 truncate">
                              {t.entryFeeCrowns === 0 ? (
                                "Free"
                              ) : (
                                <>
                                  <Image
                                    src="/Crown Coin Logo Official.png"
                                    alt=""
                                    width={14}
                                    height={14}
                                    className="w-3.5 h-3.5 object-contain shrink-0"
                                  />
                                  <span>{t.entryFeeCrowns.toLocaleString()}</span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="min-w-0">
                            <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#9BA3B4]">
                              {hasLockedEscrow ? "Escrow Pot" : "Projected Pot"}
                            </div>
                            <div className="font-tabular text-[14px] font-bold text-[#C9A84C] mt-0.5 inline-flex items-center gap-1 truncate">
                              <Image
                                src="/Crown Coin Logo Official.png"
                                alt=""
                                width={14}
                                height={14}
                                className="w-3.5 h-3.5 object-contain shrink-0"
                              />
                              <span>{displayPot.toLocaleString()}</span>
                            </div>
                            <div className="font-tabular text-[10px] text-[#9BA3B4]">
                              {formatCrownsUsd(displayPot)}
                            </div>
                          </div>

                          <div className="min-w-0">
                            <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#9BA3B4]">
                              Players
                            </div>
                            <div className="font-tabular text-[14px] font-bold text-[#F4F1EA] mt-0.5">
                              {t.playerCount}/{t.bracketSize}
                            </div>
                          </div>
                        </div>

                        {/* Capacity Bar */}
                        <div className="h-1.5 w-full bg-[#161920] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#C9A84C] rounded-full transition-all duration-300"
                            style={{ width: `${fillPct}%` }}
                          />
                        </div>

                        {/* Prize Split & Countdown Micro-Row */}
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-tabular text-[#9BA3B4]">
                          <span>
                            1st {t.prizeSplit.firstPercent}% • 2nd {t.prizeSplit.secondPercent}% • 3rd{" "}
                            {t.prizeSplit.thirdPercent}%
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <AccessTimeIcon sx={{ fontSize: 13 }} aria-hidden="true" />
                            {formatStartsLabel(t.startsAt, t.status)}
                          </span>
                        </div>
                      </div>

                      {/* Action Row */}
                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        {t.status === "REGISTRATION_OPEN" && !cannotJoinOwnPaid ? (
                          <button
                            type="button"
                            disabled={isJoined || isBracketFull || joinMutation.isPending}
                            onClick={() => handleJoin(t.id)}
                            className={cn(
                              "min-h-[44px] px-3 rounded-lg text-[13px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors",
                              isJoined
                                ? "bg-[#4B9B6E]/15 text-[#67C28D] ring-1 ring-[#4B9B6E]/40 cursor-default"
                                : isBracketFull
                                ? "bg-[#161920] text-[#9BA3B4] cursor-default"
                                : "bg-[#252A36] hover:bg-[#2F3646] text-[#F4F1EA] cursor-pointer disabled:opacity-50"
                            )}
                          >
                            {isJoined ? (
                              <>
                                <CheckIcon sx={{ fontSize: 16 }} />
                                <span>Joined</span>
                              </>
                            ) : isBracketFull ? (
                              "Bracket Full"
                            ) : t.entryFeeCrowns > 0 ? (
                              "Join Bracket"
                            ) : (
                              "Join Free"
                            )}
                          </button>
                        ) : (
                          <div className="min-h-[44px] px-3 rounded-lg bg-[#161920] text-[#9BA3B4] text-[12px] font-semibold flex items-center justify-center">
                            {cannotJoinOwnPaid
                              ? "You're Hosting"
                              : t.status.replace(/_/g, " ")}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => setSelectedTournamentId(t.id)}
                          className="min-h-[44px] px-3 rounded-lg bg-[#161920] hover:bg-[#252A36] text-[#C9A84C] text-[13px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <AccountTreeOutlinedIcon sx={{ fontSize: 16 }} aria-hidden="true" />
                          <span>View Bracket</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </div>
        )}
      </main>

      <CreateTournamentModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={(id) => {
          setActiveTab("community");
          setSelectedTournamentId(id);
        }}
      />
    </div>
  );
}
