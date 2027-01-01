"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { useMutation } from "@tanstack/react-query";
import {
  CROWN_BUNDLES,
  DEFAULT_CROWN_PURCHASE_FEE_PERCENT,
} from "@checkmate/shared-types";
import { useLocalCurrency } from "@/hooks/useLocalCurrency";
import { initiateDeposit } from "@/lib/api/wallet";
import { getApiErrorMessage } from "@/lib/api/client";
import {
  FLUTTERWAVE_REDIRECT_HOSTS,
  formatUsd,
  safeExternalRedirect,
} from "@/lib/utils/walletUi";
import { CrownBundleCard } from "./CrownBundleCard";
import { toast } from "sonner";

export function BuyCrownsPanel() {
  const { formatLocal, currency, isLoading: isCurrencyLoading } = useLocalCurrency();
  const [selectedBundleId, setSelectedBundleId] = useState<string>(
    CROWN_BUNDLES.find((b) => b.popular)?.id ?? CROWN_BUNDLES[0].id
  );

  const selectedBundle = useMemo(
    () => CROWN_BUNDLES.find((b) => b.id === selectedBundleId) ?? CROWN_BUNDLES[0],
    [selectedBundleId]
  );

  // Integer-cent fee math matching apps/api wallet.controller.ts (100 Crowns = 100 cents)
  const subtotalCents = selectedBundle.crowns;
  const feeCents = Math.round(
    (subtotalCents * DEFAULT_CROWN_PURCHASE_FEE_PERCENT) / 100
  );
  const totalCents = subtotalCents + feeCents;

  const subtotalUsd = subtotalCents / 100;
  const feeUsd = feeCents / 100;
  const totalUsd = totalCents / 100;

  const depositMutation = useMutation({
    mutationFn: () => initiateDeposit({ bundleId: selectedBundle.id }),
    onSuccess: (res) => {
      if (!safeExternalRedirect(res.data?.paymentLink, FLUTTERWAVE_REDIRECT_HOSTS)) {
        toast.error("Could not generate a valid Flutterwave payment link");
      }
    },
    onError: (err: unknown) => {
      toast.error(getApiErrorMessage(err, "Failed to initiate deposit"));
    },
  });

  const formatLocalSafe = (usd: number) =>
    isCurrencyLoading ? "..." : currency === "USD" ? "" : formatLocal(usd);

  return (
    <div className="space-y-4">
      {/* Crown Bundle Grid */}
      <div
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3"
        role="radiogroup"
        aria-label="Select a Crown bundle"
      >
        {CROWN_BUNDLES.map((bundle) => (
          <CrownBundleCard
            key={bundle.id}
            bundle={bundle}
            isSelected={selectedBundle.id === bundle.id}
            onSelect={() => setSelectedBundleId(bundle.id)}
            localPriceLabel={
              currency === "USD"
                ? `${bundle.crowns / 100} USD`
                : formatLocalSafe(bundle.priceUSD)
            }
          />
        ))}
      </div>

      {/* Order Summary Strip */}
      <div className="bg-[#1E222B] border border-[#282E3A] rounded-xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-[#161920] rounded-lg px-3.5 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#9BA3B4]">
              Selected Bundle
            </div>
            <div className="mt-1 font-tabular text-[14px] font-bold text-[#C9A84C] inline-flex items-center gap-1.5">
              <Image
                src="/Crown Coin Logo Official.png"
                alt=""
                width={14}
                height={14}
                className="w-3.5 h-3.5 object-contain shrink-0"
              />
              <span>{selectedBundle.crowns.toLocaleString()}</span>
            </div>
          </div>

          <div className="bg-[#161920] rounded-lg px-3.5 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#9BA3B4]">
              Subtotal
            </div>
            <div className="mt-1 font-tabular text-[14px] font-bold text-[#F4F1EA]">
              {formatUsd(subtotalUsd)}
            </div>
            {currency !== "USD" && (
              <div className="font-tabular text-[10px] text-[#9BA3B4]">
                {formatLocalSafe(subtotalUsd)}
              </div>
            )}
          </div>

          <div className="bg-[#161920] rounded-lg px-3.5 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#9BA3B4]">
              {DEFAULT_CROWN_PURCHASE_FEE_PERCENT}% Purchase Fee
            </div>
            <div className="mt-1 font-tabular text-[14px] font-semibold text-[#9BA3B4]">
              {formatUsd(feeUsd)}
            </div>
            {currency !== "USD" && (
              <div className="font-tabular text-[10px] text-[#9BA3B4]">
                {formatLocalSafe(feeUsd)}
              </div>
            )}
          </div>

          <div className="bg-[#161920] rounded-lg px-3.5 py-2.5 ring-1 ring-[#282E3A]">
            <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#9BA3B4]">
              Total Payable
            </div>
            <div className="mt-1 font-tabular text-[15px] font-bold text-[#F4F1EA]">
              {formatUsd(totalUsd)}
            </div>
            {currency !== "USD" && (
              <div className="font-tabular text-[10px] text-[#9BA3B4]">
                {formatLocalSafe(totalUsd)}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-2">
          <div className="pb-[5px]">
            <button
              type="button"
              disabled={depositMutation.isPending}
              onClick={() => depositMutation.mutate()}
              className="btn-gold-3d disabled:opacity-55 disabled:pointer-events-none w-full min-h-[52px] px-4 rounded-xl text-[14px] sm:text-[15px] font-bold leading-snug cursor-pointer"
            >
              {depositMutation.isPending
                ? "Connecting to Flutterwave..."
                : "Pay with Flutterwave (Card • Bank Transfer • USSD)"}
            </button>
          </div>
          <p className="text-center text-[11px] text-[#9BA3B4]">
            Crowns settle directly into your CheckMate balance with 0% 1v1 match rake.
          </p>
        </div>
      </div>
    </div>
  );
}
