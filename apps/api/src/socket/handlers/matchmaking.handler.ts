import { Server, Socket } from 'socket.io';
import { matchmakingService } from '../../services/matchmaking.service';
import { gameService } from '../../services/game.service';
import { redisService } from '../../services/redis.service';
import { releaseEscrow } from '../../services/wallet.service';
import { db } from '../../config/firebase.config';
import { logger } from '../../utils/logger';
import { rpToRank, resolveTimeControl } from '@checkmate/shared-types';

let scanInterval: NodeJS.Timer;
let isScanning = false;

export function startMatchmakingLoop(io: Server) {
  scanInterval = setInterval(async () => {
    if (isScanning) return;
    isScanning = true;
    try {
      const entries = matchmakingService.getAllEntries();

      for (const entry of entries) {
        if (entry.status !== 'waiting') continue;

        const waitSeconds = (Date.now() - entry.joinedAt.getTime()) / 1000;
        const timeoutSeconds = entry.mode === 'play_online' ? 60 : 90;

        if (waitSeconds > timeoutSeconds) {
          entry.status = 'timeout';
          matchmakingService.removeFromQueue(entry.uid);
          if (entry.stakeAmountCrowns > 0) {
            const releaseRef = `release_${entry.escrowTxRef ?? `${entry.uid}_${entry.joinedAt.getTime()}`}`;
            await releaseEscrow(entry.uid, entry.stakeAmountCrowns, releaseRef).catch((err) =>
              logger.error('Failed to release escrow on matchmaking timeout', {
                uid: entry.uid,
                error: err instanceof Error ? err.message : String(err),
              })
            );
          }

          const message = entry.stakeAmountCrowns > 0
            ? 'No opponent found. Your Crowns have been returned.'
            : 'No opponent found. Please try again.';

          io.to(entry.socketId).emit('matchmaking:timeout', { message });
          continue;
        }

        const opponent = matchmakingService.scanForMatch(entry);
        if (!opponent) continue;

        // Mark matched and remove both entries synchronously BEFORE awaiting createGame
        // so concurrent leaveLobby / disconnect cannot refund their stakes.
        entry.status = 'matched';
        opponent.status = 'matched';
        matchmakingService.removeFromQueue(entry.uid);
        matchmakingService.removeFromQueue(opponent.uid);

        try {
          const gameId = await gameService.createGame(entry, opponent);

          const matchData = {
            gameId,
            opponentName: null as string | null,
            opponentElo: null as number | null,
            timeControlId: entry.timeControlId,
            stakeAmountCrowns: entry.stakeAmountCrowns,
            mode: entry.mode,
          };

          const liveState = await redisService.getGameState(gameId);
          const isEntryWhite = liveState?.whiteUid === entry.uid;

          // Resolve player A data
          let aName = 'Player';
          let aElo = entry.elo || 1200;
          let aRank = entry.rank || rpToRank(0, false);
          if (!entry.uid.startsWith('guest_')) {
            const userDoc = await db.collection('users').doc(entry.uid).get();
            const data = userDoc.data();
            if (data) {
              const tc = resolveTimeControl(entry.timeControlId);
              const cat = tc ? tc.category : 'blitz';
              aName = data.displayName || 'Player';
              aElo = data.elo?.[cat] ?? 1200;
              aRank = rpToRank(data.elo?.[`${cat}RP`] ?? 0, data.elo?.isTop500);
            }
          } else {
            aName = 'Guest ' + entry.uid.slice(-4);
          }

          // Resolve player B data
          let bName = 'Player';
          let bElo = opponent.elo || 1200;
          let bRank = opponent.rank || rpToRank(0, false);
          if (!opponent.uid.startsWith('guest_')) {
            const userDoc = await db.collection('users').doc(opponent.uid).get();
            const data = userDoc.data();
            if (data) {
              const tc = resolveTimeControl(opponent.timeControlId);
              const cat = tc ? tc.category : 'blitz';
              bName = data.displayName || 'Player';
              bElo = data.elo?.[cat] ?? 1200;
              bRank = rpToRank(data.elo?.[`${cat}RP`] ?? 0, data.elo?.isTop500);
            }
          } else {
            bName = 'Guest ' + opponent.uid.slice(-4);
          }

          io.to(entry.socketId).emit('matchmaking:match_found', {
            ...matchData,
            opponentName: bName,
            opponentElo: bElo,
            opponentRank: bRank,
            youAre: isEntryWhite ? 'white' : 'black',
          });

          io.to(opponent.socketId).emit('matchmaking:match_found', {
            ...matchData,
            opponentName: aName,
            opponentElo: aElo,
            opponentRank: aRank,
            youAre: isEntryWhite ? 'black' : 'white',
          });

          io.emit('matchmaking:queue_update', {
            mode: entry.mode,
            timeControlId: entry.timeControlId,
            stakeAmountCrowns: entry.stakeAmountCrowns,
            depth: matchmakingService.getQueueDepth(entry.mode, entry.timeControlId, entry.stakeAmountCrowns),
          });
        } catch (matchErr) {
          logger.error('Failed to create matched game — releasing escrows', {
            entryUid: entry.uid,
            opponentUid: opponent.uid,
            error: matchErr instanceof Error ? matchErr.message : String(matchErr),
          });
          if (entry.stakeAmountCrowns > 0) {
            const releaseA = `release_${entry.escrowTxRef ?? `${entry.uid}_${entry.joinedAt.getTime()}`}`;
            await releaseEscrow(entry.uid, entry.stakeAmountCrowns, releaseA).catch((relErr: unknown) =>
              logger.error('Failed to release player A escrow after createGame error', {
                uid: entry.uid,
                error: relErr instanceof Error ? relErr.message : String(relErr),
              })
            );
          }
          if (opponent.stakeAmountCrowns > 0) {
            const releaseB = `release_${opponent.escrowTxRef ?? `${opponent.uid}_${opponent.joinedAt.getTime()}`}`;
            await releaseEscrow(opponent.uid, opponent.stakeAmountCrowns, releaseB).catch((relErr: unknown) =>
              logger.error('Failed to release player B escrow after createGame error', {
                uid: opponent.uid,
                error: relErr instanceof Error ? relErr.message : String(relErr),
              })
            );
          }
        }
      }
    } finally {
      isScanning = false;
    }
  }, 2000);
}

export function registerMatchmakingHandlers(socket: Socket) {
  socket.on('matchmaking:join', () => {
    const verifiedUid = socket.data?.uid as string | null | undefined;
    if (!verifiedUid) {
      socket.emit('error', { message: 'Authentication required' });
      return;
    }
    const entry = matchmakingService.getEntry(verifiedUid);
    if (entry && (!entry.socketId || entry.socketId === socket.id || verifiedUid === entry.uid)) {
      entry.socketId = socket.id;
      socket.emit('matchmaking:joined', { success: true });
    }
  });

  socket.on('matchmaking:leave', async () => {
    try {
      const verifiedUid = socket.data?.uid as string | undefined;
      const entries = matchmakingService.getAllEntries();
      const entry = entries.find(
        (e) => e.socketId === socket.id || (verifiedUid !== undefined && e.uid === verifiedUid)
      );
      if (entry && entry.status === 'waiting') {
        matchmakingService.removeFromQueue(entry.uid);
        if (entry.stakeAmountCrowns > 0) {
          const releaseRef = `release_${entry.escrowTxRef ?? `${entry.uid}_${entry.joinedAt.getTime()}`}`;
          await releaseEscrow(entry.uid, entry.stakeAmountCrowns, releaseRef);
        }
        socket.emit('matchmaking:left');
      }
    } catch (err: unknown) {
      logger.error('matchmaking:leave handler failed', {
        socketId: socket.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  socket.on('disconnect', async () => {
    try {
      const entries = matchmakingService.getAllEntries();
      const entry = entries.find((e) => e.socketId === socket.id);
      if (entry && entry.status === 'waiting') {
        matchmakingService.removeFromQueue(entry.uid);
        if (entry.stakeAmountCrowns > 0) {
          const releaseRef = `release_${entry.escrowTxRef ?? `${entry.uid}_${entry.joinedAt.getTime()}`}`;
          await releaseEscrow(entry.uid, entry.stakeAmountCrowns, releaseRef);
        }
      }
    } catch (err: unknown) {
      logger.error('matchmaking disconnect handler failed', {
        socketId: socket.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });
}
