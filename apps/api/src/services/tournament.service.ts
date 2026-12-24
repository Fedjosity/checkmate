import { FieldValue } from 'firebase-admin/firestore';
import {
  Tournament,
  TournamentMatch,
  TournamentPlayerSlot,
  TournamentStatus,
  CreateTournamentPayload,
  DEFAULT_TOURNAMENT_PRIZE_SPLIT,
  calculateTournamentPayouts,
} from '@checkmate/shared-types';
import { db } from '../config/firebase.config';
import { env } from '../config/env.config';
import { AppError } from '../utils/errors';
import { logger } from '../utils/logger';
import { redisService } from './redis.service';

const TOURNAMENTS_COLLECTION = 'tournaments';
const USERS_COLLECTION = 'users';
const TRANSACTIONS_COLLECTION = 'transactions';
const DEFAULT_MIN_PLAYERS = 4;
const TOURNAMENT_LIST_CACHE_BASE_TTL_SECONDS = 30;
const TOURNAMENT_LIST_CACHE_JITTER_SECONDS = 15;
const TOURNAMENT_LIST_VERSION_KEY = 'tournaments:list:ver';

async function getTournamentListCacheVersion(): Promise<string> {
  try {
    return (await redisService.get(TOURNAMENT_LIST_VERSION_KEY)) || '0';
  } catch {
    return '0';
  }
}

async function bumpTournamentListCacheVersion(): Promise<void> {
  try {
    await redisService.incrWithExpire(TOURNAMENT_LIST_VERSION_KEY, 0);
  } catch {
    // Non-fatal: cache naturally expires after TOURNAMENT_LIST_CACHE_TTL_SECONDS
  }
}

interface UserDocShape {
  displayName?: string;
  avatarUrl?: string | null;
  kycStatus?: string;
  role?: string;
  elo?: Record<string, number | undefined>;
  wallet?: {
    availableBalance?: number;
    pendingBalance?: number;
  };
}

function getPlayerElo(userData: UserDocShape, category: string): number {
  const val = userData.elo?.[category];
  return typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : 1200;
}

/**
 * Smallest power of 2 >= playerCount (minimum 2). Prevents empty null-vs-null Round 1 deadlocks.
 */
function resolveEffectiveBracketSize(playerCount: number, maxBracketSize: number): number {
  let size = 2;
  while (size < playerCount && size < maxBracketSize) {
    size *= 2;
  }
  return size;
}

/**
 * Generates a power-of-2 Single-Elimination Knockout bracket with seeded Round 1 matchups
 * and automatic byes when fewer than effectiveBracketSize players joined.
 */
function buildSingleEliminationBracket(
  tournamentId: string,
  players: TournamentPlayerSlot[],
  maxBracketSize: number
): TournamentMatch[] {
  const bracketSize = resolveEffectiveBracketSize(players.length, maxBracketSize);
  const sorted = [...players].sort((a, b) => b.elo - a.elo);
  const seeded: (TournamentPlayerSlot | null)[] = Array.from({ length: bracketSize }, (_, idx) => {
    const p = sorted[idx] ?? null;
    return p ? { ...p, seed: idx + 1 } : null;
  });

  const totalRounds = Math.log2(bracketSize);
  const allMatches: TournamentMatch[] = [];

  for (let round = 1; round <= totalRounds; round++) {
    const matchesInRound = bracketSize / Math.pow(2, round);
    for (let i = 0; i < matchesInRound; i++) {
      const id = `${tournamentId}_r${round}_m${i}`;
      const nextMatchId =
        round < totalRounds ? `${tournamentId}_r${round + 1}_m${Math.floor(i / 2)}` : null;
      const nextSlot: 'white' | 'black' | null =
        round < totalRounds ? (i % 2 === 0 ? 'white' : 'black') : null;

      allMatches.push({
        id,
        round,
        matchIndex: i,
        whiteUid: null,
        blackUid: null,
        winnerUid: null,
        loserUid: null,
        gameId: null,
        isBye: false,
        status: 'PENDING',
        nextMatchId,
        nextSlot,
      });
    }
  }

  // Pair highest seed vs lowest seed in Round 1
  const round1 = allMatches.filter((m) => m.round === 1);
  for (let i = 0; i < round1.length; i++) {
    const top = seeded[i];
    const bottom = seeded[bracketSize - 1 - i];
    round1[i].whiteUid = top?.uid ?? null;
    round1[i].blackUid = bottom?.uid ?? null;

    if (top && bottom) {
      round1[i].status = 'READY';
    } else if (top && !bottom) {
      round1[i].isBye = true;
      round1[i].winnerUid = top.uid;
      round1[i].status = 'COMPLETED';
      advanceWinnerInMemory(allMatches, round1[i], top.uid);
    } else if (!top && bottom) {
      round1[i].isBye = true;
      round1[i].winnerUid = bottom.uid;
      round1[i].status = 'COMPLETED';
      advanceWinnerInMemory(allMatches, round1[i], bottom.uid);
    }
  }

  return allMatches;
}

function advanceWinnerInMemory(
  matches: TournamentMatch[],
  completedMatch: TournamentMatch,
  winnerUid: string
): void {
  if (!completedMatch.nextMatchId || !completedMatch.nextSlot) return;
  const next = matches.find((m) => m.id === completedMatch.nextMatchId);
  if (!next) return;

  if (completedMatch.nextSlot === 'white') {
    next.whiteUid = winnerUid;
  } else {
    next.blackUid = winnerUid;
  }

  if (next.whiteUid && next.blackUid && next.status === 'PENDING') {
    next.status = 'READY';
  }
}

export const tournamentService = {
  async createTournament(
    creatorUid: string,
    payload: CreateTournamentPayload
  ): Promise<Tournament> {
    if (payload.organizerCutPercent && payload.organizerCutPercent > env.MAX_ORGANIZER_CUT_PERCENT) {
      throw new AppError(
        `Organizer cut cannot exceed ${env.MAX_ORGANIZER_CUT_PERCENT}%`,
        400
      );
    }

    if (payload.fundingMode === 'player_funded' && payload.entryFeeCrowns <= 0) {
      throw new AppError('Player-funded tournaments require an entry fee greater than 0 Crowns', 400);
    }

    const sponsoredPool = Math.floor(payload.sponsoredPoolCrowns ?? 0);
    if (payload.fundingMode === 'player_funded' && sponsoredPool > 0) {
      throw new AppError(
        'Player-funded tournaments cannot include a sponsored prize pool',
        400
      );
    }
    if (payload.fundingMode === 'organizer_funded' && sponsoredPool <= 0) {
      throw new AppError('Organizer-funded tournaments require a sponsored prize pool', 400);
    }
    const effectiveSponsoredPool = payload.fundingMode === 'player_funded' ? 0 : sponsoredPool;

    const minPlayers = Math.min(
      payload.bracketSize,
      Math.max(2, payload.minPlayers ?? DEFAULT_MIN_PLAYERS)
    );

    const tournamentRef = db.collection(TOURNAMENTS_COLLECTION).doc();
    const nowIso = new Date().toISOString();

    const created = await db.runTransaction(async (tx) => {
      const userRef = db.collection(USERS_COLLECTION).doc(creatorUid);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists) {
        throw new AppError('User account not found', 404);
      }

      const userData = userSnap.data() as UserDocShape;

      // Restrict official tournaments strictly to admin accounts
      if (payload.fundingMode === 'official' && userData.role !== 'admin') {
        throw new AppError('Only CheckMate admins can create official tournaments', 403);
      }

      // High-tier paid or large tournaments require Didit KYC verification
      if (
        payload.fundingMode !== 'official' &&
        (payload.entryFeeCrowns >= 500 || payload.bracketSize > 16 || sponsoredPool >= 5000) &&
        userData.kycStatus !== 'verified'
      ) {
        throw new AppError(
          'Identity verification (KYC) is required to host high-tier tournaments',
          403
        );
      }

      // Atomically lock organizer-sponsored prize pool into tournament escrow
      if (effectiveSponsoredPool > 0 && payload.fundingMode === 'organizer_funded') {
        const available = Math.floor(userData.wallet?.availableBalance ?? 0);
        if (available < effectiveSponsoredPool) {
          throw new AppError('Insufficient Crowns to fund the sponsored prize pool', 400);
        }

        tx.update(userRef, {
          'wallet.availableBalance': available - effectiveSponsoredPool,
        });

        const escrowTxRef = db
          .collection(TRANSACTIONS_COLLECTION)
          .doc(`${tournamentRef.id}_${creatorUid}_sponsor`);

        tx.set(escrowTxRef, {
          uid: creatorUid,
          type: 'tournament_sponsor_lock',
          crownsAmount: -effectiveSponsoredPool,
          status: 'completed',
          referenceId: tournamentRef.id,
          description: `Sponsored escrow lock for tournament "${payload.title}"`,
          createdAt: nowIso,
          completedAt: nowIso,
        });
      }

      // Record explicit platform treasury backing for official sponsored tournaments
      if (effectiveSponsoredPool > 0 && payload.fundingMode === 'official') {
        const treasuryTxRef = db
          .collection(TRANSACTIONS_COLLECTION)
          .doc(`${tournamentRef.id}_official_treasury_lock`);
        tx.set(treasuryTxRef, {
          uid: 'PLATFORM_TREASURY',
          type: 'tournament_official_sponsor_lock',
          crownsAmount: -effectiveSponsoredPool,
          status: 'completed',
          referenceId: tournamentRef.id,
          description: `Official treasury escrow lock for "${payload.title}"`,
          createdAt: nowIso,
          completedAt: nowIso,
        });
      }

      const tournament: Tournament = {
        id: tournamentRef.id,
        title: payload.title,
        description: payload.description ?? '',
        format: 'single_elimination',
        fundingMode: payload.fundingMode,
        isOfficial: payload.fundingMode === 'official',
        organizerUid: creatorUid,
        organizerName: userData.displayName || 'Organizer',
        timeControlCategory: payload.timeControlCategory,
        timeControlId: payload.timeControlId,
        bracketSize: payload.bracketSize,
        minPlayers,
        entryFeeCrowns: Math.floor(payload.entryFeeCrowns),
        sponsoredPoolCrowns: effectiveSponsoredPool,
        totalEscrowPotCrowns: effectiveSponsoredPool,
        platformFeePercent: env.TOURNAMENT_PLATFORM_FEE_PERCENT,
        organizerCutPercent:
          payload.fundingMode === 'player_funded'
            ? Math.min(env.MAX_ORGANIZER_CUT_PERCENT, payload.organizerCutPercent ?? 0)
            : 0,
        prizeSplit: payload.prizeSplit ?? DEFAULT_TOURNAMENT_PRIZE_SPLIT,
        status: 'REGISTRATION_OPEN',
        playerCount: 0,
        playerUids: [],
        players: [],
        matches: [],
        championUid: null,
        runnerUpUid: null,
        thirdPlaceUid: null,
        startsAt: payload.startsAt,
        createdAt: nowIso,
        updatedAt: nowIso,
        completedAt: null,
      };

      tx.set(tournamentRef, tournament);
      return tournament;
    });

    await bumpTournamentListCacheVersion();
    logger.info('Tournament created', { tournamentId: created.id, creatorUid, fundingMode: created.fundingMode });
    return created;
  },

  async listTournaments(options: {
    tab: 'official' | 'community' | 'mine' | 'all';
    status?: TournamentStatus;
    limit: number;
    uid?: string;
  }): Promise<Tournament[]> {
    const isCacheable = options.tab !== 'mine';
    let cacheKey: string | null = null;

    if (isCacheable) {
      const version = await getTournamentListCacheVersion();
      cacheKey = `tournaments:list:v${version}:${options.tab}:${options.status ?? 'any'}:${options.limit}`;
      const cached = await redisService.get(cacheKey);
      if (cached) {
        try {
          return JSON.parse(cached) as Tournament[];
        } catch {
          // Ignore corrupted cache entry and fetch fresh from Firestore
        }
      }
    }

    let query: FirebaseFirestore.Query = db.collection(TOURNAMENTS_COLLECTION);

    if (options.tab === 'official') {
      query = query.where('isOfficial', '==', true);
    } else if (options.tab === 'community') {
      query = query.where('isOfficial', '==', false);
    } else if (options.tab === 'mine') {
      if (!options.uid) {
        throw new AppError('Authentication required to view your brackets', 401);
      }
      query = query.where('playerUids', 'array-contains', options.uid);
    }

    if (options.status) {
      query = query.where('status', '==', options.status);
    }

    let list: Tournament[];
    let usedFallback = false;
    try {
      const snap = await query.orderBy('startsAt', 'asc').limit(options.limit).get();
      list = snap.docs.map((doc) => doc.data() as Tournament);
    } catch (err: unknown) {
      const grpcCode =
        err && typeof err === 'object' && 'code' in err ? (err as { code?: unknown }).code : undefined;
      const msg = err instanceof Error ? err.message : String(err);
      if (grpcCode === 9 || msg.includes('FAILED_PRECONDITION') || msg.includes('requires an index')) {
        usedFallback = true;
        logger.warn('Firestore composite index building/missing for listTournaments; falling back to in-memory sort', {
          tab: options.tab,
          status: options.status,
        });
        const snap = await query.limit(options.limit).get();
        list = snap.docs
          .map((doc) => doc.data() as Tournament)
          .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
      } else {
        throw err;
      }
    }

    if (cacheKey && !usedFallback) {
      const ttlWithJitter =
        TOURNAMENT_LIST_CACHE_BASE_TTL_SECONDS +
        Math.floor(Math.random() * TOURNAMENT_LIST_CACHE_JITTER_SECONDS);
      await redisService.set(cacheKey, JSON.stringify(list), ttlWithJitter);
    }

    return list;
  },

  async getTournamentById(tournamentId: string): Promise<Tournament> {
    const snap = await db.collection(TOURNAMENTS_COLLECTION).doc(tournamentId).get();
    if (!snap.exists) {
      throw new AppError('Tournament not found', 404);
    }
    return snap.data() as Tournament;
  },

  async registerForTournament(tournamentId: string, uid: string): Promise<Tournament> {
    const tournamentRef = db.collection(TOURNAMENTS_COLLECTION).doc(tournamentId);
    const userRef = db.collection(USERS_COLLECTION).doc(uid);
    const entryTxRef = db
      .collection(TRANSACTIONS_COLLECTION)
      .doc(`${tournamentId}_${uid}_entry`);
    const nowIso = new Date().toISOString();

    const registered = await db.runTransaction(async (tx) => {
      const [tourneySnap, userSnap, existingEntrySnap] = await Promise.all([
        tx.get(tournamentRef),
        tx.get(userRef),
        tx.get(entryTxRef),
      ]);

      if (!tourneySnap.exists) {
        throw new AppError('Tournament not found', 404);
      }
      if (!userSnap.exists) {
        throw new AppError('User account not found', 404);
      }

      const tournament = tourneySnap.data() as Tournament;
      const userData = userSnap.data() as UserDocShape;

      // Durable idempotency guard: never double-charge on retries
      if (existingEntrySnap.exists || tournament.playerUids.includes(uid)) {
        return tournament;
      }

      if (tournament.status !== 'REGISTRATION_OPEN') {
        throw new AppError('Tournament registration is closed', 409);
      }

      // Anti-collusion invariant: organizers cannot play in their own paid/prize tournament
      if (
        uid === tournament.organizerUid &&
        (tournament.entryFeeCrowns > 0 || tournament.sponsoredPoolCrowns > 0)
      ) {
        throw new AppError('Organizers cannot register in their own prize tournament', 403);
      }

      if (tournament.playerCount >= tournament.bracketSize) {
        throw new AppError('Tournament bracket is full', 409);
      }

      if (tournament.entryFeeCrowns > 0) {
        const available = Math.floor(userData.wallet?.availableBalance ?? 0);
        if (available < tournament.entryFeeCrowns) {
          throw new AppError('Insufficient Crowns to join this tournament', 400);
        }

        tx.update(userRef, {
          'wallet.availableBalance': available - tournament.entryFeeCrowns,
        });

        tx.set(entryTxRef, {
          uid,
          type: 'tournament_entry_lock',
          crownsAmount: -tournament.entryFeeCrowns,
          status: 'completed',
          referenceId: tournamentId,
          description: `Entry escrow lock for "${tournament.title}"`,
          createdAt: nowIso,
          completedAt: nowIso,
        });
      }

      const newSlot: TournamentPlayerSlot = {
        uid,
        displayName: userData.displayName || 'Player',
        avatarUrl: userData.avatarUrl ?? null,
        elo: getPlayerElo(userData, tournament.timeControlCategory),
        seed: tournament.playerCount + 1,
        joinedAt: nowIso,
      };

      const updatedTournament: Tournament = {
        ...tournament,
        playerCount: tournament.playerCount + 1,
        playerUids: [...tournament.playerUids, uid],
        players: [...tournament.players, newSlot],
        totalEscrowPotCrowns: tournament.totalEscrowPotCrowns + tournament.entryFeeCrowns,
        updatedAt: nowIso,
      };

      tx.update(tournamentRef, {
        playerCount: updatedTournament.playerCount,
        playerUids: updatedTournament.playerUids,
        players: updatedTournament.players,
        totalEscrowPotCrowns: updatedTournament.totalEscrowPotCrowns,
        updatedAt: nowIso,
      });

      return updatedTournament;
    });
    await bumpTournamentListCacheVersion();
    return registered;
  },

  async startOrCancelTournament(tournamentId: string, actorUid: string): Promise<Tournament> {
    const tournamentRef = db.collection(TOURNAMENTS_COLLECTION).doc(tournamentId);
    const nowIso = new Date().toISOString();

    const preCheck = await db.runTransaction(async (tx) => {
      const [tourneySnap, actorSnap] = await Promise.all([
        tx.get(tournamentRef),
        tx.get(db.collection(USERS_COLLECTION).doc(actorUid)),
      ]);
      if (!tourneySnap.exists) {
        throw new AppError('Tournament not found', 404);
      }

      const tournament = tourneySnap.data() as Tournament;
      const actorData = actorSnap.data() as UserDocShape | undefined;
      if (tournament.organizerUid !== actorUid && actorData?.role !== 'admin') {
        throw new AppError('Only the tournament organizer or an admin can start it', 403);
      }

      // Resume incomplete cancellation refunds cleanly (never leave escrow stuck in CANCELLING)
      if (tournament.status === 'CANCELLING') {
        return { action: 'cancel' as const, tournament };
      }

      if (tournament.status !== 'REGISTRATION_OPEN') {
        throw new AppError(`Cannot start tournament in state ${tournament.status}`, 409);
      }

      if (tournament.playerCount < tournament.minPlayers) {
        tx.update(tournamentRef, {
          status: 'CANCELLING',
          updatedAt: nowIso,
        });
        return { action: 'cancel' as const, tournament };
      }

      const matches = buildSingleEliminationBracket(
        tournament.id,
        tournament.players,
        tournament.bracketSize
      );

      tx.update(tournamentRef, {
        status: 'IN_PROGRESS',
        matches,
        updatedAt: nowIso,
      });

      return {
        action: 'started' as const,
        tournament: { ...tournament, status: 'IN_PROGRESS' as const, matches, updatedAt: nowIso },
      };
    });

    if (preCheck.action === 'started') {
      await bumpTournamentListCacheVersion();
      return preCheck.tournament;
    }

    // Low-contention idempotent per-entrant refunds (avoids 64-doc single-transaction contention)
    await this.refundCancelledTournament(preCheck.tournament);
    await bumpTournamentListCacheVersion();
    return this.getTournamentById(tournamentId);
  },

  async refundCancelledTournament(tournament: Tournament): Promise<void> {
    const nowIso = new Date().toISOString();

    if (tournament.entryFeeCrowns > 0) {
      const BATCH_SIZE = 5;
      for (let i = 0; i < tournament.playerUids.length; i += BATCH_SIZE) {
        const batch = tournament.playerUids.slice(i, i + BATCH_SIZE);
        const results = await Promise.allSettled(
          batch.map(async (uid) => {
            const refundRef = db
              .collection(TRANSACTIONS_COLLECTION)
              .doc(`${tournament.id}_${uid}_refund`);
            const userRef = db.collection(USERS_COLLECTION).doc(uid);

            await db.runTransaction(async (tx) => {
              const existingRefund = await tx.get(refundRef);
              if (existingRefund.exists) return;

              tx.update(userRef, {
                'wallet.availableBalance': FieldValue.increment(tournament.entryFeeCrowns),
              });
              tx.set(refundRef, {
                uid,
                type: 'tournament_refund',
                crownsAmount: tournament.entryFeeCrowns,
                status: 'completed',
                referenceId: tournament.id,
                description: `100% refund for cancelled tournament "${tournament.title}"`,
                createdAt: nowIso,
                completedAt: nowIso,
              });
            });
          })
        );
        const rejected = results.find((r) => r.status === 'rejected');
        if (rejected && rejected.status === 'rejected') {
          throw new AppError('Partial refund failure; retry to complete remaining refunds', 500);
        }
      }
    }

    if (tournament.sponsoredPoolCrowns > 0 && tournament.fundingMode === 'organizer_funded') {
      const sponsorRefundRef = db
        .collection(TRANSACTIONS_COLLECTION)
        .doc(`${tournament.id}_${tournament.organizerUid}_sponsor_refund`);
      const organizerRef = db.collection(USERS_COLLECTION).doc(tournament.organizerUid);

      await db.runTransaction(async (tx) => {
        const existing = await tx.get(sponsorRefundRef);
        if (existing.exists) return;

        tx.update(organizerRef, {
          'wallet.availableBalance': FieldValue.increment(tournament.sponsoredPoolCrowns),
        });
        tx.set(sponsorRefundRef, {
          uid: tournament.organizerUid,
          type: 'tournament_sponsor_refund',
          crownsAmount: tournament.sponsoredPoolCrowns,
          status: 'completed',
          referenceId: tournament.id,
          description: `Sponsored escrow refund for cancelled tournament "${tournament.title}"`,
          createdAt: nowIso,
          completedAt: nowIso,
        });
      });
    }

    await db.collection(TOURNAMENTS_COLLECTION).doc(tournament.id).update({
      status: 'CANCELLED',
      updatedAt: nowIso,
      completedAt: nowIso,
    });
  },

  async recordMatchResultAndMaybeSettle(
    tournamentId: string,
    matchId: string,
    winnerUid: string,
    actorUid: string
  ): Promise<Tournament> {
    const tournamentRef = db.collection(TOURNAMENTS_COLLECTION).doc(tournamentId);
    const actorRef = db.collection(USERS_COLLECTION).doc(actorUid);
    const nowIso = new Date().toISOString();

    const updated = await db.runTransaction(async (tx) => {
      const [snap, actorSnap] = await Promise.all([tx.get(tournamentRef), tx.get(actorRef)]);
      if (!snap.exists) {
        throw new AppError('Tournament not found', 404);
      }
      const actorData = actorSnap.data() as UserDocShape | undefined;
      if (actorData?.role !== 'admin') {
        throw new AppError('Admin authorization required to record manual results', 403);
      }

      const tournament = snap.data() as Tournament;
      if (tournament.status === 'COMPLETED') {
        return tournament; // Idempotent retry
      }
      if (tournament.status !== 'IN_PROGRESS') {
        throw new AppError(`Cannot record match result in state ${tournament.status}`, 409);
      }

      const matches = [...tournament.matches];
      const match = matches.find((m) => m.id === matchId);
      if (!match) {
        throw new AppError('Tournament match not found', 404);
      }
      if (match.status === 'COMPLETED') {
        return tournament; // Idempotent retry
      }
      if ((match.status !== 'READY' && match.status !== 'IN_PROGRESS') || !match.whiteUid || !match.blackUid) {
        throw new AppError('Match is not ready for result recording', 409);
      }
      if (winnerUid !== match.whiteUid && winnerUid !== match.blackUid) {
        throw new AppError('Winner must be one of the two match participants', 400);
      }

      const loserUid = winnerUid === match.whiteUid ? match.blackUid : match.whiteUid;
      match.winnerUid = winnerUid;
      match.loserUid = loserUid;
      match.status = 'COMPLETED';

      if (match.nextMatchId) {
        advanceWinnerInMemory(matches, match, winnerUid);
        tx.update(tournamentRef, { matches, updatedAt: nowIso });
        return { ...tournament, matches, updatedAt: nowIso };
      }

      // Final match completed -> settle escrow atomically
      const semiFinalLosers = matches
        .filter((m) => m.round === match.round - 1 && m.loserUid && m.loserUid !== loserUid)
        .map((m) => m.loserUid as string);
      const thirdPlaceUid = semiFinalLosers[0] ?? null;

      const entryPoolCrowns = tournament.playerCount * tournament.entryFeeCrowns;
      const payouts = calculateTournamentPayouts({
        totalEscrowPotCrowns: tournament.totalEscrowPotCrowns,
        entryPoolCrowns,
        platformFeePercent: tournament.platformFeePercent,
        organizerCutPercent: tournament.organizerCutPercent,
        prizeSplit: tournament.prizeSplit,
        hasThirdPlace: semiFinalLosers.length > 0,
      });

      const distribute = (uid: string, amount: number, type: string, label: string) => {
        if (amount <= 0) return;
        const ledgerRef = db
          .collection(TRANSACTIONS_COLLECTION)
          .doc(`${tournament.id}_${uid}_${type}`);
        tx.update(db.collection(USERS_COLLECTION).doc(uid), {
          'wallet.availableBalance': FieldValue.increment(amount),
        });
        tx.set(ledgerRef, {
          uid,
          type,
          crownsAmount: amount,
          status: 'completed',
          referenceId: tournament.id,
          description: `${label} for "${tournament.title}"`,
          createdAt: nowIso,
          completedAt: nowIso,
        });
      };

      distribute(winnerUid, payouts.firstPrizeCrowns, 'tournament_prize_1st', '1st Place Prize');
      if (loserUid) {
        distribute(loserUid, payouts.secondPrizeCrowns, 'tournament_prize_2nd', '2nd Place Prize');
      }
      // Split 3rd place prize evenly across both semifinal losers (remainder goes to first slot for exact conservation)
      if (semiFinalLosers.length > 0 && payouts.thirdPrizeCrowns > 0) {
        const share = Math.floor(payouts.thirdPrizeCrowns / semiFinalLosers.length);
        const remainder = payouts.thirdPrizeCrowns - share * semiFinalLosers.length;
        semiFinalLosers.forEach((sfUid, idx) => {
          distribute(
            sfUid,
            share + (idx === 0 ? remainder : 0),
            'tournament_prize_3rd',
            semiFinalLosers.length > 1 ? 'Tied 3rd Place Prize' : '3rd Place Prize'
          );
        });
      }
      if (payouts.organizerCutCrowns > 0) {
        distribute(
          tournament.organizerUid,
          payouts.organizerCutCrowns,
          'tournament_organizer_cut',
          'Organizer Cut'
        );
      }
      if (payouts.platformFeeCrowns > 0) {
        const feeRef = db
          .collection(TRANSACTIONS_COLLECTION)
          .doc(`${tournament.id}_platform_fee`);
        tx.set(feeRef, {
          uid: 'PLATFORM',
          type: 'tournament_platform_fee',
          crownsAmount: payouts.platformFeeCrowns,
          status: 'completed',
          referenceId: tournament.id,
          description: `Platform fee (${tournament.platformFeePercent}%) for "${tournament.title}"`,
          createdAt: nowIso,
          completedAt: nowIso,
        });
      }

      const settled: Tournament = {
        ...tournament,
        matches,
        status: 'COMPLETED',
        championUid: winnerUid,
        runnerUpUid: loserUid,
        thirdPlaceUid,
        updatedAt: nowIso,
        completedAt: nowIso,
      };

      tx.update(tournamentRef, {
        matches,
        status: 'COMPLETED',
        championUid: winnerUid,
        runnerUpUid: loserUid,
        thirdPlaceUid,
        updatedAt: nowIso,
        completedAt: nowIso,
      });

      return settled;
    });
    await bumpTournamentListCacheVersion();
    return updated;
  },
};
