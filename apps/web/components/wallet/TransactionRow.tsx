"use client";

import Image from "next/image";
import { format } from "date-fns";
import type { Transaction } from "@checkmate/shared-types";
import { crownsToUSD } from "@/lib/utils/exchangeRate";
import SouthWestIcon from "@mui/icons-material/SouthWest";
import NorthEastIcon from "@mui/icons-material/NorthEast";
import ReplayIcon from "@mui/icons-material/Replay";

interface TransactionRowProps {
  tx: Transaction;
}

function isTournamentTx(tx: Transaction): boolean {
  return /tournament|bracket|escrow/i.test(tx.description);
}

export function TransactionRow({ tx }: TransactionRowProps) {
  const isPositive = tx.crownsAmount > 0;
  const statusLabel =
    tx.status === "complete"
      ? tx.type === "refund"
        ? "Refunded"
        : "Completed"
      : tx.status === "pending"
      ? "Pending"
      : "Failed";

  const statusStyle =
    tx.status === "complete" && tx.type !== "refund"
      ? "bg-[#4B9B6E]/15 text-[#67C28D]"
      : tx.status === "pending"
      ? "bg-[#C9A84C]/15 text-[#C9A84C]"
      : tx.status === "failed"
      ? "bg-[#D9534F]/15 text-[#D9534F]"
      : "bg-[#282E3A] text-[#C4CBD9]";

  const typeLabel = (() => {
    switch (tx.type) {
      case "crown_purchase":
        return "Flutterwave Deposit";
      case "withdrawal":
        return "Bank Withdrawal • 8% Fee";
      case "match_win":
        return "0% Match Rake";
      case "match_entry":
        return isTournamentTx(tx) ? "Tournament Escrow" : "1v1 Match Stake";
      case "refund":
        return "Automatic Refund";
      default:
        return "Ledger Entry";
    }
  })();

  const formattedTime = (() => {
    const d = new Date(tx.createdAt);
    return Number.isNaN(d.getTime()) ? "" : format(d, "MMM d, yyyy • h:mm a");
  })();

  return (
    <div className="px-4 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-[#252A36]/55 transition-colors first:rounded-t-xl last:rounded-b-xl">
      {/* Icon + Title + Metadata */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className="w-10 h-10 rounded-lg bg-[#161920] border border-[#282E3A] flex items-center justify-center shrink-0 overflow-hidden p-1.5">
          {tx.type === "match_win" ? (
            <Image
              src="/icon-play-pvp.jpg"
              alt=""
              width={28}
              height={28}
              className="w-full h-full object-contain rounded"
            />
          ) : isTournamentTx(tx) ? (
            <Image
              src="/icon-tournaments.jpg"
              alt=""
              width={28}
              height={28}
              className="w-full h-full object-contain rounded"
            />
          ) : tx.type === "crown_purchase" ? (
            <SouthWestIcon sx={{ fontSize: 18 }} className="text-[#67C28D]" aria-hidden="true" />
          ) : tx.type === "refund" ? (
            <ReplayIcon sx={{ fontSize: 18 }} className="text-[#C9A84C]" aria-hidden="true" />
          ) : (
            <NorthEastIcon sx={{ fontSize: 18 }} className="text-[#9BA3B4]" aria-hidden="true" />
          )}
        </div>

        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-[#F4F1EA] truncate">
            {tx.description}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#9BA3B4]">
            <span className="truncate">{typeLabel}</span>
            {formattedTime && (
              <>
                <span aria-hidden="true">•</span>
                <span className="font-tabular shrink-0">{formattedTime}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Monospace Crown Delta + Status Pill */}
      <div className="flex items-center gap-3 shrink-0 ml-auto">
        <div className="text-right">
          <div
            className={`font-tabular text-[14px] font-bold inline-flex items-center gap-1 ${
              isPositive ? "text-[#67C28D]" : "text-[#F4F1EA]/85"
            }`}
          >
            <Image
              src="/Crown Coin Logo Official.png"
              alt=""
              width={14}
              height={14}
              className="w-3.5 h-3.5 object-contain shrink-0"
            />
            <span>
              {isPositive
                ? `+${tx.crownsAmount.toLocaleString()}`
                : tx.crownsAmount.toLocaleString()}
            </span>
          </div>
          <div className="font-tabular text-[11px] text-[#9BA3B4]">
            {crownsToUSD(Math.abs(tx.crownsAmount))}
          </div>
        </div>

        <span
          className={`px-2.5 py-1 rounded text-[11px] font-tabular font-semibold min-w-[82px] text-center ${statusStyle}`}
        >
          {statusLabel}
        </span>
      </div>
    </div>
  );
}
