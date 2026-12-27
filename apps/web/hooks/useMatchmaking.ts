import { useState, useEffect, useCallback } from 'react';
import { useAuth } from './useAuth';
import { getSocket, refreshSocketAuth } from '../lib/socket/client';
import { joinMatchmaking, leaveMatchmaking } from '../lib/api/matchmaking';
import { createGuestSession } from '../lib/api/auth';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Rank } from '@checkmate/shared-types';

export type MatchmakingState = 'idle' | 'searching' | 'match_found' | 'timeout';

export interface MatchData {
  gameId: string;
  opponentName: string;
  opponentElo: number;
  opponentRank: Rank;
  youAre: 'white' | 'black';
}

function readStoredGuestId(): string | undefined {
  try {
    const raw = localStorage.getItem('checkmate_guest');
    if (!raw) return undefined;
    const guestData = JSON.parse(raw) as { guestId?: string; expiresAt?: string };
    if (guestData.guestId && (!guestData.expiresAt || new Date(guestData.expiresAt) > new Date())) {
      return guestData.guestId;
    }
  } catch {
    localStorage.removeItem('checkmate_guest');
  }
  return undefined;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const rec = err as { message?: string; response?: { data?: { error?: string } } };
    if (rec.response?.data?.error) return rec.response.data.error;
    if (rec.message) return rec.message;
  }
  return fallback;
}

export const useMatchmaking = () => {
  const { user } = useAuth();
  const router = useRouter();
  
  const [state, setState] = useState<MatchmakingState>('idle');
  const [matchData, setMatchData] = useState<MatchData | null>(null);

  useEffect(() => {
    const socket = getSocket();
    let redirectTimer: ReturnType<typeof setTimeout> | null = null;

    const onJoined = () => setState('searching');
    const onLeft = () => setState('idle');
    const onMatchFound = (data: MatchData) => {
      setState('match_found');
      setMatchData(data);
      redirectTimer = setTimeout(() => {
        router.push(`/game/${data.gameId}`);
      }, 1500);
    };
    const onTimeout = (data: { message: string }) => {
      setState('timeout');
      toast.error(data.message);
    };

    socket.on('matchmaking:joined', onJoined);
    socket.on('matchmaking:left', onLeft);
    socket.on('matchmaking:match_found', onMatchFound);
    socket.on('matchmaking:timeout', onTimeout);

    return () => {
      if (redirectTimer) clearTimeout(redirectTimer);
      socket.off('matchmaking:joined', onJoined);
      socket.off('matchmaking:left', onLeft);
      socket.off('matchmaking:match_found', onMatchFound);
      socket.off('matchmaking:timeout', onTimeout);
    };
  }, [router]);

  const joinQueue = useCallback(async (
    mode: 'play_online' | 'competitive' | 'online_pro',
    timeControlId: string,
    stakeAmountCrowns: number
  ) => {
    try {
      setState('searching');
      let guestId: string | undefined;

      if (!user) {
        if (mode !== 'play_online') {
          throw new Error('You must be logged in to play this mode.');
        }

        guestId = readStoredGuestId();
        if (!guestId) {
          const newGuest = await createGuestSession();
          guestId = newGuest.guestId;
          localStorage.setItem('checkmate_guest', JSON.stringify(newGuest));
          refreshSocketAuth();
        }
      }

      await joinMatchmaking({ mode, timeControlId, stakeAmountCrowns }, guestId);

      const socket = getSocket();
      socket.emit('matchmaking:join');
    } catch (error: unknown) {
      setState('idle');
      toast.error(getErrorMessage(error, 'Failed to join queue'));
    }
  }, [user]);

  const leaveQueue = useCallback(async () => {
    try {
      const guestId = !user ? readStoredGuestId() : undefined;
      await leaveMatchmaking(guestId);

      const socket = getSocket();
      socket.emit('matchmaking:leave');
      setState('idle');
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to leave queue'));
    }
  }, [user]);

  const resetState = useCallback(() => {
    setState('idle');
    setMatchData(null);
  }, []);

  return {
    state,
    matchData,
    joinQueue,
    leaveQueue,
    resetState,
  };
};
