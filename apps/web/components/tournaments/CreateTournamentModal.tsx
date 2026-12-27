"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import CloseIcon from "@mui/icons-material/Close";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import VerifiedUserOutlinedIcon from "@mui/icons-material/VerifiedUserOutlined";
import GppMaybeOutlinedIcon from "@mui/icons-material/GppMaybeOutlined";
import {
  BracketSize,
  DEFAULT_TOURNAMENT_PRIZE_SPLIT,
  TournamentFundingMode,
  TournamentTimeControl,
  calculateTournamentPayouts,
} from "@checkmate/shared-types";
import { createTournament } from "@/lib/api/tournaments";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils/cn";
import { formatCrownsUsd } from "./KnockoutBracketView";

interface CreateTournamentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (tournamentId: string) => void;
}

const BRACKET_SIZES: BracketSize[] = [8, 16, 32, 64];
const TIME_CONTROLS: { id: TournamentTimeControl; label: string; tcId: string }[] = [
  { id: "bullet", label: "1+0 Bullet", tcId: "bullet_1_0" },
  { id: "blitz", label: "3+0 Blitz", tcId: "blitz_3_0" },
  { id: "rapid", label: "10+0 Rapid", tcId: "rapid_10_0" },
  { id: "classic", label: "30+0 Classic", tcId: "classic_30_0" },
];

const ENTRY_PRESETS = [100, 250, 500, 1000] as const;
const SPONSORED_PRESETS = [500, 1000, 2500, 5000] as const;

const PLATFORM_FEE_PERCENT = Number(process.env.NEXT_PUBLIC_TOURNAMENT_PLATFORM_FEE_PERCENT ?? 5);
const MAX_ORGANIZER_CUT_PERCENT = Number(process.env.NEXT_PUBLIC_MAX_ORGANIZER_CUT_PERCENT ?? 15);

export function CreateTournamentModal({
  isOpen,
  onClose,
  onCreated,
}: CreateTournamentModalProps) {
  const queryClient = useQueryClient();
  const { user, availableBalance, updateWalletBalance } = useAuth();

  const [title, setTitle] = useState("");
  const [fundingMode, setFundingMode] = useState<TournamentFundingMode>("player_funded");
  const [timeControl, setTimeControl] = useState<TournamentTimeControl>("blitz");
  const [bracketSize, setBracketSize] = useState<BracketSize>(16);
  const [entryFeeCrowns, setEntryFeeCrowns] = useState(250);
  const [sponsoredPoolCrowns, setSponsoredPoolCrowns] = useState(1000);
  const [organizerCutPercent, setOrganizerCutPercent] = useState(5);

  const activeAmount =
    fundingMode === "player_funded" ? entryFeeCrowns : sponsoredPoolCrowns;

  const projectedPayouts = useMemo(() => {
    const safeEntry = Number.isFinite(entryFeeCrowns) ? Math.max(0, Math.floor(entryFeeCrowns)) : 0;
    const safeSponsored = Number.isFinite(sponsoredPoolCrowns)
      ? Math.max(0, Math.floor(sponsoredPoolCrowns))
      : 0;
    const entryPool = fundingMode === "player_funded" ? bracketSize * safeEntry : 0;
    const totalPot = fundingMode === "player_funded" ? entryPool : safeSponsored;
    return calculateTournamentPayouts({
      totalEscrowPotCrowns: totalPot,
      entryPoolCrowns: entryPool,
      platformFeePercent: PLATFORM_FEE_PERCENT,
      organizerCutPercent: fundingMode === "player_funded" ? organizerCutPercent : 0,
      hasThirdPlace: bracketSize >= 4,
    });
  }, [fundingMode, bracketSize, entryFeeCrowns, sponsoredPoolCrowns, organizerCutPercent]);

  const requiresKyc =
    (fundingMode === "player_funded" && entryFeeCrowns >= 500) ||
    bracketSize > 16 ||
    (fundingMode === "organizer_funded" && sponsoredPoolCrowns >= 5000);

  const insufficientForSponsored =
    fundingMode === "organizer_funded" && availableBalance < sponsoredPoolCrowns;

  const mutation = useMutation({
    mutationFn: () => {
      const selectedTc = TIME_CONTROLS.find((t) => t.id === timeControl) ?? TIME_CONTROLS[1];
      const startsAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      const safeEntryFee = Math.floor(entryFeeCrowns);
      const safeSponsored = Math.floor(sponsoredPoolCrowns);
      const safeCut = Math.min(MAX_ORGANIZER_CUT_PERCENT, Math.max(0, Math.floor(organizerCutPercent)));

      return createTournament({
        title: title.trim(),
        fundingMode,
        timeControlCategory: timeControl,
        timeControlId: selectedTc.tcId,
        bracketSize,
        entryFeeCrowns: fundingMode === "player_funded" ? safeEntryFee : 0,
        sponsoredPoolCrowns: fundingMode === "organizer_funded" ? safeSponsored : 0,
        organizerCutPercent: fundingMode === "player_funded" ? safeCut : 0,
        startsAt,
      });
    },
    onSuccess: (res) => {
      toast.success("Tournament created and listed in the hub.");
      if (fundingMode === "organizer_funded" && sponsoredPoolCrowns > 0) {
        updateWalletBalance(Math.max(0, availableBalance - Math.floor(sponsoredPoolCrowns)));
      }
      void queryClient.invalidateQueries({ queryKey: ["tournaments"] });
      void queryClient.invalidateQueries({ queryKey: ["wallet"] });
      setTitle("");
      onClose();
      if (res?.data?.tournament?.id && onCreated) {
        onCreated(res.data.tournament.id);
      }
    },
    onError: (err: unknown) => {
      const message =
        err && typeof err === "object" && "message" in err && typeof err.message === "string"
          ? err.message
          : "Failed to create tournament";
      toast.error(message);
    },
  });

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !mutation.isPending) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, mutation.isPending]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) {
      toast.error("Please enter a tournament title (at least 3 characters).");
      return;
    }
    if (fundingMode === "player_funded") {
      if (!Number.isFinite(entryFeeCrowns) || entryFeeCrowns < 10 || entryFeeCrowns > 100000) {
        toast.error("Entry fee must be between 10 and 100,000 Crowns.");
        return;
      }
    } else {
      if (
        !Number.isFinite(sponsoredPoolCrowns) ||
        sponsoredPoolCrowns < 100 ||
        sponsoredPoolCrowns > 1000000
      ) {
        toast.error("Sponsored pool must be between 100 and 1,000,000 Crowns.");
        return;
      }
      if (insufficientForSponsored) {
        toast.error("Insufficient Crowns balance to sponsor this prize pool.");
        return;
      }
    }
    mutation.mutate();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0A0C10]/80 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Host a Tournament"
      onClick={() => {
        if (!mutation.isPending) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[520px] max-h-[92vh] bg-[#1E222B] border border-[#282E3A] rounded-2xl flex flex-col overflow-hidden text-[#F4F1EA]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="px-5 py-4 border-b border-[#282E3A] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-[19px] font-bold tracking-[-0.015em] text-[#F4F1EA]">
              Host a Tournament
            </h2>
            <p className="text-[12px] text-[#9BA3B4] mt-0.5">
              Strict server escrow • Automated instant podium payouts
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Host a Tournament dialog"
            className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-[#9BA3B4] hover:text-[#F4F1EA] hover:bg-[#252A36] shrink-0 cursor-pointer"
          >
            <CloseIcon sx={{ fontSize: 20 }} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Title */}
          <div>
            <label
              htmlFor="host-tournament-title"
              className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4] mb-1.5"
            >
              Tournament Title
            </label>
            <input
              id="host-tournament-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Friday Night Blitz Knockout"
              maxLength={80}
              required
              className="w-full min-h-[44px] px-3.5 rounded-lg bg-[#161920] border border-[#282E3A] focus:border-[#C9A84C] focus:outline-none text-[14px] font-medium text-[#F4F1EA] placeholder:text-[#9BA3B4]/50"
            />
          </div>

          {/* Funding Mode Selector */}
          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4] mb-1.5">
              Funding Mode
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup" aria-label="Funding mode">
              <button
                type="button"
                role="radio"
                aria-checked={fundingMode === "player_funded"}
                onClick={() => setFundingMode("player_funded")}
                className={cn(
                  "min-h-[52px] px-3 py-2 rounded-lg text-left transition-colors cursor-pointer",
                  fundingMode === "player_funded"
                    ? "bg-[#252A36] ring-1 ring-[#C9A84C]"
                    : "bg-[#161920] hover:bg-[#252A36]"
                )}
              >
                <div className="text-[13px] font-bold text-[#F4F1EA]">Player-Funded Entry</div>
                <div className="text-[11px] text-[#9BA3B4] mt-0.5">
                  Each player locks entry Crowns
                </div>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={fundingMode === "organizer_funded"}
                onClick={() => setFundingMode("organizer_funded")}
                className={cn(
                  "min-h-[52px] px-3 py-2 rounded-lg text-left transition-colors cursor-pointer",
                  fundingMode === "organizer_funded"
                    ? "bg-[#252A36] ring-1 ring-[#C9A84C]"
                    : "bg-[#161920] hover:bg-[#252A36]"
                )}
              >
                <div className="text-[13px] font-bold text-[#F4F1EA]">
                  Organizer-Funded Sponsored
                </div>
                <div className="text-[11px] text-[#9BA3B4] mt-0.5">
                  Free entry • You fund the pool
                </div>
              </button>
            </div>
          </div>

          {/* Bracket Size + Time Control */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4] mb-1.5">
                Bracket Size
              </span>
              <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Bracket size">
                {BRACKET_SIZES.map((size) => {
                  const active = bracketSize === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setBracketSize(size)}
                      className={cn(
                        "min-h-[44px] rounded-lg font-tabular text-[13px] font-bold transition-colors cursor-pointer",
                        active
                          ? "bg-[#252A36] ring-1 ring-[#C9A84C] text-[#C9A84C]"
                          : "bg-[#161920] hover:bg-[#252A36] text-[#F4F1EA]"
                      )}
                    >
                      {size}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="host-time-control"
                className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4] mb-1.5"
              >
                Time Control
              </label>
              <div className="relative">
                <select
                  id="host-time-control"
                  value={timeControl}
                  onChange={(e) => setTimeControl(e.target.value as TournamentTimeControl)}
                  className="w-full min-h-[44px] appearance-none bg-[#161920] hover:bg-[#252A36] border border-[#282E3A] rounded-lg pl-3.5 pr-9 font-tabular text-[13px] font-semibold text-[#F4F1EA] cursor-pointer"
                >
                  {TIME_CONTROLS.map((tc) => (
                    <option key={tc.id} value={tc.id} className="bg-[#161920]">
                      {tc.label}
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
          </div>

          {/* Entry Fee OR Sponsored Pool */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="host-crowns-amount"
                className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4]"
              >
                {fundingMode === "player_funded"
                  ? "Entry Fee (Crowns / Player)"
                  : "Sponsored Prize Pool (Crowns)"}
              </label>
              <span className="font-tabular text-[11px] text-[#9BA3B4]">
                {formatCrownsUsd(activeAmount)} USD
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5 mb-2">
              {(fundingMode === "player_funded" ? ENTRY_PRESETS : SPONSORED_PRESETS).map(
                (preset) => {
                  const active = activeAmount === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        fundingMode === "player_funded"
                          ? setEntryFeeCrowns(preset)
                          : setSponsoredPoolCrowns(preset)
                      }
                      className={cn(
                        "min-h-[44px] px-1 rounded-lg font-tabular text-[12px] font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer",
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
                        className="w-3.5 h-3.5 object-contain"
                      />
                      <span>{preset.toLocaleString()}</span>
                    </button>
                  );
                }
              )}
            </div>

            <div className="relative">
              <Image
                src="/Crown Coin Logo Official.png"
                alt=""
                width={16}
                height={16}
                className="w-4 h-4 object-contain absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                id="host-crowns-amount"
                type="number"
                min={fundingMode === "player_funded" ? 10 : 100}
                max={fundingMode === "player_funded" ? 100000 : 1000000}
                value={activeAmount}
                onChange={(e) => {
                  const parsed = Math.max(0, Math.floor(Number(e.target.value) || 0));
                  if (fundingMode === "player_funded") setEntryFeeCrowns(parsed);
                  else setSponsoredPoolCrowns(parsed);
                }}
                className="w-full min-h-[44px] pl-9 pr-3.5 rounded-lg bg-[#161920] border border-[#282E3A] font-tabular text-[14px] font-bold text-[#F4F1EA]"
              />
            </div>
          </div>

          {/* Organizer Cut Slider (0% – max cap) */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="host-organizer-cut"
                className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4]"
              >
                Organizer Cut (0% – {MAX_ORGANIZER_CUT_PERCENT}% max cap)
              </label>
              <span className="font-tabular text-[13px] font-bold text-[#C9A84C]">
                {fundingMode === "player_funded" ? `${organizerCutPercent}%` : "0% (Sponsored)"}
              </span>
            </div>
            <div className="bg-[#161920] rounded-lg px-3.5 min-h-[44px] flex items-center gap-3">
              <input
                id="host-organizer-cut"
                type="range"
                min={0}
                max={MAX_ORGANIZER_CUT_PERCENT}
                step={1}
                disabled={fundingMode === "organizer_funded"}
                value={fundingMode === "player_funded" ? organizerCutPercent : 0}
                onChange={(e) => setOrganizerCutPercent(Number(e.target.value))}
                className="flex-1 min-h-[44px] accent-[#C9A84C] cursor-pointer disabled:opacity-40"
              />
              <span className="font-tabular text-[12px] text-[#9BA3B4] w-10 text-right">
                {MAX_ORGANIZER_CUT_PERCENT}%
              </span>
            </div>
          </div>

          {/* Live Integer Escrow & Payout Preview */}
          <div className="bg-[#161920] border border-[#282E3A] rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#F4F1EA]">
                <VerifiedUserOutlinedIcon sx={{ fontSize: 16 }} className="text-[#4B9B6E]" aria-hidden="true" />
                Live Escrow &amp; Payout Preview
              </span>
              <span className="font-tabular text-[11px] text-[#9BA3B4]">Integer Crowns</span>
            </div>

            <div className="space-y-1.5 text-[13px]">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                <span className="text-[#9BA3B4]">Full Bracket Pot</span>
                <span className="font-tabular font-bold text-[#F4F1EA] inline-flex items-center gap-1.5">
                  <Image
                    src="/Crown Coin Logo Official.png"
                    alt=""
                    width={14}
                    height={14}
                    className="w-3.5 h-3.5 object-contain"
                  />
                  {projectedPayouts.totalEscrowPot.toLocaleString()} (
                  {formatCrownsUsd(projectedPayouts.totalEscrowPot)})
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                <span className="text-[#9BA3B4]">
                  {PLATFORM_FEE_PERCENT}% Platform Fee{" "}
                  {fundingMode === "organizer_funded" ? "(Waived on Freerolls)" : ""}
                </span>
                <span className="font-tabular font-semibold text-[#9BA3B4]">
                  -{projectedPayouts.platformFeeCrowns.toLocaleString()} Crowns
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                <span className="text-[#9BA3B4]">
                  Organizer Cut ({fundingMode === "player_funded" ? organizerCutPercent : 0}%)
                </span>
                <span className="font-tabular font-semibold text-[#9BA3B4]">
                  -{projectedPayouts.organizerCutCrowns.toLocaleString()} Crowns
                </span>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[#282E3A] grid grid-cols-3 gap-2">
              {[
                {
                  label: `1st (${DEFAULT_TOURNAMENT_PRIZE_SPLIT.firstPercent}%)`,
                  val: projectedPayouts.firstPrizeCrowns,
                  gold: true,
                },
                {
                  label: `2nd (${DEFAULT_TOURNAMENT_PRIZE_SPLIT.secondPercent}%)`,
                  val: projectedPayouts.secondPrizeCrowns,
                  gold: false,
                },
                {
                  label: `3rd (${DEFAULT_TOURNAMENT_PRIZE_SPLIT.thirdPercent}%)`,
                  val: projectedPayouts.thirdPrizeCrowns,
                  gold: false,
                },
              ].map((row) => (
                <div key={row.label} className="bg-[#1E222B] rounded-lg px-2.5 py-2 text-center min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9BA3B4]">
                    {row.label}
                  </div>
                  <div
                    className={cn(
                      "mt-1 font-tabular text-[14px] font-bold inline-flex items-center justify-center gap-1",
                      row.gold ? "text-[#C9A84C]" : "text-[#F4F1EA]"
                    )}
                  >
                    <Image
                      src="/Crown Coin Logo Official.png"
                      alt=""
                      width={14}
                      height={14}
                      className="w-3.5 h-3.5 object-contain shrink-0"
                    />
                    <span className="truncate">{row.val.toLocaleString()}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {requiresKyc && user?.kycStatus !== "verified" && (
            <div className="bg-[#C9A84C]/10 border border-[#C9A84C]/30 rounded-xl px-3.5 py-3 flex items-start gap-2.5">
              <GppMaybeOutlinedIcon sx={{ fontSize: 18 }} className="text-[#C9A84C] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-[12px] text-[#F4F1EA] leading-snug">
                <strong className="font-semibold text-[#C9A84C]">
                  Didit KYC verification required for high-tier brackets
                </strong>{" "}
                (entry ≥ 500 Crowns, sponsored pool ≥ 5,000 Crowns, or brackets above 16 players).
              </p>
            </div>
          )}

          {insufficientForSponsored && (
            <div className="text-[12px] text-[#E07A7F]">
              Insufficient balance: you have{" "}
              <span className="font-tabular font-semibold">{availableBalance.toLocaleString()}</span>{" "}
              Crowns available, but this sponsored pool requires{" "}
              <span className="font-tabular font-semibold">{sponsoredPoolCrowns.toLocaleString()}</span>{" "}
              Crowns locked in escrow.
            </div>
          )}
        </div>

        {/* Sticky Footer CTA */}
        <div className="px-5 py-4 border-t border-[#282E3A] bg-[#1E222B] shrink-0">
          <div className="pb-[5px]">
            <button
              type="submit"
              disabled={mutation.isPending || insufficientForSponsored}
              className="btn-gold-3d w-full min-h-[50px] rounded-xl text-[15px] font-bold cursor-pointer disabled:opacity-50"
            >
              {mutation.isPending ? "Creating & Locking Escrow..." : "Create & Lock Escrow"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
