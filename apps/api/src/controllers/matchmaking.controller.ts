import { Request, Response } from 'express';
import { db } from '../config/firebase.config';
import { matchmakingService } from '../services/matchmaking.service';
import { escrowCrowns, releaseEscrow } from '../services/wallet.service';
import { rpToRank, resolveTimeControl } from '@checkmate/shared-types';

export const joinLobby = async (req: Request, res: Response) => {
  try {
    const { mode, timeControlId, stakeAmountCrowns } = req.body;
    const isGuest = (req as any).isGuest;

    let uid: string;
    let elo: number = 1200;
    let rank: any = rpToRank(0, false);
    let escrowTxRef: string | undefined;

    if (isGuest) {
      if (mode === 'paid' || mode === 'competitive' || mode === 'online_pro') {
        res.status(403).json({ success: false, error: 'Guests can only play casual Play Online' });
        return;
      }
      const guest = (req as any).guestUser;
      uid = guest.guestId;
      elo = guest.elo || 1200;
    } else {
      uid = (req as any).user.uid;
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
    } catch (joinErr) {
      if (escrowed && escrowTxRef && stakeAmountCrowns > 0) {
        await releaseEscrow(uid, stakeAmountCrowns, `release_${escrowTxRef}`).catch(() => {});
      }
      throw joinErr;
    } finally {
      matchmakingService.clearJoining(uid);
    }

    res.json({ success: true, data: { queued: true, queuePosition: matchmakingService.getAllEntries().length } });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
};

export const leaveLobby = async (req: Request, res: Response) => {
  try {
    const isGuest = (req as any).isGuest;
    const uid = isGuest ? (req as any).guestUser.guestId : (req as any).user.uid;
    const entry = matchmakingService.removeFromQueue(uid);

    if (entry && entry.status === 'waiting' && entry.stakeAmountCrowns > 0 && !isGuest) {
      const releaseRef = `release_${entry.escrowTxRef ?? `${uid}_${entry.joinedAt.getTime()}`}`;
      await releaseEscrow(uid, entry.stakeAmountCrowns, releaseRef);
    }

    res.json({ success: true, data: { left: true, crownsReturned: entry?.stakeAmountCrowns ?? 0 } });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
};

export const getQueueDepths = async (req: Request, res: Response) => {
  try {
    const entries = matchmakingService.getAllEntries();
    const depthsMap = new Map<string, number>();

    for (const entry of entries) {
      if (entry.status === 'waiting') {
        const key = `${entry.mode}_${entry.timeControlId}_${entry.stakeAmountCrowns}`;
        depthsMap.set(key, (depthsMap.get(key) || 0) + 1);
      }
    }

    const depthsArray = Array.from(depthsMap.entries()).map(([key, depth]) => {
      const [mode, timeControlId, stake] = key.split('_');
      return {
        mode,
        timeControlId,
        stakeAmountCrowns: Number(stake),
        depth,
      };
    });

    res.json({ success: true, data: { depths: depthsArray } });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
};

export const getStatus = async (req: Request, res: Response) => {
  try {
    const isGuest = (req as any).isGuest;
    const uid = isGuest ? (req as any).guestUser.guestId : (req as any).user.uid;
    const entry = matchmakingService.getEntry(uid);

    if (entry) {
      res.json({ success: true, data: { status: entry.status } });
      return;
    }

    const gamesSnap = await db.collection('games')
      .where('status', '==', 'active')
      .get();
    
    let foundGameId = null;
    for (const doc of gamesSnap.docs) {
      const data = doc.data();
      if (data.whiteUid === uid || data.blackUid === uid) {
        foundGameId = doc.id;
        break;
      }
    }

    if (foundGameId) {
      res.json({ success: true, data: { status: 'matched', gameId: foundGameId } });
      return;
    }

    res.json({ success: true, data: { status: 'not_in_queue' } });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
};
