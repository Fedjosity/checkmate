"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CheckIcon from "@mui/icons-material/Check";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import VerifiedUserOutlinedIcon from "@mui/icons-material/VerifiedUserOutlined";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import {
  calculateTournamentPayouts,
  type Tournament,
  type TournamentFundingMode,
  type TournamentMatch,
  type TournamentPlayerSlot,
  type TournamentStatus,
} from "@checkmate/shared-types";
import { cn } from "@/lib/utils/cn";

export function formatCrownsUsd(crowns: number): string {
  return `$${(crowns / 100).toFixed(2)}`;
}

export function TournamentFundingBadge({ fundingMode }: { fundingMode: TournamentFundingMode }) {
  if (fundingMode === "official") {
    return (
      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#C9A84C]/15 text-[#C9A84C]">
        Official
      </span>
    );
  }
  if (fundingMode === "organizer_funded") {
    return (
      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#4B9B6E]/15 text-[#67C28D]">
        Sponsored / Freeroll
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#282E3A] text-[#C4CBD9]">
      Player-Funded
    </span>
  );
}

export function TournamentStatusPill({ status }: { status: TournamentStatus }) {
  if (status === "IN_PROGRESS" || status === "LOCKED" || status === "SETTLING") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-tabular font-bold uppercase tracking-wider bg-[#4B9B6E]/15 text-[#67C28D]">
        <span className="w-1.5 h-1.5 rounded-full bg-[#4B9B6E]" aria-hidden="true" />
        LIVE
      </span>
    );
  }
  if (status === "REGISTRATION_OPEN") {
    return (
      <span className="px-2 py-0.5 rounded text-[10px] font-tabular font-bold uppercase tracking-wider bg-[#161920] text-[#F4F1EA] ring-1 ring-[#282E3A]">
        OPEN
      </span>
    );
  }
  if (status === "CANCELLED" || status === "CANCELLING") {
    return (
      <span className="px-2 py-0.5 rounded text-[10px] font-tabular font-bold uppercase tracking-wider bg-[#C2555A]/15 text-[#E07A7F]">
        CANCELLED
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded text-[10px] font-tabular font-bold uppercase tracking-wider bg-[#161920] text-[#9BA3B4]">
      COMPLETED
    </span>
  );
}

interface MatchNodeCardProps {
  match: TournamentMatch;
  playerMap: Map<string, TournamentPlayerSlot>;
  label: string;
}

function MatchNodeCard({ match, playerMap, label }: MatchNodeCardProps) {
  const whitePlayer = match.whiteUid ? playerMap.get(match.whiteUid) : undefined;
  const blackPlayer = match.blackUid ? playerMap.get(match.blackUid) : undefined;
  const isLive = match.status === "IN_PROGRESS";

  const renderSlot = (
    uid: string | null,
    player: TournamentPlayerSlot | undefined,
    isByeSlot: boolean,
    isBottom: boolean
  ) => {
    const isWinner = Boolean(match.winnerUid && uid && match.winnerUid === uid);
    const displayName = player?.displayName ?? (isByeSlot ? "BYE" : "TBD");
    const isPlaceholder = !player;
    const score =
      match.status === "COMPLETED" && match.winnerUid
        ? isWinner
          ? "1"
          : "0"
        : "–";

    return (
      <div
        className={cn(
          "px-3 py-2 flex items-center justify-between gap-2",
          isBottom && "border-t border-[#282E3A]",
          isWinner && "bg-[#C9A84C]/[0.07]"
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-tabular text-[11px] font-semibold text-[#9BA3B4] w-4 text-center shrink-0">
            {player?.seed ?? "–"}
          </span>
          <div className="min-w-0 flex items-center gap-1.5">
            <span
              className={cn(
                "text-[13px] truncate",
                isWinner
                  ? "font-bold text-[#C9A84C]"
                  : isPlaceholder
                  ? "font-medium text-[#9BA3B4]/70 italic"
                  : "font-semibold text-[#F4F1EA]"
              )}
            >
              {displayName}
            </span>
            {player && (
              <span className="font-tabular text-[11px] text-[#9BA3B4] shrink-0">
                {player.elo}
              </span>
            )}
          </div>
        </div>
        <span
          className={cn(
            "font-tabular text-[13px] font-bold w-5 text-right shrink-0",
            isWinner ? "text-[#C9A84C]" : "text-[#9BA3B4]"
          )}
        >
          {score}
        </span>
      </div>
    );
  };

  return (
    <div
      className={cn(
        "w-full md:w-[244px] bg-[#1E222B] rounded-xl overflow-hidden border",
        isLive ? "border-[#C9A84C]/50" : "border-[#282E3A]"
      )}
    >
      <div className="px-3 py-1.5 bg-[#181C24] border-b border-[#282E3A] flex items-center justify-between gap-2">
        <span className="font-tabular text-[10px] font-semibold uppercase tracking-wider text-[#9BA3B4]">
          {label}
        </span>
        {isLive ? (
          <span className="inline-flex items-center gap-1.5 font-tabular text-[10px] font-bold text-[#67C28D]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#4B9B6E]" aria-hidden="true" />
            LIVE
          </span>
        ) : (
          <span className="font-tabular text-[10px] text-[#9BA3B4]/75">
            {match.status === "COMPLETED" ? (match.isBye ? "Bye" : "Final") : "Scheduled"}
          </span>
        )}
      </div>

      {renderSlot(match.whiteUid, whitePlayer, match.isBye && !match.whiteUid, false)}
      {renderSlot(match.blackUid, blackPlayer, match.isBye && !match.blackUid, true)}

      {match.gameId && (
        <Link
          href={`/game/${match.gameId}`}
          className="w-full min-h-[44px] px-3 bg-[#161920] hover:bg-[#252A36] border-t border-[#282E3A] text-[12px] font-bold text-[#C9A84C] inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <VisibilityOutlinedIcon sx={{ fontSize: 16 }} aria-hidden="true" />
          <span>{isLive ? "Watch Match" : "Review Match"}</span>
        </Link>
      )}
    </div>
  );
}

interface KnockoutBracketViewProps {
  tournament: Tournament;
  currentUid?: string;
  isJoining: boolean;
  isStarting: boolean;
  onJoin: (tournamentId: string) => void;
  onStart: (tournamentId: string) => void;
  onBack: () => void;
}

export function KnockoutBracketView({
  tournament,
  currentUid,
  isJoining,
  isStarting,
  onJoin,
  onStart,
  onBack,
}: KnockoutBracketViewProps) {
  const playerMap = useMemo(() => {
    const map = new Map<string, TournamentPlayerSlot>();
    tournament.players.forEach((p) => map.set(p.uid, p));
    return map;
  }, [tournament.players]);

  const rounds = useMemo(() => {
    if (!tournament.matches.length) return [];
    const maxRound = Math.max(...tournament.matches.map((m) => m.round));
    return Array.from({ length: maxRound }, (_, i) => {
      const r = i + 1;
      const matches = tournament.matches
        .filter((m) => m.round === r)
        .sort((a, b) => a.matchIndex - b.matchIndex);
      const name =
        r === maxRound
          ? "Grand Final"
          : r === maxRound - 1
          ? "Semifinals"
          : r === maxRound - 2
          ? "Quarterfinals"
          : `Round ${r}`;
      const shortName =
        r === maxRound ? "Final" : r === maxRound - 1 ? "Semis" : `R${r}`;
      return { roundNumber: r, name, shortName, matches };
    });
  }, [tournament.matches]);

  const [mobileRoundIdx, setMobileRoundIdx] = useState(0);

  const payouts = useMemo(() => {
    const entryPool =
      tournament.fundingMode === "player_funded"
        ? tournament.entryFeeCrowns * Math.max(tournament.playerCount, tournament.bracketSize)
        : 0;
    const displayPot =
      tournament.totalEscrowPotCrowns > 0
        ? tournament.totalEscrowPotCrowns
        : entryPool + tournament.sponsoredPoolCrowns;

    return calculateTournamentPayouts({
      totalEscrowPotCrowns: displayPot,
      entryPoolCrowns:
        tournament.totalEscrowPotCrowns > 0 && tournament.fundingMode === "player_funded"
          ? tournament.totalEscrowPotCrowns
          : entryPool,
      platformFeePercent: tournament.platformFeePercent,
      organizerCutPercent: tournament.organizerCutPercent,
      prizeSplit: tournament.prizeSplit,
      hasThirdPlace: tournament.bracketSize >= 4,
    });
  }, [tournament]);

  const isOrganizer = Boolean(currentUid && tournament.organizerUid === currentUid);
  const isJoined = Boolean(currentUid && tournament.playerUids.includes(currentUid));
  const isBracketFull = tournament.playerCount >= tournament.bracketSize;
  const cannotJoinOwnPaid =
    isOrganizer &&
    (tournament.entryFeeCrowns > 0 ||
      tournament.totalEscrowPotCrowns > 0 ||
      tournament.sponsoredPoolCrowns > 0);
  const hasLockedEscrow = tournament.totalEscrowPotCrowns > 0;
  const safeMobileRoundIdx = Math.min(mobileRoundIdx, Math.max(0, rounds.length - 1));

  const r0Matches = Math.max(1, rounds[0]?.matches.length ?? 4);
  const slotUnitHeight = 166;
  const totalTreeHeight = r0Matches * slotUnitHeight;

  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 space-y-5">
      {/* Top Back Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3 -ml-3 rounded-lg text-[13px] font-semibold text-[#9BA3B4] hover:text-[#F4F1EA] hover:bg-[#1E222B] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <ArrowBackIcon sx={{ fontSize: 16 }} aria-hidden="true" />
          <span>All Tournaments</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {isOrganizer && tournament.status === "REGISTRATION_OPEN" && (
            <button
              type="button"
              disabled={isStarting}
              onClick={() => onStart(tournament.id)}
              className="btn-gold-3d-sm min-h-[44px] px-4 rounded-lg text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <PlayArrowIcon sx={{ fontSize: 16 }} aria-hidden="true" />
              <span>{isStarting ? "Starting..." : "Start Bracket"}</span>
            </button>
          )}

          {tournament.status === "REGISTRATION_OPEN" && !cannotJoinOwnPaid && (
            <button
              type="button"
              disabled={isJoined || isBracketFull || isJoining}
              onClick={() => onJoin(tournament.id)}
              className={cn(
                "min-h-[44px] px-5 rounded-lg text-[13px] font-bold inline-flex items-center gap-1.5 transition-colors",
                isJoined
                  ? "bg-[#4B9B6E]/15 text-[#67C28D] ring-1 ring-[#4B9B6E]/40 cursor-default"
                  : isBracketFull
                  ? "bg-[#161920] text-[#9BA3B4] cursor-default"
                  : "btn-gold-3d-sm cursor-pointer disabled:opacity-60"
              )}
            >
              {isJoined ? (
                <>
                  <CheckIcon sx={{ fontSize: 16 }} />
                  <span>Joined</span>
                </>
              ) : isBracketFull ? (
                "Bracket Full"
              ) : tournament.entryFeeCrowns > 0 ? (
                `Join Bracket • ${tournament.entryFeeCrowns.toLocaleString()} Crowns`
              ) : (
                "Join Freeroll"
              )}
            </button>
          )}
        </div>
      </div>

      {/* Tournament Summary Header + Prize Podium Strip */}
      <div className="bg-[#1E222B] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <span className="w-12 h-12 rounded-lg overflow-hidden bg-[#101216] shrink-0 mt-0.5">
              <Image
                src="/assets/icon-tournaments.jpg"
                alt=""
                width={48}
                height={48}
                className="w-full h-full object-cover"
              />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <TournamentFundingBadge fundingMode={tournament.fundingMode} />
                <TournamentStatusPill status={tournament.status} />
                <span className="font-tabular text-[12px] text-[#9BA3B4] capitalize">
                  {tournament.timeControlCategory} ({tournament.timeControlId})
                </span>
              </div>
              <h1 className="mt-1.5 text-[22px] sm:text-[26px] font-bold tracking-[-0.02em] text-[#F4F1EA] leading-tight">
                {tournament.title}
              </h1>
              <p className="mt-1 text-[13px] text-[#9BA3B4]">
                Hosted by{" "}
                <span className="text-[#F4F1EA] font-semibold">
                  {tournament.isOfficial ? "CheckMate" : tournament.organizerName}
                </span>{" "}
                •{" "}
                <span className="font-tabular">
                  {tournament.playerCount}/{tournament.bracketSize}
                </span>{" "}
                players
              </p>
            </div>
          </div>

          {/* Escrow Pot Card */}
          <div className="bg-[#161920] rounded-xl px-4 py-3 flex items-center gap-3 shrink-0">
            <Image
              src="/Crown Coin Logo Official.png"
              alt=""
              width={32}
              height={32}
              className="w-8 h-8 object-contain shrink-0"
            />
            <div>
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4]">
                <VerifiedUserOutlinedIcon sx={{ fontSize: 14 }} className="text-[#4B9B6E]" aria-hidden="true" />
                <span>{hasLockedEscrow ? "Server Escrow Pot" : "Projected Pot"}</span>
              </div>
              <div className="font-tabular text-[18px] font-bold text-[#C9A84C] leading-tight mt-0.5">
                {payouts.totalEscrowPot.toLocaleString()} Crowns{" "}
                <span className="text-[12px] font-medium text-[#9BA3B4]">
                  ({formatCrownsUsd(payouts.totalEscrowPot)})
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Prize Podium Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          {[
            {
              place: "1st Place",
              pct: `${tournament.prizeSplit.firstPercent}%`,
              amount: payouts.firstPrizeCrowns,
              highlight: true,
            },
            {
              place: "2nd Place",
              pct: `${tournament.prizeSplit.secondPercent}%`,
              amount: payouts.secondPrizeCrowns,
              highlight: false,
            },
            {
              place: "3rd Place",
              pct: `${tournament.prizeSplit.thirdPercent}%`,
              amount: payouts.thirdPrizeCrowns,
              highlight: false,
            },
          ].map((podium) => (
            <div
              key={podium.place}
              className="bg-[#161920] rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2"
            >
              <div>
                <div className="text-[12px] font-bold text-[#F4F1EA] leading-tight">
                  {podium.place}
                </div>
                <div className="font-tabular text-[11px] text-[#9BA3B4]">{podium.pct} share</div>
              </div>
              <div className="text-right">
                <div
                  className={cn(
                    "font-tabular text-[14px] font-bold inline-flex items-center gap-1",
                    podium.highlight ? "text-[#C9A84C]" : "text-[#F4F1EA]"
                  )}
                >
                  <Image
                    src="/Crown Coin Logo Official.png"
                    alt=""
                    width={14}
                    height={14}
                    className="w-3.5 h-3.5 object-contain"
                  />
                  {podium.amount.toLocaleString()}
                </div>
                <div className="font-tabular text-[11px] text-[#9BA3B4]">
                  {formatCrownsUsd(podium.amount)}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bracket Tree OR Registered Entrants Lobby */}
      {rounds.length === 0 ? (
        <div className="bg-[#1E222B] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-bold text-[#F4F1EA]">
              Registered Entrants ({tournament.playerCount}/{tournament.bracketSize})
            </h2>
            <span className="text-[12px] text-[#9BA3B4]">
              Seeding generates automatically when bracket locks
            </span>
          </div>

          {tournament.players.length === 0 ? (
            <p className="text-[13px] text-[#9BA3B4] py-6 text-center">
              No players have joined yet — be the first to lock your seat.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {tournament.players.map((p, idx) => (
                <div
                  key={p.uid}
                  className="bg-[#161920] rounded-lg px-3 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-tabular text-[11px] text-[#9BA3B4] w-5 shrink-0">
                      #{idx + 1}
                    </span>
                    <span className="text-[13px] font-semibold text-[#F4F1EA] truncate">
                      {p.displayName}
                    </span>
                  </div>
                  <span className="font-tabular text-[12px] text-[#C9A84C] shrink-0">
                    {p.elo}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Mobile Round Selector (< md) */}
          <div className="md:hidden space-y-4">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Bracket rounds">
              {rounds.map((round, idx) => {
                const active = safeMobileRoundIdx === idx;
                return (
                  <button
                    key={round.roundNumber}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setMobileRoundIdx(idx)}
                    className={cn(
                      "min-h-[44px] px-3.5 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer",
                      active
                        ? "bg-[#252A36] ring-1 ring-[#C9A84C] text-[#F4F1EA]"
                        : "bg-[#1E222B] text-[#9BA3B4]"
                    )}
                  >
                    {round.shortName}
                  </button>
                );
              })}
            </div>

            <div className="space-y-3">
              {rounds[safeMobileRoundIdx]?.matches.map((match, mIdx) => (
                <MatchNodeCard
                  key={match.id}
                  match={match}
                  playerMap={playerMap}
                  label={`${rounds[safeMobileRoundIdx]?.shortName} • M${mIdx + 1}`}
                />
              ))}
            </div>
          </div>

          {/* Desktop Horizontal Knockout Tree (md+) */}
          <div className="hidden md:block bg-[#101216] border border-[#282E3A] rounded-xl p-5 overflow-x-auto">
            <div className="inline-flex items-start min-w-max">
              {rounds.map((round, rIdx) => {
                const hasNext = rIdx < rounds.length - 1;
                const roundSlotHeight = totalTreeHeight / Math.max(1, round.matches.length);

                return (
                  <React.Fragment key={round.roundNumber}>
                    <div className="flex flex-col shrink-0">
                      <div className="mb-4 pb-2 border-b border-[#282E3A] flex items-center justify-between gap-4">
                        <span className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#F4F1EA]">
                          {round.name}
                        </span>
                        <span className="font-tabular text-[11px] text-[#9BA3B4]">
                          {round.matches.length}{" "}
                          {round.matches.length === 1 ? "match" : "matches"}
                        </span>
                      </div>

                      <div className="flex flex-col" style={{ height: `${totalTreeHeight}px` }}>
                        {round.matches.map((match, mIdx) => (
                          <div
                            key={match.id}
                            className="flex items-center"
                            style={{ height: `${roundSlotHeight}px` }}
                          >
                            <MatchNodeCard
                              match={match}
                              playerMap={playerMap}
                              label={`${round.shortName} • M${mIdx + 1}`}
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Orthogonal SVG Connectors */}
                    {hasNext && (
                      <div className="flex flex-col shrink-0 pt-[41px]" aria-hidden="true">
                        <svg
                          width="44"
                          height={totalTreeHeight}
                          viewBox={`0 0 44 ${totalTreeHeight}`}
                          fill="none"
                        >
                          {Array.from({ length: Math.ceil(round.matches.length / 2) }).map((_, pairIdx) => {
                            const topY = (pairIdx * 2 + 0.5) * roundSlotHeight;
                            const bottomY = (pairIdx * 2 + 1.5) * roundSlotHeight;
                            const midY = (topY + bottomY) / 2;
                            return (
                              <g key={pairIdx} stroke="#282E3A" strokeWidth="1.5">
                                <path d={`M 0 ${topY} H 22 V ${midY} H 44`} />
                                {pairIdx * 2 + 1 < round.matches.length && (
                                  <path d={`M 0 ${bottomY} H 22 V ${midY}`} />
                                )}
                              </g>
                            );
                          })}
                        </svg>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
