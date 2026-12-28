"use client";

import { useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import type { Transaction } from "@checkmate/shared-types";
import { getTransactions } from "@/lib/api/wallet";
import { TransactionRow } from "./TransactionRow";
import { Skeleton } from "../ui/Skeleton";
import { Button } from "../ui/Button";
import ReceiptIcon from "@mui/icons-material/Receipt";

interface TransactionsEnvelope {
  data?: {
    transactions?: Transaction[];
    total?: number;
  };
}

export function TransactionsList() {
  const [page, setPage] = useState(1);
  const limit = 10;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["wallet", "transactions", page, limit],
    queryFn: () => getTransactions(page, limit),
    placeholderData: keepPreviousData,
  });

  if (isLoading && !data) {
    return (
      <div className="space-y-3">
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-20 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <div className="text-center py-10 space-y-3">
        <p className="text-red-500 text-sm">Failed to load transactions.</p>
        <Button variant="secondary" size="sm" onClick={() => refetch()}>
          Try Again
        </Button>
      </div>
    );
  }

  const envelope = data as unknown as TransactionsEnvelope | undefined;
  const transactions: Transaction[] = envelope?.data?.transactions ?? [];
  const total = envelope?.data?.total ?? 0;
  const hasMore = page * limit < total;

  if (transactions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="w-16 h-16 rounded-full bg-surface-bright flex items-center justify-center text-muted mb-4 border border-border">
          <ReceiptIcon fontSize="large" />
        </div>
        <h3 className="text-lg font-bold text-white tracking-widest uppercase">
          No Transactions Yet
        </h3>
        <p className="text-sm text-muted mt-2 max-w-sm">
          Your purchase and withdrawal history will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-in slide-in-from-bottom-4 duration-500">
      <div className="space-y-3">
        {transactions.map((tx) => (
          <TransactionRow key={tx.id} tx={tx} />
        ))}
      </div>

      <div className="flex justify-between items-center pt-4">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          disabled={page === 1}
        >
          ← Previous
        </Button>
        <span className="text-xs text-muted font-stats-mono">Page {page}</span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setPage((p) => p + 1)}
          disabled={!hasMore}
        >
          Next →
        </Button>
      </div>
    </div>
  );
}
