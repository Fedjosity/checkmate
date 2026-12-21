"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  BracketSize,
  TournamentFundingMode,
  TournamentTimeControl,
  calculateTournamentPayouts,
} from "@checkmate/shared-types";
import { Modal } from "@/components/ui/Modal";
import { createTournament } from "@/lib/api/tournaments";
import { cn } from "@/lib/utils/cn";

interface CreateTournamentModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const BRACKET_SIZES: BracketSize[] = [8, 16, 32, 64];
const TIME_CONTROLS: { id: TournamentTimeControl; label: string; tcId: string }[] = [
  { id: "bullet", label: "Bullet 1+0", tcId: "bullet_1_0" },
  { id: "blitz", label: "Blitz 3+0", tcId: "blitz_3_0" },
  { id: "rapid", label: "Rapid 10+0", tcId: "rapid_10_0" },
  { id: "classic", label: "Classic 30+0", tcId: "classic_30_0" },
];

export function CreateTournamentModal({ isOpen, onClose }: CreateTournamentModalProps) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [fundingMode, setFundingMode] = useState<TournamentFundingMode>("player_funded");
  const [timeControl, setTimeControl] = useState<TournamentTimeControl>("blitz");
  const [bracketSize, setBracketSize] = useState<BracketSize>(16);
  const [entryFeeCrowns, setEntryFeeCrowns] = useState(100);
  const [sponsoredPoolCrowns, setSponsoredPoolCrowns] = useState(2000);
  const [organizerCutPercent, setOrganizerCutPercent] = useState(10);

  const projectedPayouts = useMemo(() => {
    const entryPool = fundingMode === "player_funded" ? bracketSize * entryFeeCrowns : 0;
    const totalPot = fundingMode === "player_funded" ? entryPool : sponsoredPoolCrowns;
    return calculateTournamentPayouts({
      totalEscrowPotCrowns: totalPot,
      entryPoolCrowns: entryPool,
      platformFeePercent: 5,
      organizerCutPercent: fundingMode === "player_funded" ? organizerCutPercent : 0,
      hasThirdPlace: bracketSize >= 4,
    });
  }, [fundingMode, bracketSize, entryFeeCrowns, sponsoredPoolCrowns, organizerCutPercent]);

  const mutation = useMutation({
    mutationFn: () => {
      const selectedTc = TIME_CONTROLS.find((t) => t.id === timeControl) ?? TIME_CONTROLS[1];
      const startsAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      const safeEntryFee = Number.isFinite(entryFeeCrowns) ? Math.max(10, Math.floor(entryFeeCrowns)) : 10;
      const safeSponsored = Number.isFinite(sponsoredPoolCrowns) ? Math.max(100, Math.floor(sponsoredPoolCrowns)) : 100;
      const safeCut = Number.isFinite(organizerCutPercent) ? Math.min(15, Math.max(0, Math.floor(organizerCutPercent))) : 0;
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
    onSuccess: () => {
      toast.success("Tournament created and listed in the hub.");
      queryClient.invalidateQueries({ queryKey: ["tournaments"] });
      setTitle("");
      onClose();
    },
    onError: (err: unknown) => {
      const message =
        (err as { message?: string })?.message ||
        "Failed to create tournament";
      toast.error(message);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) {
      toast.error("Please enter a tournament title (at least 3 characters).");
      return;
    }
    mutation.mutate();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-lg bg-[#141923] border-[#1E2534]">
      <form onSubmit={handleSubmit} className="space-y-5 text-text-primary">
        <div className="border-b border-[#1E2534] pb-3">
          <h2 className="font-headline-md text-xl font-bold">Host a Knockout Tournament</h2>
          <p className="text-xs text-[#9BA3B4] mt-0.5">
            Single-Elimination bracket • Server-managed escrow • Automatic payouts
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-stats-mono uppercase tracking-wider text-[#D0C5B2]">
            Tournament Name
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Friday Night Blitz Knockout"
            maxLength={80}
            required
            className="w-full min-h-[44px] px-3 rounded bg-surface border border-[#1E2534] focus:border-gold focus:outline-none text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-stats-mono uppercase tracking-wider text-[#D0C5B2]">
            Funding Mode
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: "player_funded", label: "Entry Fee Pool" },
                { id: "organizer_funded", label: "Sponsored (Freeroll)" },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setFundingMode(mode.id)}
                className={cn(
                  "min-h-[44px] rounded border text-xs font-headline-md font-bold transition-colors",
                  fundingMode === mode.id
                    ? "bg-gold/15 border-gold text-primary"
                    : "bg-surface border-[#1E2534] text-[#9BA3B4] hover:border-gold/40"
                )}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-[11px] font-stats-mono uppercase tracking-wider text-[#D0C5B2]">
              Time Control
            </label>
            <select
              value={timeControl}
              onChange={(e) => setTimeControl(e.target.value as TournamentTimeControl)}
              className="w-full min-h-[44px] px-3 rounded bg-surface border border-[#1E2534] text-sm focus:border-gold focus:outline-none"
            >
              {TIME_CONTROLS.map((tc) => (
                <option key={tc.id} value={tc.id}>
                  {tc.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-stats-mono uppercase tracking-wider text-[#D0C5B2]">
              Bracket Size
            </label>
            <select
              value={bracketSize}
              onChange={(e) => setBracketSize(Number(e.target.value) as BracketSize)}
              className="w-full min-h-[44px] px-3 rounded bg-surface border border-[#1E2534] text-sm focus:border-gold focus:outline-none"
            >
              {BRACKET_SIZES.map((sz) => (
                <option key={sz} value={sz}>
                  {sz} Players
                </option>
              ))}
            </select>
          </div>
        </div>

        {fundingMode === "player_funded" ? (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-stats-mono uppercase tracking-wider text-[#D0C5B2]">
                Entry Fee (Crowns)
              </label>
              <input
                type="number"
                min={10}
                max={100000}
                value={entryFeeCrowns}
                onChange={(e) => setEntryFeeCrowns(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 rounded bg-surface border border-[#1E2534] font-stats-mono text-sm focus:border-gold focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-stats-mono uppercase tracking-wider text-[#D0C5B2]">
                Your Cut (0–15%)
              </label>
              <input
                type="number"
                min={0}
                max={15}
                value={organizerCutPercent}
                onChange={(e) => setOrganizerCutPercent(Math.min(15, Math.max(0, Number(e.target.value))))}
                className="w-full min-h-[44px] px-3 rounded bg-surface border border-[#1E2534] font-stats-mono text-sm focus:border-gold focus:outline-none"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <label className="text-[11px] font-stats-mono uppercase tracking-wider text-[#D0C5B2]">
              Sponsored Pool Locked From Your Wallet (Crowns)
            </label>
            <input
              type="number"
              min={100}
              max={1000000}
              value={sponsoredPoolCrowns}
              onChange={(e) => setSponsoredPoolCrowns(Number(e.target.value))}
              className="w-full min-h-[44px] px-3 rounded bg-surface border border-[#1E2534] font-stats-mono text-sm focus:border-gold focus:outline-none"
            />
          </div>
        )}

        {/* Live Integer Escrow Preview */}
        <div className="rounded-md bg-surface border border-[#1E2534] p-3.5 space-y-2 text-xs font-stats-mono">
          <div className="flex justify-between text-[#D0C5B2]">
            <span>Full Bracket Escrow Pot</span>
            <span className="font-bold text-text-primary">{projectedPayouts.totalEscrowPot.toLocaleString()} 👑</span>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1 border-t border-[#1E2534]">
            <div>
              <span className="text-[#8C93A4] block">1st</span>
              <span className="text-primary font-bold">{projectedPayouts.firstPrizeCrowns.toLocaleString()}</span>
            </div>
            <div>
              <span className="text-[#8C93A4] block">2nd</span>
              <span className="text-text-primary font-bold">{projectedPayouts.secondPrizeCrowns.toLocaleString()}</span>
            </div>
            <div>
              <span className="text-[#8C93A4] block">3rd (Tied)</span>
              <span className="text-text-primary font-bold">{projectedPayouts.thirdPrizeCrowns.toLocaleString()}</span>
            </div>
          </div>
          {fundingMode === "player_funded" && (
            <div className="flex justify-between text-[11px] text-[#8C93A4] pt-1 border-t border-[#1E2534]">
              <span>CheckMate Fee (5%): {projectedPayouts.platformFeeCrowns.toLocaleString()}</span>
              <span>Organizer ({organizerCutPercent}%): {projectedPayouts.organizerCutCrowns.toLocaleString()}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded text-xs font-headline-md font-semibold text-[#9BA3B4] hover:text-text-primary"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={mutation.isPending}
            className="min-h-[44px] px-5 rounded bg-gold text-surface font-headline-md text-sm font-bold shadow-[0_3px_0_#7D6530] hover:brightness-105 disabled:opacity-60 transition-all"
          >
            {mutation.isPending ? "Creating..." : "Create Tournament"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
