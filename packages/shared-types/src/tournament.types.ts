export type TournamentFormat = 'single_elimination';

export type TournamentFundingMode =
  | 'player_funded'
  | 'organizer_funded'
  | 'official';

export type TournamentStatus =
  | 'DRAFT'
  | 'REGISTRATION_OPEN'
  | 'LOCKED'
  | 'IN_PROGRESS'
  | 'SETTLING'
  | 'COMPLETED'
  | 'CANCELLING'
  | 'CANCELLED';

export type BracketSize = 8 | 16 | 32 | 64;

export type TournamentTimeControl = 'bullet' | 'blitz' | 'rapid' | 'classic';

export interface TournamentPrizeSplit {
  firstPercent: number;
  secondPercent: number;
  thirdPercent: number;
}

export interface TournamentPlayerSlot {
  uid: string;
  displayName: string;
  avatarUrl: string | null;
  elo: number;
  seed: number;
  joinedAt: string;
}

export interface TournamentMatch {
  id: string;
  round: number; // 1 = opening round, grows toward final
  matchIndex: number; // 0-based index within the round
  whiteUid: string | null;
  blackUid: string | null;
  winnerUid: string | null;
  loserUid: string | null;
  gameId: string | null;
  isBye: boolean;
  status: 'PENDING' | 'READY' | 'IN_PROGRESS' | 'COMPLETED';
  nextMatchId: string | null;
  nextSlot: 'white' | 'black' | null;
}

export interface TournamentPayoutBreakdown {
  totalEscrowPot: number;
  platformFeeCrowns: number;
  organizerCutCrowns: number;
  prizePoolCrowns: number;
  firstPrizeCrowns: number;
  secondPrizeCrowns: number;
  thirdPrizeCrowns: number;
}

export interface Tournament {
  id: string;
  title: string;
  description: string;
  format: TournamentFormat;
  fundingMode: TournamentFundingMode;
  isOfficial: boolean;
  organizerUid: string;
  organizerName: string;
  timeControlCategory: TournamentTimeControl;
  timeControlId: string;
  bracketSize: BracketSize;
  minPlayers: number;
  entryFeeCrowns: number;
  sponsoredPoolCrowns: number;
  totalEscrowPotCrowns: number;
  platformFeePercent: number;
  organizerCutPercent: number;
  prizeSplit: TournamentPrizeSplit;
  status: TournamentStatus;
  playerCount: number;
  playerUids: string[];
  players: TournamentPlayerSlot[];
  matches: TournamentMatch[];
  championUid: string | null;
  runnerUpUid: string | null;
  thirdPlaceUid: string | null;
  startsAt: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface CreateTournamentPayload {
  title: string;
  description?: string;
  fundingMode: TournamentFundingMode;
  timeControlCategory: TournamentTimeControl;
  timeControlId: string;
  bracketSize: BracketSize;
  minPlayers?: number;
  entryFeeCrowns: number;
  sponsoredPoolCrowns?: number;
  organizerCutPercent?: number;
  prizeSplit?: TournamentPrizeSplit;
  startsAt: string;
}

export const DEFAULT_TOURNAMENT_PRIZE_SPLIT: TournamentPrizeSplit = {
  firstPercent: 50,
  secondPercent: 30,
  thirdPercent: 20,
};

/**
 * Pure integer-safe payout calculator (single source of truth for API escrow & UI previews).
 * Guarantees: first + second + third + organizerCut + platformFee === totalEscrowPot.
 */
export function calculateTournamentPayouts(params: {
  totalEscrowPotCrowns: number;
  entryPoolCrowns: number;
  platformFeePercent: number;
  organizerCutPercent: number;
  prizeSplit?: TournamentPrizeSplit;
  hasThirdPlace: boolean;
}): TournamentPayoutBreakdown {
  const totalEscrowPot = Math.max(0, Math.floor(params.totalEscrowPotCrowns));
  const entryPool = Math.max(0, Math.min(totalEscrowPot, Math.floor(params.entryPoolCrowns)));

  // Platform fee & organizer cut apply strictly to player-funded entry pool
  const platformFeeCrowns =
    entryPool > 0 && params.platformFeePercent > 0
      ? Math.floor((entryPool * params.platformFeePercent) / 100)
      : 0;

  const organizerCutCrowns =
    entryPool > 0 && params.organizerCutPercent > 0
      ? Math.floor((entryPool * params.organizerCutPercent) / 100)
      : 0;

  const prizePoolCrowns = Math.max(0, totalEscrowPot - platformFeeCrowns - organizerCutCrowns);
  const split = params.prizeSplit ?? DEFAULT_TOURNAMENT_PRIZE_SPLIT;

  const thirdPrizeCrowns = params.hasThirdPlace
    ? Math.floor((prizePoolCrowns * split.thirdPercent) / 100)
    : 0;
  const secondPrizeCrowns = Math.floor((prizePoolCrowns * split.secondPercent) / 100);
  // First place absorbs any integer rounding remainder so zero Crowns are created or lost
  const firstPrizeCrowns = Math.max(0, prizePoolCrowns - secondPrizeCrowns - thirdPrizeCrowns);

  return {
    totalEscrowPot,
    platformFeeCrowns,
    organizerCutCrowns,
    prizePoolCrowns,
    firstPrizeCrowns,
    secondPrizeCrowns,
    thirdPrizeCrowns,
  };
}
