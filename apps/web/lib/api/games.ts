import { apiClient as api, unwrapApiResponse } from './client';

export interface GameInfo {
  id: string;
  whiteUid: string;
  blackUid: string;
  mode: string;
  timeControl: string;
  status: string;
  result: string | null;
  createdAt: { _seconds: number; _nanoseconds: number };
}

export interface GameHistoryResponse {
  games: GameInfo[];
  total: number;
  page: number;
}

export const createBotGame = async (
  difficulty: string,
  timeControlId: string,
  playerColor: string = 'random'
): Promise<{ gameId: string }> => {
  const res = await api.post('/v1/games/bot', {
    difficulty,
    timeControlId,
    playerColor,
  });
  return unwrapApiResponse<{ gameId: string }>(res, 'Failed to create bot game');
};

export const createPlayOnlineGame = async (
  timeControlId: string,
  guestId?: string
): Promise<{ queued: boolean }> => {
  const headers: Record<string, string> = {};
  if (guestId) {
    headers['X-Guest-Id'] = guestId;
  }
  const res = await api.post('/v1/games/online', { timeControlId }, { headers });
  return unwrapApiResponse<{ queued: boolean }>(res, 'Failed to queue online game');
};

export const getGame = async (
  gameId: string,
  guestId?: string
): Promise<GameInfo & Record<string, unknown>> => {
  const headers: Record<string, string> = {};
  if (guestId) {
    headers['X-Guest-Id'] = guestId;
  }
  const res = await api.get(`/v1/games/${encodeURIComponent(gameId)}`, { headers });
  return unwrapApiResponse<{ game: GameInfo & Record<string, unknown> }>(res, 'Game not found').game;
};

export const getGameHistory = async (
  page: number = 1,
  limit: number = 20
): Promise<GameHistoryResponse> => {
  const res = await api.get('/v1/games/history', { params: { page, limit } });
  return unwrapApiResponse<GameHistoryResponse>(res, 'Failed to load game history');
};
