import { apiClient as api, unwrapApiResponse } from './client';

export interface QueueDepthData {
  mode: string;
  timeControlId: string;
  stakeAmountCrowns: number;
  depth: number;
}

export const getQueueDepths = async (): Promise<QueueDepthData[]> => {
  const res = await api.get('/v1/matchmaking/depths');
  return unwrapApiResponse<{ depths: QueueDepthData[] }>(res, 'Failed to load queue depths').depths;
};

export const joinMatchmaking = async (
  params: {
    mode: 'play_online' | 'competitive' | 'online_pro' | 'paid' | 'friendly';
    timeControlId: string;
    stakeAmountCrowns: number;
  },
  guestId?: string
): Promise<{ queued: boolean; queuePosition?: number }> => {
  const headers: Record<string, string> = {};
  if (guestId) headers['X-Guest-Id'] = guestId;
  const res = await api.post('/v1/matchmaking/join', params, { headers });
  return unwrapApiResponse<{ queued: boolean; queuePosition?: number }>(
    res,
    'Failed to join matchmaking'
  );
};

export const leaveMatchmaking = async (
  guestId?: string
): Promise<{ left: boolean; crownsReturned: number }> => {
  const headers: Record<string, string> = {};
  if (guestId) headers['X-Guest-Id'] = guestId;
  const res = await api.delete('/v1/matchmaking/leave', { headers });
  return unwrapApiResponse<{ left: boolean; crownsReturned: number }>(
    res,
    'Failed to leave matchmaking'
  );
};

export const getMatchmakingStatus = async (): Promise<{ status: string; gameId?: string }> => {
  const res = await api.get('/v1/matchmaking/status');
  return unwrapApiResponse<{ status: string; gameId?: string }>(
    res,
    'Failed to fetch matchmaking status'
  );
};
