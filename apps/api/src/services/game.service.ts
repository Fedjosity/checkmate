import crypto from 'crypto';
import { db } from '../config/firebase.config';
import * as admin from 'firebase-admin';
import { QueueEntry } from './matchmaking.service';
import { stockfishService } from './stockfish.service';
import { redisService, LiveGameState } from './redis.service';
import { resolveTimeControl } from '@checkmate/shared-types';

const MAX_HISTORY_LIMIT = 50;

export const createGame = async (playerA: QueueEntry, playerB: QueueEntry): Promise<string> => {
  const isAWhite = crypto.randomInt(2) === 0;
  const whiteUid = isAWhite ? playerA.uid : playerB.uid;
  const blackUid = isAWhite ? playerB.uid : playerA.uid;

  const tc = resolveTimeControl(playerA.timeControlId);
  if (!tc) throw new Error('PvP games require a timed time control');

  const gameDocRef = db.collection('games').doc();
  const gameId = gameDocRef.id;

  const initialFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  await gameDocRef.set({
    whiteUid,
    blackUid,
    mode: playerA.mode,
    timeControlId: playerA.timeControlId,
    timeControlCategory: tc.category,
    baseTimeMs: tc.baseTimeMs,
    incrementMs: tc.incrementMs,
    stakeAmountCrowns: playerA.stakeAmountCrowns,
    status: 'waiting',
    result: null,
    resultReason: null,
    fen: initialFen,
    pgn: '',
    moves: [],
    whiteTimeRemainingMs: tc.baseTimeMs,
    blackTimeRemainingMs: tc.baseTimeMs,
    anticheat: {
      status: 'pending',
      engineCorrelation: null,
      flagged: false,
    },
    payoutStatus: 'pending',
    createdAt: admin.firestore.Timestamp.now(),
    completedAt: null,
  });

  // Seed live state in Redis
  const liveState: LiveGameState = {
    id: gameId,
    whiteUid,
    blackUid,
    fen: initialFen,
    pgn: '',
    moves: [],
    mode: playerA.mode,
    isBot: false,
    timeControlId: playerA.timeControlId,
    timeControlCategory: tc.category,
    baseTimeMs: tc.baseTimeMs,
    incrementMs: tc.incrementMs,
    isUnlimited: false,
    stakeAmountCrowns: playerA.stakeAmountCrowns,
    whiteTimeRemainingMs: tc.baseTimeMs,
    blackTimeRemainingMs: tc.baseTimeMs,
    lastMoveTimestamp: Date.now(),
    status: 'waiting',
    whiteConnected: false,
    blackConnected: false,
    drawOfferBy: null,
    createdAt: Date.now(),
  };
  await redisService.saveGameState(gameId, liveState);

  return gameId;
};

export const createBotGame = async (params: {
  uid: string;
  timeControlId: string;
  difficulty: string;
  playerColor?: 'white' | 'black' | 'random';
}): Promise<string> => {
  const { uid, timeControlId, difficulty } = params;

  const tc = resolveTimeControl(timeControlId); // null for "unlimited"
  const isUnlimited = tc === null;

  // Determine player color
  let playerIsWhite: boolean;
  if (params.playerColor === 'white') {
    playerIsWhite = true;
  } else if (params.playerColor === 'black') {
    playerIsWhite = false;
  } else {
    playerIsWhite = crypto.randomInt(2) === 0;
  }

  const gameDocRef = db.collection('games').doc();

  const initialFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const gameId = gameDocRef.id;

  await gameDocRef.set({
    whiteUid: playerIsWhite ? uid : 'bot',
    blackUid: playerIsWhite ? 'bot' : uid,
    mode: 'bot',
    difficulty,
    timeControlId,
    timeControlCategory: tc?.category ?? 'unlimited',
    baseTimeMs: tc?.baseTimeMs ?? 0,
    incrementMs: tc?.incrementMs ?? 0,
    isUnlimited,
    stakeAmountCrowns: 0,
    status: 'active', // Bot games start immediately
    result: null,
    resultReason: null,
    fen: initialFen,
    pgn: '',
    moves: [],
    whiteTimeRemainingMs: tc?.baseTimeMs ?? 0,
    blackTimeRemainingMs: tc?.baseTimeMs ?? 0,
    anticheat: { status: 'exempt', flagged: false },
    payoutStatus: 'exempt',
    isBot: true,
    botDifficulty: difficulty,
    createdAt: admin.firestore.Timestamp.now(),
    completedAt: null,
  });

  // Seed live state in Redis
  const liveState: LiveGameState = {
    id: gameId,
    whiteUid: playerIsWhite ? uid : 'bot',
    blackUid: playerIsWhite ? 'bot' : uid,
    fen: initialFen,
    pgn: '',
    moves: [],
    mode: 'bot',
    isBot: true,
    botDifficulty: difficulty,
    timeControlId,
    timeControlCategory: tc?.category ?? 'unlimited',
    baseTimeMs: tc?.baseTimeMs ?? 0,
    incrementMs: tc?.incrementMs ?? 0,
    isUnlimited,
    stakeAmountCrowns: 0,
    whiteTimeRemainingMs: tc?.baseTimeMs ?? 0,
    blackTimeRemainingMs: tc?.baseTimeMs ?? 0,
    lastMoveTimestamp: Date.now(),
    status: 'active',
    whiteConnected: playerIsWhite,
    blackConnected: !playerIsWhite,
    drawOfferBy: null,
    createdAt: Date.now(),
  };
  await redisService.saveGameState(gameId, liveState);

  // Create Stockfish instance for this game
  await stockfishService.createInstance(gameId, difficulty);

  return gameId;
};

export const getGame = async (gameId: string) => {
  const doc = await db.collection('games').doc(gameId).get();
  if (!doc.exists) return null;
  return { id: doc.id, ...doc.data() };
};

export const getGameHistory = async (uid: string, page: number = 1, limit: number = 20) => {
  const safePage = Math.max(1, Math.floor(page));
  const safeLimit = Math.min(MAX_HISTORY_LIMIT, Math.max(1, Math.floor(limit)));
  const gamesRef = db.collection('games');

  // Query games where user is white or black and game is completed
  // Firestore limitation: can't OR query, so we do two queries
  const [whiteSnap, blackSnap] = await Promise.all([
    gamesRef
      .where('whiteUid', '==', uid)
      .where('status', '==', 'completed')
      .orderBy('createdAt', 'desc')
      .limit(safeLimit * 2) // fetch extra to merge
      .get(),
    gamesRef
      .where('blackUid', '==', uid)
      .where('status', '==', 'completed')
      .orderBy('createdAt', 'desc')
      .limit(safeLimit * 2)
      .get(),
  ]);

  interface StoredGameRecord {
    id: string;
    createdAt?: { toMillis?: () => number };
    [key: string]: unknown;
  }

  // Merge and sort
  const allGames: StoredGameRecord[] = [
    ...whiteSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })),
    ...blackSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })),
  ];

  // Deduplicate
  const seen = new Set<string>();
  const unique = allGames.filter((g) => {
    if (seen.has(g.id)) return false;
    seen.add(g.id);
    return true;
  });

  // Sort by createdAt desc
  unique.sort((a, b) => {
    const aTime = a.createdAt?.toMillis?.() ?? 0;
    const bTime = b.createdAt?.toMillis?.() ?? 0;
    return bTime - aTime;
  });

  // Paginate
  const offset = (safePage - 1) * safeLimit;
  const paginated = unique.slice(offset, offset + safeLimit);

  return { games: paginated, total: unique.length, page: safePage };
};

export const gameService = {
  createGame,
  createBotGame,
  getGame,
  getGameHistory,
};
