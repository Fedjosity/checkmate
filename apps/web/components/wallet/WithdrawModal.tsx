"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_WITHDRAWAL_FEE_PERCENT } from "@checkmate/shared-types";
import { useWallet } from "@/hooks/useWallet";
import { useAuth } from "@/hooks/useAuth";
import { useLocalCurrency } from "@/hooks/useLocalCurrency";
import { initiateWithdrawal, createKycSession } from "@/lib/api/wallet";
import { getApiErrorMessage } from "@/lib/api/client";
import {
  DIDIT_REDIRECT_HOSTS,
  formatUsd,
  maskAccountNumber,
  safeExternalRedirect,
} from "@/lib/utils/walletUi";
import { toast } from "sonner";
import CloseIcon from "@mui/icons-material/Close";
import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import VerifiedUserIcon from "@mui/icons-material/VerifiedUser";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";

const MIN_WITHDRAWAL_CROWNS = 200;

interface WithdrawModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function WithdrawModal({ isOpen, onClose, onSuccess }: WithdrawModalProps) {
  const { availableBalance, refetch } = useWallet();
  const { user } = useAuth();
  const { formatLocal, currency, isLoading: isCurrencyLoading } = useLocalCurrency();
  const queryClient = useQueryClient();

  const [rawAmount, setRawAmount] = useState<string>("");

  const withdrawMutation = useMutation({
    mutationFn: (crowns: number) => initiateWithdrawal({ crowns }),
    onSuccess: async () => {
      toast.success("Withdrawal submitted via Flutterwave");
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ["wallet", "transactions"] });
      setRawAmount("");
      onSuccess?.();
      onClose();
    },
    onError: (err: unknown) => {
      toast.error(getApiErrorMessage(err, "Withdrawal failed"));
    },
  });

  const kycMutation = useMutation({
    mutationFn: createKycSession,
    onSuccess: (res) => {
      if (!safeExternalRedirect(res.data?.url, DIDIT_REDIRECT_HOSTS)) {
        toast.error("Could not start identity verification");
      }
    },
    onError: (err: unknown) => {
      toast.error(getApiErrorMessage(err, "Failed to start identity verification"));
    },
  });

  const handleRequestClose = () => {
    if (withdrawMutation.isPending) return;
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !withdrawMutation.isPending) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, withdrawMutation.isPending, onClose]);

  if (!isOpen) return null;

  const bankAccount = user?.bankAccount;
  const kycStatus = user?.kycStatus || "unverified";
  const isKycVerified = kycStatus === "verified";

  const grossCrowns = Math.max(0, Math.floor(Number(rawAmount) || 0));
  const feeCrowns = Math.round((grossCrowns * DEFAULT_WITHDRAWAL_FEE_PERCENT) / 100);
  const netCrowns = Math.max(0, grossCrowns - feeCrowns);

  const grossUsd = grossCrowns / 100;
  const feeUsd = feeCrowns / 100;
  const netUsd = netCrowns / 100;

  const exceedsBalance = grossCrowns > availableBalance;
  const belowMinimum = rawAmount.length > 0 && grossCrowns < MIN_WITHDRAWAL_CROWNS;
  const canSubmit =
    isKycVerified &&
    Boolean(bankAccount) &&
    !exceedsBalance &&
    grossCrowns >= MIN_WITHDRAWAL_CROWNS &&
    !withdrawMutation.isPending;

  const applyPercent = (pct: number) => {
    const nextVal = pct === 1 ? availableBalance : Math.floor(availableBalance * pct);
    setRawAmount(nextVal > 0 ? String(nextVal) : "");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    withdrawMutation.mutate(grossCrowns);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0A0C10]/80 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Withdraw to Bank"
      onClick={handleRequestClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[460px] max-h-[92vh] bg-[#1E222B] border border-[#282E3A] rounded-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#282E3A] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-[19px] font-bold tracking-[-0.015em] text-[#F4F1EA]">
              Withdraw to Bank
            </h2>
            <p className="text-[12px] text-[#9BA3B4] mt-0.5">
              Available:{" "}
              <span className="font-tabular font-semibold text-[#F4F1EA]">
                {availableBalance.toLocaleString()} Crowns
              </span>
            </p>
          </div>
          <button
            type="button"
            disabled={withdrawMutation.isPending}
            onClick={handleRequestClose}
            aria-label="Close withdrawal modal"
            className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-[#9BA3B4] hover:text-[#F4F1EA] hover:bg-[#252A36] disabled:opacity-40 cursor-pointer"
          >
            <CloseIcon fontSize="small" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* KYC Gate Banner */}
          {!isKycVerified && (
            <div className="bg-[#C9A84C]/12 border border-[#C9A84C]/40 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-[12px] text-[#F4F1EA]">
                <VerifiedUserIcon
                  sx={{ fontSize: 18 }}
                  className="text-[#C9A84C] shrink-0 mt-0.5"
                />
                <div>
                  <div className="font-bold text-[#F4F1EA]">
                    {kycStatus === "pending"
                      ? "Verification in Progress"
                      : kycStatus === "resubmitted"
                      ? "Identity Verification Under Review"
                      : "Identity Verification Required"}
                  </div>
                  <p className="text-[#9BA3B4] mt-0.5">
                    {kycStatus === "pending" || kycStatus === "resubmitted"
                      ? "Your Didit verification is being reviewed. Payouts unlock automatically once approved."
                      : "Complete Didit KYC identity verification to unlock bank payouts."}
                  </p>
                </div>
              </div>
              {kycStatus !== "pending" && kycStatus !== "resubmitted" && (
                <button
                  type="button"
                  disabled={kycMutation.isPending}
                  onClick={() => kycMutation.mutate()}
                  className="min-h-[44px] px-3.5 rounded-lg bg-[#C9A84C] hover:bg-[#D4B45B] text-[#101216] text-[12px] font-bold shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  {kycMutation.isPending ? "Starting..." : "Verify Now"}
                </button>
              )}
            </div>
          )}

          {/* Crown Amount Input + Quick % Chips */}
          <div>
            <label
              htmlFor="withdraw-crowns-input"
              className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4] mb-1.5"
            >
              Withdrawal Amount (Crowns)
            </label>

            <div className="relative">
              <Image
                src="/Crown Coin Logo Official.png"
                alt=""
                width={16}
                height={16}
                className="w-4 h-4 object-contain absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                id="withdraw-crowns-input"
                type="text"
                inputMode="numeric"
                placeholder={`Min. ${MIN_WITHDRAWAL_CROWNS}`}
                value={rawAmount}
                onChange={(e) => setRawAmount(e.target.value.replace(/\D/g, ""))}
                className={`w-full min-h-[48px] pl-10 pr-24 rounded-xl bg-[#161920] border font-tabular text-[18px] font-bold text-[#F4F1EA] placeholder:text-[#9BA3B4]/50 focus:outline-none focus:border-[#C9A84C] ${
                  exceedsBalance ? "border-[#D9534F]" : "border-[#282E3A]"
                }`}
              />
              <span className="font-tabular text-[12px] text-[#9BA3B4] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
                {formatUsd(grossUsd)}
              </span>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-2">
              {[
                { label: "25%", pct: 0.25 },
                { label: "50%", pct: 0.5 },
                { label: "Max", pct: 1 },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => applyPercent(chip.pct)}
                  className="min-h-[44px] rounded-lg bg-[#161920] hover:bg-[#252A36] border border-[#282E3A] font-tabular text-[13px] font-semibold text-[#F4F1EA] transition-colors cursor-pointer"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {exceedsBalance && (
              <p className="mt-2 text-[12px] font-medium text-[#D9534F] flex items-center gap-1.5">
                <ErrorOutlineIcon sx={{ fontSize: 16 }} />
                <span>Amount exceeds your available balance.</span>
              </p>
            )}
            {!exceedsBalance && belowMinimum && (
              <p className="mt-2 text-[12px] font-medium text-[#D9534F] flex items-center gap-1.5">
                <ErrorOutlineIcon sx={{ fontSize: 16 }} />
                <span>
                  Minimum withdrawal is {MIN_WITHDRAWAL_CROWNS.toLocaleString()} Crowns ($
                  {(MIN_WITHDRAWAL_CROWNS / 100).toFixed(2)} USD).
                </span>
              </p>
            )}
          </div>

          {/* Saved Bank Account Card */}
          <div className="bg-[#161920] border border-[#282E3A] rounded-xl p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-[#1E222B] border border-[#282E3A] flex items-center justify-center shrink-0">
                <AccountBalanceIcon
                  sx={{ fontSize: 18 }}
                  className="text-[#C9A84C]"
                  aria-hidden="true"
                />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9BA3B4]">
                  Destination Account
                </div>
                {bankAccount ? (
                  <div className="text-[13px] font-bold text-[#F4F1EA] truncate mt-0.5">
                    {bankAccount.bankName} • {maskAccountNumber(bankAccount.accountNumber)} —{" "}
                    {bankAccount.accountName}
                  </div>
                ) : (
                  <div className="text-[13px] text-[#9BA3B4] mt-0.5">
                    No bank account linked yet
                  </div>
                )}
              </div>
            </div>

            <Link
              href="/settings"
              onClick={onClose}
              className="min-h-[44px] px-2 inline-flex items-center text-[12px] font-semibold text-[#C9A84C] hover:text-[#D4B45B] shrink-0"
            >
              {bankAccount ? "Change in Settings" : "Add in Settings"}
            </Link>
          </div>

          {/* Live 8% Fee Breakdown Box */}
          <div className="bg-[#161920] border border-[#282E3A] rounded-xl p-4 space-y-2.5 text-[13px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#9BA3B4]">Gross Amount</span>
              <span className="font-tabular font-semibold text-[#F4F1EA]">
                {grossCrowns.toLocaleString()} Crowns ({formatUsd(grossUsd)})
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[#9BA3B4]">
                {DEFAULT_WITHDRAWAL_FEE_PERCENT}% Withdrawal Fee
              </span>
              <span className="font-tabular font-semibold text-[#D9534F]">
                -{feeCrowns.toLocaleString()} Crowns (-{formatUsd(feeUsd)})
              </span>
            </div>

            <div className="pt-2.5 border-t border-[#282E3A] flex items-baseline justify-between gap-2">
              <span className="font-semibold text-[#F4F1EA]">Net Payout to Bank</span>
              <div className="text-right">
                <div className="font-tabular text-[17px] font-bold text-[#67C28D]">
                  {isCurrencyLoading
                    ? "..."
                    : currency === "USD"
                    ? formatUsd(netUsd)
                    : `${formatLocal(netUsd)} ${currency}`}
                </div>
                <div className="font-tabular text-[11px] text-[#9BA3B4]">
                  {netCrowns.toLocaleString()} Crowns • {formatUsd(netUsd)} USD
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Primary CTA */}
        <div className="px-5 py-4 border-t border-[#282E3A] bg-[#1E222B] space-y-2.5 shrink-0">
          <div className="pb-[5px]">
            <button
              type="submit"
              disabled={!canSubmit}
              className="btn-gold-3d disabled:opacity-45 disabled:pointer-events-none w-full min-h-[50px] rounded-xl text-[15px] font-bold cursor-pointer"
            >
              {withdrawMutation.isPending ? "Processing..." : "Confirm Withdrawal"}
            </button>
          </div>
          <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#9BA3B4]">
            <LockOutlinedIcon sx={{ fontSize: 14 }} className="text-[#4B9B6E]" aria-hidden="true" />
            <span>Processed securely via Flutterwave</span>
          </div>
        </div>
      </form>
    </div>
  );
}
