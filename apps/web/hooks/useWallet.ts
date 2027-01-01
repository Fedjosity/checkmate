import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { Wallet } from '@checkmate/shared-types';
import { getBalance } from '@/lib/api/wallet';
import { useWalletStore } from '@/store/wallet.store';
import { useAuth } from './useAuth';
import { formatCrowns } from '@/lib/utils/exchangeRate';

interface BalanceEnvelope {
  data?: { wallet?: Wallet };
  wallet?: Wallet;
}

export function useWallet() {
  const { user, isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const { wallet, setWallet, setLoading, clearWallet } = useWalletStore();
  const uid = user?.uid ?? null;

  const query = useQuery({
    queryKey: ['wallet', 'balance', uid],
    queryFn: getBalance,
    refetchInterval: 30_000,
    enabled: isAuthenticated && Boolean(uid),
  });

  useEffect(() => {
    if (!isAuthenticated || !uid) {
      clearWallet();
      queryClient.removeQueries({ queryKey: ['wallet'] });
      return;
    }
    if (query.data) {
      const payload = query.data as unknown as BalanceEnvelope;
      const w = payload?.data?.wallet ?? payload?.wallet;
      if (w) setWallet(w);
    }
  }, [isAuthenticated, uid, query.data, setWallet, clearWallet, queryClient]);

  useEffect(() => {
    if (isAuthenticated && uid) {
      setLoading(query.isLoading);
    }
  }, [isAuthenticated, uid, query.isLoading, setLoading]);

  const availableBalance = isAuthenticated && uid ? (wallet?.availableBalance ?? 0) : 0;
  const stakedBalance = isAuthenticated && uid ? (wallet?.stakedBalance ?? 0) : 0;
  const availableUSD = availableBalance / 100; // 100 Crowns = $1

  return {
    wallet: isAuthenticated && uid ? wallet : null,
    isLoading: isAuthenticated && uid ? query.isLoading : false,
    isError: isAuthenticated && uid ? query.isError : false,
    availableBalance,
    stakedBalance,
    availableUSD,
    stakedUSD: stakedBalance / 100,
    bonusUSD: isAuthenticated && uid ? (wallet?.bonusBalance ?? 0) / 100 : 0,
    formattedBalance: formatCrowns(availableBalance),
    hasBalance: availableBalance > 0,
    refetch: query.refetch,
  };
}
