"use client";

import { useMemo, useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import type { Transaction } from "@checkmate/shared-types";
import { getTransactions } from "@/lib/api/wallet";
import { useAuth } from "@/hooks/useAuth";
import { TransactionRow } from "./TransactionRow";
import { Skeleton } from "../ui/Skeleton";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";

type HistoryFilter = "all" | "deposit" | "match_win" | "tournament" | "withdrawal";

interface TransactionsEnvelope {
  data?: {
    transactions?: Transaction[];
    total?: number;
  };
}

const FILTER_PILLS: { id: HistoryFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "deposit", label: "Deposits" },
  { id: "match_win", label: "Match Wins" },
  { id: "tournament", label: "Tournaments" },
  { id: "withdrawal", label: "Withdrawals" },
];

function matchesFilter(tx: Transaction, filter: HistoryFilter): boolean {
  if (filter === "all") return true;
  if (filter === "deposit") return tx.type === "crown_purchase";
  if (filter === "match_win") return tx.type === "match_win";
  if (filter === "withdrawal") return tx.type === "withdrawal";
  return /tournament|bracket/i.test(tx.description) || tx.type === "refund";
}

export function TransactionsList() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const limit = 15;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["wallet", "transactions", user?.uid ?? null, page, limit],
    queryFn: () => getTransactions(page, limit),
    placeholderData: keepPreviousData,
    enabled: Boolean(user?.uid),
  });

  const envelope = data as unknown as TransactionsEnvelope | undefined;
  const transactions = useMemo(
    () => envelope?.data?.transactions ?? [],
    [envelope]
  );
  const total = envelope?.data?.total ?? 0;
  const hasMore = page * limit < total;

  const filteredTransactions = useMemo(
    () => transactions.filter((tx) => matchesFilter(tx, filter)),
    [transactions, filter]
  );

  if (isLoading && !data) {
    return (
      <div className="space-y-2.5">
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-[68px] w-full rounded-xl" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <div className="bg-[#1E222B] border border-[#282E3A] rounded-xl p-8 text-center space-y-3">
        <p className="text-[13px] text-[#D9534F] font-medium">
          Failed to load transaction history.
        </p>
        <button
          type="button"
          onClick={() => refetch()}
          className="min-h-[44px] px-4 rounded-lg bg-[#252A36] hover:bg-[#2E3544] text-[13px] font-semibold text-[#F4F1EA] cursor-pointer"
        >
          Try Again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Category Filter Pills */}
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label="Filter transaction history"
      >
        {FILTER_PILLS.map((pill) => {
          const active = filter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => {
                setFilter(pill.id);
                setPage(1);
              }}
              aria-pressed={active}
              className={`min-h-[44px] px-3.5 rounded-lg text-[12px] sm:text-[13px] font-semibold transition-colors cursor-pointer ${
                active
                  ? "bg-[#252A36] ring-1 ring-[#C9A84C] text-[#F4F1EA]"
                  : "bg-[#1E222B] hover:bg-[#252A36] text-[#9BA3B4]"
              }`}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {/* Ledger Rows */}
      <div className="bg-[#1E222B] border border-[#282E3A] rounded-xl divide-y divide-[#282E3A]">
        {filteredTransactions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 px-5 text-center">
            <div className="w-12 h-12 rounded-xl bg-[#161920] border border-[#282E3A] flex items-center justify-center text-[#9BA3B4] mb-3">
              <ReceiptLongIcon />
            </div>
            <h3 className="text-[15px] font-bold text-[#F4F1EA]">
              {transactions.length === 0
                ? "No Transactions Yet"
                : "No Matching Transactions"}
            </h3>
            <p className="text-[13px] text-[#9BA3B4] mt-1 max-w-sm">
              {transactions.length === 0
                ? "Your Crown deposits, match wins, tournament entries, and bank withdrawals will appear here."
                : "Try selecting another category filter above."}
            </p>
          </div>
        ) : (
          filteredTransactions.map((tx) => <TransactionRow key={tx.id} tx={tx} />)
        )}
      </div>

      {/* Pagination */}
      {transactions.length > 0 && (
        <div className="flex justify-between items-center pt-1">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="min-h-[44px] px-4 rounded-lg bg-[#1E222B] hover:bg-[#252A36] border border-[#282E3A] text-[13px] font-semibold text-[#F4F1EA] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
          >
            ← Previous
          </button>
          <span className="text-[12px] text-[#9BA3B4] font-tabular">
            Page {page}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => p + 1)}
            disabled={!hasMore}
            className="min-h-[44px] px-4 rounded-lg bg-[#1E222B] hover:bg-[#252A36] border border-[#282E3A] text-[13px] font-semibold text-[#F4F1EA] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
          >
            Next →
          </button>
        </div>
      )}
    </div>
  );
}
