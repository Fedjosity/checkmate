import type { LeaderboardEntry } from './user.types';

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data: T | null;
}

export interface LeaderboardResponse {
  players: LeaderboardEntry[];
  myRank: number | null;
  total: number;
}

export interface PlatformStats {
  gamesPlayed: number;
  totalPaidOutCents: number;
  activePlayers: number;
}
