"use client";

import Image from "next/image";
import type { CrownBundle } from "@checkmate/shared-types";

interface CrownBundleCardProps {
  bundle: CrownBundle;
  isSelected: boolean;
  onSelect: () => void;
  localPriceLabel: string;
}

export function CrownBundleCard({
  bundle,
  isSelected,
  onSelect,
  localPriceLabel,
}: CrownBundleCardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={isSelected}
      onClick={onSelect}
      className={`relative min-h-[146px] p-4 rounded-xl text-left flex flex-col justify-between transition-colors cursor-pointer ${
        isSelected
          ? "bg-[#252A36] ring-1 ring-[#C9A84C]"
          : "bg-[#1E222B] hover:bg-[#252A36] border border-[#282E3A]"
      }`}
    >
      <div className="flex items-start justify-between gap-2 w-full">
        <Image
          src="/Crown Coin Logo Official.png"
          alt=""
          width={32}
          height={32}
          className="w-8 h-8 object-contain shrink-0"
        />
        {bundle.popular && (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#C9A84C]/20 text-[#C9A84C]">
            Popular
          </span>
        )}
      </div>

      <div className="mt-3">
        <div
          className={`font-tabular text-[20px] font-bold leading-none ${
            isSelected ? "text-[#C9A84C]" : "text-[#F4F1EA]"
          }`}
        >
          {bundle.crowns.toLocaleString()}
        </div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9BA3B4] mt-1">
          Crowns
        </div>
      </div>

      <div className="mt-3 pt-2.5 border-t border-[#282E3A] w-full flex items-baseline justify-between gap-1">
        <span className="font-tabular text-[14px] font-bold text-[#F4F1EA]">
          ${bundle.priceUSD.toFixed(2)}
        </span>
        <span className="font-tabular text-[11px] text-[#9BA3B4] truncate">
          {localPriceLabel}
        </span>
      </div>
    </button>
  );
}
