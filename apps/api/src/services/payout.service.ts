import { db } from '../config/firebase.config';
import { eloService } from './elo.service';
import { parseIntegerBalance } from './wallet.service';
import { getIO } from '../socket';
import { AppError } from '../utils/errors';
import { logger } from '../utils/logger';

type TimeControlCategory = 'blitz' | 'rapid' | 'bullet' | 'classic';

function assertNonNegativeIntegerStake(stake: number): void {
  if (!Number.isInteger(stake) || stake < 0) {
    throw new AppError('Invalid match stake amount', 400);
  }
}

/**
 * Atomically settles a 1v1 win:
 * - Guards against duplicate settlement via games/{gameId}.payoutStatus + payout_{gameId} doc ID
 * - Decrements stakedBalance for BOTH winner and loser (exact conservation of Crowns)
 * - Credits 100% of pot (2 * stake, 0% rake) to winner's availableBalance
 * - Marks game completed in the same transaction; only then updates ELO and emits Socket.IO event
 */
export const processWin = async (params: {
  gameId: string;
  winnerUid: string;
  loserUid: string;
  timeControl: TimeControlCategory;
  stakeAmountCrowns: number;
  resultReason?: string;
}) => {
  const { gameId, winnerUid, loserUid, timeControl, stakeAmountCrowns, resultReason } = params;
  if (winnerUid === loserUid) {
    throw new AppError('Winner and loser cannot be the same user', 400);
  }
  assertNonNegativeIntegerStake(stakeAmountCrowns);

  const winnerPayout = stakeAmountCrowns * 2;
  const gameRef = db.collection('games').doc(gameId);
  const payoutTxRef = db.collection('transactions').doc(`payout_${gameId}`);
  const winnerRef = db.collection('users').doc(winnerUid);
  const loserRef = db.collection('users').doc(loserUid);
  const nowIso = new Date().toISOString();

  const settledNow = await db.runTransaction(async (tx) => {
    const [gameSnap, payoutTxSnap, winnerSnap, loserSnap] = await Promise.all([
      tx.get(gameRef),
      tx.get(payoutTxRef),
      tx.get(winnerRef),
      tx.get(loserRef),
    ]);

    if (gameSnap.exists) {
      const gameData = gameSnap.data()!;
      if (gameData.payoutStatus === 'completed') {
        return false;
      }
      const players = [gameData.whiteUid, gameData.blackUid];
      if (
        typeof gameData.whiteUid === 'string' &&
        typeof gameData.blackUid === 'string' &&
        (!players.includes(winnerUid) || !players.includes(loserUid))
      ) {
        throw new AppError('Settlement players do not match game record', 409);
      }
      if (
        typeof gameData.stakeAmountCrowns === 'number' &&
        gameData.stakeAmountCrowns !== stakeAmountCrowns
      ) {
        throw new AppError('Settlement stake does not match game record', 409);
      }
    }
    if (payoutTxSnap.exists) {
      return false;
    }

    if (winnerPayout > 0) {
      if (!winnerSnap.exists || !loserSnap.exists) {
        throw new AppError('Player account not found during match settlement', 404);
      }

      const winnerAvail = parseIntegerBalance(winnerSnap.data()?.wallet?.availableBalance);
      const winnerStaked = parseIntegerBalance(winnerSnap.data()?.wallet?.stakedBalance);
      const loserStaked = parseIntegerBalance(loserSnap.data()?.wallet?.stakedBalance);

      if (winnerStaked < stakeAmountCrowns || loserStaked < stakeAmountCrowns) {
        throw new AppError('Insufficient staked escrow balance during match settlement', 409);
      }

      tx.update(winnerRef, {
        'wallet.availableBalance': winnerAvail + winnerPayout,
        'wallet.stakedBalance': winnerStaked - stakeAmountCrowns,
      });
      tx.update(loserRef, {
        'wallet.stakedBalance': loserStaked - stakeAmountCrowns,
      });
      tx.set(payoutTxRef, {
        uid: winnerUid,
        type: 'game_payout',
        crownsAmount: winnerPayout,
        usdAmount: winnerPayout,
        status: 'complete',
        provider: 'internal',
        providerRef: gameId,
        description: `Won game ${gameId} (0% match rake)`,
        createdAt: nowIso,
        completedAt: nowIso,
      });
    }

    tx.set(
      gameRef,
      {
        status: 'completed',
        result: 'win',
        resultReason: resultReason ?? 'checkmate',
        winnerUid,
        payoutStatus: 'completed',
        completedAt: nowIso,
      },
      { merge: true }
    );

    return true;
  });

  if (!settledNow) {
    logger.warn('Duplicate processWin call ignored', { gameId, winnerUid });
    return;
  }

  const eloChanges = await eloService.updateAfterGame({
    winnerUid,
    loserUid,
    timeControl,
    isDraw: false,
  });

  try {
    const io = getIO();
    io.to(`game_${gameId}`).emit('game_over', {
      winner: winnerUid,
      payout: winnerPayout,
      eloChanges: {
        winner: eloChanges.winner,
        loser: eloChanges.loser,
      },
    });
  } catch (err: unknown) {
    logger.warn('Socket.io not initialized, skipping game_over emit', {
      gameId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};

/**
 * Atomically settles a 1v1 draw:
 * - Guards against duplicate settlement inside one transaction
 * - Returns both players' escrowed stakes atomically (zero partial refunds)
 * - Only updates ELO and emits Socket.IO event once
 */
export const processDraw = async (params: {
  gameId: string;
  whiteUid: string;
  blackUid: string;
  timeControl: TimeControlCategory;
  stakeAmountCrowns: number;
  resultReason?: string;
}) => {
  const { gameId, whiteUid, blackUid, timeControl, stakeAmountCrowns, resultReason } = params;
  if (whiteUid === blackUid) {
    throw new AppError('White and black players cannot be the same user', 400);
  }
  assertNonNegativeIntegerStake(stakeAmountCrowns);

  const gameRef = db.collection('games').doc(gameId);
  const whiteRefundRef = db.collection('transactions').doc(`draw_refund_${gameId}_w`);
  const blackRefundRef = db.collection('transactions').doc(`draw_refund_${gameId}_b`);
  const whiteRef = db.collection('users').doc(whiteUid);
  const blackRef = db.collection('users').doc(blackUid);
  const nowIso = new Date().toISOString();

  const settledNow = await db.runTransaction(async (tx) => {
    const [gameSnap, whiteRefundSnap, blackRefundSnap, whiteSnap, blackSnap] = await Promise.all([
      tx.get(gameRef),
      tx.get(whiteRefundRef),
      tx.get(blackRefundRef),
      tx.get(whiteRef),
      tx.get(blackRef),
    ]);

    if (gameSnap.exists) {
      const gameData = gameSnap.data()!;
      if (gameData.payoutStatus === 'completed') {
        return false;
      }
      const players = [gameData.whiteUid, gameData.blackUid];
      if (
        typeof gameData.whiteUid === 'string' &&
        typeof gameData.blackUid === 'string' &&
        (!players.includes(whiteUid) || !players.includes(blackUid))
      ) {
        throw new AppError('Draw settlement players do not match game record', 409);
      }
      if (
        typeof gameData.stakeAmountCrowns === 'number' &&
        gameData.stakeAmountCrowns !== stakeAmountCrowns
      ) {
        throw new AppError('Draw settlement stake does not match game record', 409);
      }
    }

    if (stakeAmountCrowns > 0 && (!whiteRefundSnap.exists || !blackRefundSnap.exists)) {
      if (!whiteSnap.exists || !blackSnap.exists) {
        throw new AppError('Player account not found during draw settlement', 404);
      }

      if (!whiteRefundSnap.exists) {
        const wAvail = parseIntegerBalance(whiteSnap.data()?.wallet?.availableBalance);
        const wStaked = parseIntegerBalance(whiteSnap.data()?.wallet?.stakedBalance);
        if (wStaked < stakeAmountCrowns) {
          throw new AppError('Insufficient white staked balance for draw refund', 409);
        }
        tx.update(whiteRef, {
          'wallet.availableBalance': wAvail + stakeAmountCrowns,
          'wallet.stakedBalance': wStaked - stakeAmountCrowns,
        });
        tx.set(whiteRefundRef, {
          uid: whiteUid,
          type: 'escrow_release',
          crownsAmount: stakeAmountCrowns,
          usdAmount: 0,
          status: 'complete',
          provider: 'internal',
          providerRef: gameId,
          description: `Draw escrow refund for game ${gameId}`,
          createdAt: nowIso,
          completedAt: nowIso,
        });
      }

      if (!blackRefundSnap.exists) {
        const bAvail = parseIntegerBalance(blackSnap.data()?.wallet?.availableBalance);
        const bStaked = parseIntegerBalance(blackSnap.data()?.wallet?.stakedBalance);
        if (bStaked < stakeAmountCrowns) {
          throw new AppError('Insufficient black staked balance for draw refund', 409);
        }
        tx.update(blackRef, {
          'wallet.availableBalance': bAvail + stakeAmountCrowns,
          'wallet.stakedBalance': bStaked - stakeAmountCrowns,
        });
        tx.set(blackRefundRef, {
          uid: blackUid,
          type: 'escrow_release',
          crownsAmount: stakeAmountCrowns,
          usdAmount: 0,
          status: 'complete',
          provider: 'internal',
          providerRef: gameId,
          description: `Draw escrow refund for game ${gameId}`,
          createdAt: nowIso,
          completedAt: nowIso,
        });
      }
    }

    tx.set(
      gameRef,
      {
        status: 'completed',
        result: 'draw',
        resultReason: resultReason ?? 'agreed',
        payoutStatus: 'completed',
        completedAt: nowIso,
      },
      { merge: true }
    );

    return true;
  });

  if (!settledNow) {
    logger.warn('Duplicate processDraw call ignored', { gameId });
    return;
  }

  const eloChanges = await eloService.updateAfterGame({
    winnerUid: whiteUid,
    loserUid: blackUid,
    timeControl,
    isDraw: true,
  });

  try {
    const io = getIO();
    io.to(`game_${gameId}`).emit('game_over', {
      result: 'draw',
      payout: 0,
      eloChanges: {
        white: eloChanges.winner,
        black: eloChanges.loser,
      },
    });
  } catch (err: unknown) {
    logger.warn('Socket.io not initialized, skipping draw game_over emit', {
      gameId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};

export const payoutService = {
  processWin,
  processDraw,
};
