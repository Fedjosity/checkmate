import { Request, Response } from 'express';
import { db } from '../config/firebase.config';
import { matchmakingService } from '../services/matchmaking.service';
import { escrowCrowns, releaseEscrow } from '../services/wallet.service';
import { rpToRank, resolveTimeControl, Rank } from '@checkmate/shared-types';
import { AppError } from '../utils/errors';
import { logger } from '../utils/logger';

export const joinLobby = async (req: Request, res: Response) => {
  try {
    const { mode, timeControlId, stakeAmountCrowns } = req.body as {
      mode: 'friendly' | 'competitive' | 'paid' | 'play_online' | 'online_pro';
      timeControlId: string;
      stakeAmountCrowns: number;
    };
    const isGuest = Boolean(req.isGuest);

    let uid: string;
    let elo = 1200;
    let rank: Rank = rpToRank(0, false);
    let escrowTxRef: string | undefined;

    if (isGuest) {
      if (mode === 'paid' || mode === 'competitive' || mode === 'online_pro') {
        res.status(403).json({ success: false, error: 'Guests can only play casual Play Online' });
        return;
      }
      const guest = req.guestUser;
      if (!guest) {
        res.status(401).json({ success: false, error: 'Guest session required' });
        return;
      }
      uid = guest.guestId;
      elo = guest.elo || 1200;
    } else {
      if (!req.user?.uid) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }
      uid = req.user.uid;
    }

    if (!matchmakingService.markJoining(uid)) {
      res.status(409).json({ success: false, error: 'You are already in a matchmaking queue' });
      return;
    }

    let escrowed = false;
    try {
      if (!isGuest) {
        const userDoc = await db.collection('users').doc(uid).get();
        const userData = userDoc.data();
        if (userData) {
          const tc = resolveTimeControl(timeControlId);
          const cat = tc ? tc.category : 'blitz';
          elo = userData.elo?.[cat] ?? 1200;
          const rp = userData.elo?.[`${cat}RP`] ?? 0;
          rank = rpToRank(rp, userData.elo?.isTop500);
        }

        if (mode === 'paid') {
          escrowTxRef = `escrow_${uid}_${Date.now()}`;
          await escrowCrowns(uid, stakeAmountCrowns, escrowTxRef);
          escrowed = true;
        }
      }

      matchmakingService.addToQueue({
        uid,
        socketId: '',
        mode,
        timeControlId,
        stakeAmountCrowns: mode === 'paid' ? stakeAmountCrowns : 0,
        escrowTxRef,
        elo,
        rank,
        joinedAt: new Date(),
        status: 'waiting',
      });
    } catch (joinErr: unknown) {
      if (escrowed && escrowTxRef && stakeAmountCrowns > 0) {
        await releaseEscrow(uid, stakeAmountCrowns, `release_${escrowTxRef}`).catch((relErr: unknown) =>
          logger.error('Failed to release escrow after joinLobby error', {
            uid,
            escrowTxRef,
            error: relErr instanceof Error ? relErr.message : String(relErr),
          })
        );
      }
      throw joinErr;
    } finally {
      matchmakingService.clearJoining(uid);
    }

    res.json({
      success: true,
      data: { queued: true, queuePosition: matchmakingService.getAllEntries().length },
    });
  } catch (error: unknown) {
    if (error instanceof AppError) {
      res.status(error.statusCode).json({ success: false, error: error.message });
      return;
    }
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to join lobby',
    });
  }
};

export const leaveLobby = async (req: Request, res: Response) => {
  try {
    const isGuest = Boolean(req.isGuest);
    const uid = isGuest ? req.guestUser?.guestId : req.user?.uid;
    if (!uid) {
      res.status(401).json({ success: false, error: 'Authentication required' });
      return;
    }

    const entry = matchmakingService.removeFromQueue(uid);

    if (entry && entry.status === 'waiting' && entry.stakeAmountCrowns > 0 && !isGuest) {
      const releaseRef = `release_${entry.escrowTxRef ?? `${uid}_${entry.joinedAt.getTime()}`}`;
      await releaseEscrow(uid, entry.stakeAmountCrowns, releaseRef);
    }

    res.json({ success: true, data: { left: true, crownsReturned: entry?.stakeAmountCrowns ?? 0 } });
  } catch (error: unknown) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to leave lobby',
    });
  }
};

export const getQueueDepths = async (_req: Request, res: Response) => {
  try {
    const entries = matchmakingService.getAllEntries();
    const depthsMap = new Map<
      string,
      { mode: string; timeControlId: string; stakeAmountCrowns: number; depth: number }
    >();

    for (const entry of entries) {
      if (entry.status === 'waiting') {
        const key = `${entry.mode}|${entry.timeControlId}|${entry.stakeAmountCrowns}`;
        const existing = depthsMap.get(key);
        if (existing) {
          existing.depth += 1;
        } else {
          depthsMap.set(key, {
            mode: entry.mode,
            timeControlId: entry.timeControlId,
            stakeAmountCrowns: entry.stakeAmountCrowns,
            depth: 1,
          });
        }
      }
    }

    res.json({ success: true, data: { depths: Array.from(depthsMap.values()) } });
  } catch (error: unknown) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch queue depths',
    });
  }
};

export const getStatus = async (req: Request, res: Response) => {
  try {
    const isGuest = Boolean(req.isGuest);
    const uid = isGuest ? req.guestUser?.guestId : req.user?.uid;
    if (!uid) {
      res.status(401).json({ success: false, error: 'Authentication required' });
      return;
    }

    const entry = matchmakingService.getEntry(uid);
    if (entry) {
      res.json({ success: true, data: { status: entry.status } });
      return;
    }

    // Targeted indexed lookups instead of scanning all active games
    const [whiteSnap, blackSnap] = await Promise.all([
      db.collection('games').where('whiteUid', '==', uid).where('status', '==', 'active').limit(1).get(),
      db.collection('games').where('blackUid', '==', uid).where('status', '==', 'active').limit(1).get(),
    ]);

    const foundGameId = whiteSnap.docs[0]?.id ?? blackSnap.docs[0]?.id ?? null;

    if (foundGameId) {
      res.json({ success: true, data: { status: 'matched', gameId: foundGameId } });
      return;
    }

    res.json({ success: true, data: { status: 'not_in_queue' } });
  } catch (error: unknown) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch matchmaking status',
    });
  }
};
