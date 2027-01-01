"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import Image from "next/image";
import { useSearchParams, useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useWallet } from "@/hooks/useWallet";
import { useLocalCurrency } from "@/hooks/useLocalCurrency";
import { createKycSession } from "@/lib/api/wallet";
import { getApiErrorMessage } from "@/lib/api/client";
import {
  DIDIT_REDIRECT_HOSTS,
  formatUsd,
  safeExternalRedirect,
} from "@/lib/utils/walletUi";
import { getSocket } from "@/lib/socket/client";
import { useAuthStore } from "@/store/auth.store";
import { Skeleton } from "@/components/ui/Skeleton";
import { BuyCrownsPanel } from "@/components/wallet/BuyCrownsPanel";
import { TransactionsList } from "@/components/wallet/TransactionsList";
import { WithdrawModal } from "@/components/wallet/WithdrawModal";
import { toast } from "sonner";
import VerifiedUserIcon from "@mui/icons-material/VerifiedUser";
import GppMaybeIcon from "@mui/icons-material/GppMaybe";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";

function WalletPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const {
    wallet,
    isLoading,
    isError: isWalletError,
    formattedBalance,
    availableUSD,
    stakedBalance,
    refetch,
  } = useWallet();
  const { formatLocal, currency, isLoading: isCurrencyLoading } = useLocalCurrency();

  const [activeTab, setActiveTab] = useState<"buy" | "history">(() =>
    searchParams.get("action") === "history" ? "history" : "buy"
  );
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(
    () => searchParams.get("action") === "withdraw"
  );

  const lastHandledParams = useRef<string>("");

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

  // Handle redirect callbacks (?deposit=complete, ?kyc=complete, ?action=...)
  useEffect(() => {
    const paramString = searchParams.toString();
    if (!paramString || lastHandledParams.current === paramString) return;

    const depositStatus = searchParams.get("deposit");
    const kycParam = searchParams.get("kyc");
    const action = searchParams.get("action");
    let shouldClearUrl = false;

    if (depositStatus === "complete") {
      toast.success("Deposit successful! Your Crowns are being credited.");
      void refetch();
      shouldClearUrl = true;
    } else if (depositStatus === "failed") {
      toast.error("Deposit failed or was cancelled.");
      shouldClearUrl = true;
    }

    if (kycParam === "complete") {
      toast.success("Verification submitted! We will update your KYC status shortly.");
      shouldClearUrl = true;
    }

    if (action === "withdraw" || action === "deposit" || action === "history") {
      shouldClearUrl = true;
    }

    if (shouldClearUrl) {
      lastHandledParams.current = paramString;
      router.replace("/wallet");
    }
  }, [searchParams, router, refetch]);

  // Listen for live Didit KYC status updates pushed by the API webhook
  useEffect(() => {
    const socket = getSocket();
    const handleKycUpdate = (payload: {
      kycStatus?: "verified" | "failed" | "resubmitted" | "pending";
    }) => {
      if (!payload?.kycStatus) return;
      const currentUser = useAuthStore.getState().user;
      if (currentUser) {
        useAuthStore.getState().setUser({
          ...currentUser,
          kycStatus: payload.kycStatus,
        });
      }
      if (payload.kycStatus === "verified") {
        toast.success("Identity verified! Bank withdrawals are now unlocked.");
      } else if (payload.kycStatus === "failed") {
        toast.error("Identity verification was declined. Check your email for details.");
      } else if (payload.kycStatus === "resubmitted") {
        toast.info("Additional verification details requested. Check your email.");
      }
    };
    socket.on("kyc:status_update", handleKycUpdate);
    return () => {
      socket.off("kyc:status_update", handleKycUpdate);
    };
  }, []);

  const kycStatus = user?.kycStatus ?? "unverified";
  const isKycVerified = kycStatus === "verified";
  const isKycPending = kycStatus === "pending" || kycStatus === "resubmitted";

  const usdFormatted = formatUsd(availableUSD);

  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-12 space-y-5">
      {/* 1. PAGE HEADER */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <Image
            src="/Crown Coin Logo Official.png"
            alt=""
            width={48}
            height={48}
            className="w-11 h-11 sm:w-12 sm:h-12 object-contain shrink-0 mt-0.5"
          />
          <div className="min-w-0">
            <h1 className="text-[26px] sm:text-[30px] font-bold tracking-[-0.025em] leading-tight text-[#F4F1EA]">
              Wallet
            </h1>
            <p className="mt-1 text-[13px] sm:text-[14px] text-[#9BA3B4] leading-snug">
              100 Crowns = $1.00 USD • Instant Escrow • 0% 1v1 Match Rake
            </p>
          </div>
        </div>

        {/* KYC Status Pill */}
        {isKycVerified ? (
          <div className="min-h-[44px] px-3.5 rounded-lg text-[12px] sm:text-[13px] font-semibold inline-flex items-center gap-2 bg-[#4B9B6E]/15 text-[#67C28D] ring-1 ring-[#4B9B6E]/40 shrink-0">
            <VerifiedUserIcon sx={{ fontSize: 16 }} aria-hidden="true" />
            <span>KYC Verified</span>
          </div>
        ) : isKycPending ? (
          <div className="min-h-[44px] px-3.5 rounded-lg text-[12px] sm:text-[13px] font-semibold inline-flex items-center gap-2 bg-[#C9A84C]/12 text-[#C9A84C] ring-1 ring-[#C9A84C]/40 shrink-0">
            <GppMaybeIcon sx={{ fontSize: 16 }} aria-hidden="true" />
            <span>{kycStatus === "resubmitted" ? "KYC Under Review" : "KYC Pending"}</span>
          </div>
        ) : (
          <button
            type="button"
            disabled={kycMutation.isPending}
            onClick={() => kycMutation.mutate()}
            className="min-h-[44px] px-3.5 rounded-lg text-[12px] sm:text-[13px] font-semibold inline-flex items-center gap-2 bg-[#C9A84C]/12 text-[#C9A84C] ring-1 ring-[#C9A84C]/45 hover:bg-[#C9A84C]/20 transition-colors shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <GppMaybeIcon sx={{ fontSize: 16 }} aria-hidden="true" />
            <span>{kycMutation.isPending ? "Starting KYC..." : "Verify Identity (Didit)"}</span>
          </button>
        )}
      </div>

      {/* 2. HERO BALANCE BAR */}
      <section
        aria-label="Wallet Balance Summary"
        className="bg-[#1E222B] rounded-xl border border-[#282E3A] border-t-2 border-t-[#C9A84C]/70 p-5 sm:p-6"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          {/* Available Balance */}
          <div className="flex items-center gap-4 min-w-0">
            <Image
              src="/Crown Coin Logo Official.png"
              alt="Crowns"
              width={56}
              height={56}
              className="w-12 h-12 sm:w-14 sm:h-14 object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4]">
                Available Balance
              </div>
              {isLoading ? (
                <Skeleton className="h-9 w-48 mt-1" />
              ) : isWalletError && !wallet ? (
                <div className="mt-1 flex flex-wrap items-center gap-3">
                  <span className="text-[14px] font-semibold text-[#D9534F]">
                    Unable to load balance
                  </span>
                  <button
                    type="button"
                    onClick={() => void refetch()}
                    className="min-h-[44px] px-3.5 rounded-lg bg-[#252A36] hover:bg-[#2E3544] text-[12px] font-semibold text-[#F4F1EA] cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <>
                  <div className="mt-0.5 font-tabular text-[28px] sm:text-[34px] font-bold tracking-tight leading-none text-[#F4F1EA]">
                    {formattedBalance} Crowns
                  </div>
                  <div className="mt-1.5 font-tabular text-[12px] sm:text-[13px] text-[#9BA3B4]">
                    {currency !== "USD"
                      ? `≈ ${isCurrencyLoading ? "..." : formatLocal(availableUSD)} ${currency} / ${usdFormatted} USD`
                      : `≈ ${usdFormatted} USD`}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Active Escrow Stat */}
          <div className="flex items-center gap-5 lg:border-l lg:border-[#282E3A] lg:pl-6 pt-4 lg:pt-0 border-t lg:border-t-0 border-[#282E3A]">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4]">
                <LockOutlinedIcon sx={{ fontSize: 14 }} className="text-[#C9A84C]" aria-hidden="true" />
                <span>In Active Escrow</span>
              </div>
              {isLoading ? (
                <Skeleton className="h-6 w-28 mt-1" />
              ) : (
                <div className="mt-1 font-tabular text-[18px] font-bold text-[#F4F1EA] leading-tight">
                  {stakedBalance.toLocaleString()} Crowns
                </div>
              )}
              <div className="mt-0.5 text-[12px] text-[#9BA3B4]">
                Locked in live matches &amp; brackets
              </div>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0 lg:pl-2">
            <div className="pb-[5px]">
              <button
                type="button"
                onClick={() => setActiveTab("buy")}
                className="btn-gold-3d w-full sm:w-auto min-h-[48px] px-6 rounded-xl text-[14px] font-bold cursor-pointer"
              >
                Buy Crowns
              </button>
            </div>
            <button
              type="button"
              onClick={() => setIsWithdrawModalOpen(true)}
              className="min-h-[48px] px-5 rounded-xl bg-[#161920] hover:bg-[#252A36] border border-[#282E3A] text-[14px] font-semibold text-[#F4F1EA] transition-colors cursor-pointer sm:mb-[5px]"
            >
              Withdraw to Bank
            </button>
          </div>
        </div>
      </section>

      {/* 3. MAIN 2-TAB SECTION */}
      <section aria-label="Wallet Actions" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="inline-flex items-center bg-[#101216] border border-[#282E3A] rounded-xl p-1 gap-1"
            role="tablist"
            aria-label="Wallet sections"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "buy"}
              onClick={() => setActiveTab("buy")}
              className={`min-h-[44px] px-4 sm:px-5 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer ${
                activeTab === "buy"
                  ? "bg-[#1E222B] text-[#F4F1EA] ring-1 ring-[#282E3A]"
                  : "text-[#9BA3B4] hover:text-[#F4F1EA]"
              }`}
            >
              Buy Crowns
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "history"}
              onClick={() => setActiveTab("history")}
              className={`min-h-[44px] px-4 sm:px-5 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer ${
                activeTab === "history"
                  ? "bg-[#1E222B] text-[#F4F1EA] ring-1 ring-[#282E3A]"
                  : "text-[#9BA3B4] hover:text-[#F4F1EA]"
              }`}
            >
              Transaction History
            </button>
          </div>

          <span className="text-[12px] text-[#9BA3B4]">
            {activeTab === "buy"
              ? "Instant credit upon settlement • Flutterwave PCI-DSS"
              : "Audited integer-Crown server ledger"}
          </span>
        </div>

        {activeTab === "buy" ? <BuyCrownsPanel /> : <TransactionsList />}
      </section>

      <WithdrawModal
        isOpen={isWithdrawModalOpen}
        onClose={() => setIsWithdrawModalOpen(false)}
        onSuccess={() => setActiveTab("history")}
      />
    </div>
  );
}

export default function WalletPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 space-y-5 pb-12">
          <Skeleton className="h-12 w-56" />
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-80 w-full rounded-xl" />
        </div>
      }
    >
      <WalletPageContent />
    </Suspense>
  );
}
