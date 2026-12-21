import { apiClient } from './client';
import type {
  ApiResponse,
  CreateTournamentPayload,
  Tournament,
  TournamentStatus,
} from '@checkmate/shared-types';

export type TournamentTab = 'official' | 'community' | 'mine' | 'all';

export const listTournaments = (params?: {
  tab?: TournamentTab;
  status?: TournamentStatus;
  limit?: number;
}): Promise<ApiResponse<{ tournaments: Tournament[] }>> =>
  apiClient.get('/v1/tournaments', { params }) as unknown as Promise<
    ApiResponse<{ tournaments: Tournament[] }>
  >;

export const getTournamentById = (
  id: string
): Promise<ApiResponse<{ tournament: Tournament }>> =>
  apiClient.get(`/v1/tournaments/${encodeURIComponent(id)}`) as unknown as Promise<
    ApiResponse<{ tournament: Tournament }>
  >;

export const createTournament = (
  payload: CreateTournamentPayload
): Promise<ApiResponse<{ tournament: Tournament }>> =>
  apiClient.post('/v1/tournaments', payload) as unknown as Promise<
    ApiResponse<{ tournament: Tournament }>
  >;

export const registerForTournament = (
  id: string
): Promise<ApiResponse<{ tournament: Tournament }>> =>
  apiClient.post(`/v1/tournaments/${encodeURIComponent(id)}/register`) as unknown as Promise<
    ApiResponse<{ tournament: Tournament }>
  >;

export const startTournament = (
  id: string
): Promise<ApiResponse<{ tournament: Tournament }>> =>
  apiClient.post(`/v1/tournaments/${encodeURIComponent(id)}/start`) as unknown as Promise<
    ApiResponse<{ tournament: Tournament }>
  >;
