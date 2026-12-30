import { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { db } from '../../config/firebase.config';
import { payoutService } from '../../services/payout.service';
import { stockfishService } from '../../services/stockfish.service';
import { redisService, LiveGameState } from '../../services/redis.service';
import { PvpEngine } from '../../services/pvp.engine';
import { logger } from '../../utils/logger';

type TimeControlCategory = 'blitz' | 'rapid' | 'bullet' | 'classic';

const VALID_TIME_CATEGORIES = new Set<TimeControlCategory>(['blitz', 'rapid', 'bullet', 'classic']);

const SOCKET_RATE_LIMIT_MAX = 25;
const SOCKET_RATE_LIMIT_WINDOW_MS = 5_000;

const joinPayloadSchema = z.object({
  gameId: z.string().min(1).max(128),
});

const movePayloadSchema = z.object({
  gameId: z.string().min(1).max(128),
  move: z.string().min(2).max(12),
  clientTimestamp: z.number().finite().optional(),
  ply: z.number().int().nonnegative().optional(),
});

const gameIdPayloadSchema = z.object({
  gameId: z.string().min(1).max(128),
});

const drawRespondPayloadSchema = z.object({
  gameId: z.string().min(1).max(128),
  accept: z.boolean(),
});

// Track active disconnect timers keyed by `${gameId}:${uid}`
const disconnectTimers = new Map<string, NodeJS.Timeout>();
// Prevent duplicate concurrent game-over settlements
const settlingGames = new Set<string>();
// Track active game IDs currently in memory for clock ticks
const activeGameIds = new Set<string>();

let clockInterval: NodeJS.Timeout | null = null;
let isClockTicking = false;
let ioInstance: Server | null = null;

function resolveTimeCategory(raw: string | undefined): TimeControlCategory {
  if (raw && VALID_TIME_CATEGORIES.has(raw as TimeControlCategory)) {
    return raw as TimeControlCategory;
  }
  return 'blitz';
}

function clearDisconnectTimer(gameId: string, uid: string): boolean {
  const key = `${gameId}:${uid}`;
  const existing = disconnectTimers.get(key);
  if (!existing) return false;
  clearTimeout(existing);
  disconnectTimers.delete(key);
  return true;
}

function clearAllDisconnectTimersForGame(gameId: string): void {
  const prefix = `${gameId}:`;
  disconnectTimers.forEach((timer, key) => {
    if (key.startsWith(prefix)) {
      clearTimeout(timer);
      disconnectTimers.delete(key);
    }
  });
}

function createSocketRateLimiter() {
  let windowStart = Date.now();
  let count = 0;

  return (): boolean => {
    const now = Date.now();
    if (now - windowStart > SOCKET_RATE_LIMIT_WINDOW_MS) {
      windowStart = now;
      count = 1;
      return true;
    }
    count += 1;
    return count <= SOCKET_RATE_LIMIT_MAX;
  };
}

const startGameClock = (io: Server) => {
  if (clockInterval) return;
  ioInstance = io;

  clockInterval = setInterval(async () => {
    if (isClockTicking) return;
    isClockTicking = true;
    try {
      const now = Date.now();
      const ids = Array.from(activeGameIds);
      if (ids.length === 0) return;

      await Promise.all(
        ids.map(async (gameId) => {
          try {
            const state = await redisService.getGameState(gameId);
            if (!state || state.status !== 'active') {
              activeGameIds.delete(gameId);
              return;
            }

            if (state.isUnlimited) return;

            const clock = PvpEngine.calculateClock(state, now);

            // Sync clocks roughly every second
            if (now % 1000 < 120) {
              io.to(`game_${gameId}`).emit('game:clock_sync', {
                whiteTimeRemainingMs: clock.whiteTimeRemainingMs,
                blackTimeRemainingMs: clock.blackTimeRemainingMs,
              });
            }

            // Check timeout — settle asynchronously so other active games' clocks never stall
            if (clock.isTimedOut && clock.timeoutWinner) {
              activeGameIds.delete(gameId);
              void handleGameOver(gameId, clock.timeoutWinner, 'timeout').catch((err: unknown) =>
                logger.error('Async timeout settlement failed', {
                  gameId,
                  error: err instanceof Error ? err.message : String(err),
                })
              );
            }
          } catch (tickErr: unknown) {
            logger.error('Error processing game clock tick', {
              gameId,
              error: tickErr instanceof Error ? tickErr.message : String(tickErr),
            });
          }
        })
      );
    } finally {
      isClockTicking = false;
    }
  }, 100);
};

export const handleGameOver = async (
  gameId: string,
  result: 'white' | 'black' | 'draw',
  reason: string
): Promise<void> => {
  if (settlingGames.has(gameId)) {
    return;
  }
  settlingGames.add(gameId);

  try {
    activeGameIds.delete(gameId);
    clearAllDisconnectTimersForGame(gameId);

    const state = await redisService.getGameState(gameId);
    if (!state || state.status === 'completed') return;

    state.status = 'completed';
    await redisService.saveGameState(gameId, state);

    // Destroy bot if active
    if (state.isBot) {
      stockfishService.destroyInstance(gameId);
    }

    logger.info('Game over', { gameId, result, reason });

    // Update Firestore once at the end (includes moveTimesMs for fair-play review)
    await db.collection('games').doc(gameId).update({
      status: 'completed',
      result,
      resultReason: reason,
      fen: state.fen,
      pgn: state.pgn,
      moves: state.moves,
      moveTimesMs: state.moveTimesMs ?? [],
      whiteTimeRemainingMs: state.whiteTimeRemainingMs,
      blackTimeRemainingMs: state.blackTimeRemainingMs,
      completedAt: new Date().toISOString(),
    });

    // Process payouts & ELO ratings if it was a real PvP game
    if (!state.isBot) {
      const timeControl = resolveTimeCategory(state.timeControlCategory);
      try {
        if (result === 'draw') {
          await payoutService.processDraw({
            gameId,
            whiteUid: state.whiteUid,
            blackUid: state.blackUid,
            timeControl,
            stakeAmountCrowns: state.stakeAmountCrowns,
            resultReason: reason,
          });
        } else {
          const winnerUid = result === 'white' ? state.whiteUid : state.blackUid;
          const loserUid = result === 'white' ? state.blackUid : state.whiteUid;
          await payoutService.processWin({
            gameId,
            winnerUid,
            loserUid,
            timeControl,
            stakeAmountCrowns: state.stakeAmountCrowns,
            resultReason: reason,
          });
        }
      } catch (err: unknown) {
        logger.error('Failed to process PvP payout/ELO on game over', {
          gameId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // Emit game over to room
    if (ioInstance) {
      ioInstance.to(`game_${gameId}`).emit('game:over', {
        result,
        reason,
        payout: state.stakeAmountCrowns > 0 ? state.stakeAmountCrowns * 2 : 0,
      });
    }

    // Clean up Redis after a short buffer
    setTimeout(() => {
      redisService.deleteGameState(gameId).catch(() => {});
    }, 10_000);
  } finally {
    settlingGames.delete(gameId);
  }
};

const triggerBotMove = async (gameId: string) => {
  const state = await redisService.getGameState(gameId);
  if (!state || state.status !== 'active' || !state.isBot) return;

  try {
    const bestMove = await stockfishService.getBestMove(gameId, state.fen);
    const currentState = await redisService.getGameState(gameId);
    if (!currentState || currentState.status !== 'active') return;

    const moveResult = PvpEngine.applyMove({
      state: currentState,
      uid: 'bot',
      move: bestMove,
    });

    if (!moveResult.success || !moveResult.newState) {
      logger.error('Bot attempted invalid move', { gameId, bestMove, error: moveResult.error });
      return;
    }

    await redisService.saveGameState(gameId, moveResult.newState);

    if (ioInstance) {
      ioInstance.to(`game_${gameId}`).emit('game:move', {
        move: moveResult.sanMove || bestMove,
        ply: moveResult.ply,
        fen: moveResult.newState.fen,
        pgn: moveResult.newState.pgn,
        whiteTimeRemainingMs: moveResult.newState.whiteTimeRemainingMs,
        blackTimeRemainingMs: moveResult.newState.blackTimeRemainingMs,
      });
    }

    if (moveResult.gameEnding?.isOver && moveResult.gameEnding.winner && moveResult.gameEnding.reason) {
      await handleGameOver(gameId, moveResult.gameEnding.winner, moveResult.gameEnding.reason);
    }
  } catch (error: unknown) {
    logger.error('Bot move failed', {
      gameId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

export const registerGameHandlers = (io: Server, socket: Socket) => {
  startGameClock(io);
  const checkRateLimit = createSocketRateLimiter();

  socket.on('game:join', async (rawPayload: unknown) => {
    try {
      if (!checkRateLimit()) {
        socket.emit('error', { message: 'Rate limit exceeded' });
        return;
      }

      const parsed = joinPayloadSchema.safeParse(rawPayload);
      if (!parsed.success) {
        socket.emit('error', { message: 'Invalid join payload' });
        return;
      }
      const { gameId } = parsed.data;
      const uid = socket.data.uid as string | null;

      let state = await redisService.getGameState(gameId);

      // Fallback: If not in Redis, reconstruct from Firestore (verify participant before persisting)
      if (!state) {
        const doc = await db.collection('games').doc(gameId).get();
        if (!doc.exists) {
          socket.emit('error', { message: 'Game not found' });
          return;
        }
        const gData = doc.data()!;
        const isDocParticipant = Boolean(
          uid && (uid === gData.whiteUid || uid === gData.blackUid)
        );
        const isDocDemo = gData.mode === 'demo';
        if (!isDocParticipant && !isDocDemo) {
          socket.emit('error', { message: 'Not a participant' });
          return;
        }

        if (gData.status === 'completed') {
          socket.emit('game:over', {
            result: gData.result ?? 'draw',
            reason: gData.resultReason ?? 'Already completed',
          });
          return;
        }

        // Check again if another concurrent join created state while awaiting Firestore
        const existing = await redisService.getGameState(gameId);
        if (existing) {
          state = existing;
        } else {
          state = {
            id: gameId,
            whiteUid: gData.whiteUid,
            blackUid: gData.blackUid,
            fen: gData.fen,
            pgn: gData.pgn || '',
            moves: gData.moves || [],
            moveTimesMs: gData.moveTimesMs || [],
            mode: gData.mode || 'pvp',
            isBot: gData.isBot ?? false,
            botDifficulty: gData.botDifficulty,
            timeControlId: gData.timeControlId || 'standard',
            timeControlCategory: gData.timeControlCategory || 'blitz',
            baseTimeMs: gData.baseTimeMs || 0,
            incrementMs: gData.incrementMs || 0,
            isUnlimited: gData.isUnlimited ?? false,
            stakeAmountCrowns: gData.stakeAmountCrowns || 0,
            whiteTimeRemainingMs: gData.whiteTimeRemainingMs || 0,
            blackTimeRemainingMs: gData.blackTimeRemainingMs || 0,
            lastMoveTimestamp: Date.now(),
            status: gData.status as 'waiting' | 'active',
            whiteConnected: false,
            blackConnected: false,
            drawOfferBy: null,
            createdAt: Date.now(),
          };
          await redisService.saveGameState(gameId, state);
        }
      }

      const isParticipant = Boolean(uid && (uid === state.whiteUid || uid === state.blackUid));
      const isDemo = state.mode === 'demo';

      if (!isParticipant && !isDemo) {
        socket.emit('error', { message: 'Not a participant' });
        return;
      }

      // Leave previous game room if switching games on the same socket
      const previousGameId = socket.data.gameId as string | undefined;
      if (previousGameId && previousGameId !== gameId) {
        socket.leave(`game_${previousGameId}`);
      }

      socket.join(`game_${gameId}`);
      socket.data.gameId = gameId;

      if (!isParticipant && isDemo) {
        socket.emit('game:start', {
          fen: state.fen,
          pgn: state.pgn,
          moves: state.moves,
        });
        return;
      }

      const verifiedUid = uid!;

      // Reload latest state in case of concurrent updates before setting connection flag
      const freshState = (await redisService.getGameState(gameId)) || state;
      if (state.whiteConnected) freshState.whiteConnected = true;
      if (state.blackConnected) freshState.blackConnected = true;
      if (verifiedUid === freshState.whiteUid) freshState.whiteConnected = true;
      if (verifiedUid === freshState.blackUid) freshState.blackConnected = true;
      state = freshState;

      await redisService.saveGameState(gameId, state);

      // Cancel ONLY this player's abandonment timer if they were disconnected
      if (clearDisconnectTimer(gameId, verifiedUid)) {
        io.to(`game_${gameId}`).emit('game:opponent_reconnected');
      }

      // Start game if waiting and both ready or bot
      if (state.status === 'waiting') {
        if (state.isBot || (state.whiteConnected && state.blackConnected)) {
          state.status = 'active';
          state.lastMoveTimestamp = Date.now();
          await redisService.saveGameState(gameId, state);
          activeGameIds.add(gameId);

          await db.collection('games').doc(gameId).update({ status: 'active' });
          io.to(`game_${gameId}`).emit('game:start', {
            fen: state.fen,
            pgn: state.pgn,
            moves: state.moves,
            whiteTimeRemainingMs: state.whiteTimeRemainingMs,
            blackTimeRemainingMs: state.blackTimeRemainingMs,
            drawOfferBy: state.drawOfferBy ?? null,
          });

          if (state.isBot && state.whiteUid === 'bot') {
            triggerBotMove(gameId);
          }
        } else {
          socket.emit('game:waiting');
        }
      } else if (state.status === 'active') {
        activeGameIds.add(gameId);
        await redisService.saveGameState(gameId, state);

        const liveClock = PvpEngine.calculateClock(state);

        // Send full current state on reconnect
        socket.emit('game:start', {
          fen: state.fen,
          pgn: state.pgn,
          moves: state.moves,
          whiteTimeRemainingMs: liveClock.whiteTimeRemainingMs,
          blackTimeRemainingMs: liveClock.blackTimeRemainingMs,
          drawOfferBy: state.drawOfferBy ?? null,
        });
        socket.emit('game:clock_sync', {
          whiteTimeRemainingMs: liveClock.whiteTimeRemainingMs,
          blackTimeRemainingMs: liveClock.blackTimeRemainingMs,
        });

        if (state.isBot) {
          if (!stockfishService.hasInstance(gameId)) {
            await stockfishService.createInstance(gameId, state.botDifficulty || 'casual');
          }
          if (state.moves.length === 0 && state.whiteUid === 'bot') {
            triggerBotMove(gameId);
          }
        }
      }
    } catch (err: unknown) {
      logger.error('game:join handler failed', {
        socketId: socket.id,
        error: err instanceof Error ? err.message : String(err),
      });
      socket.emit('error', { message: 'Failed to join game' });
    }
  });

  socket.on('game:move', async (rawPayload: unknown) => {
    try {
      if (!checkRateLimit()) {
        socket.emit('game:move_error', { error: 'Too many moves. Slow down.' });
        return;
      }

      const uid = socket.data.uid as string | null;
      if (!uid) {
        socket.emit('game:move_error', { error: 'Authentication required' });
        return;
      }

      const parsed = movePayloadSchema.safeParse(rawPayload);
      if (!parsed.success) {
        socket.emit('game:move_error', { error: 'Invalid move payload' });
        return;
      }
      const { gameId, move, clientTimestamp, ply } = parsed.data;

      if (settlingGames.has(gameId)) {
        return;
      }

      const state = await redisService.getGameState(gameId);
      if (!state || state.status !== 'active') return;

      const moveResult = PvpEngine.applyMove({
        state,
        uid,
        move,
        clientTimestamp,
        expectedPly: ply,
      });

      if (moveResult.duplicate) {
        // Silently ignore duplicate move retries per game-integrity contract
        return;
      }

      if (!moveResult.success || !moveResult.newState) {
        // If the player's clock expired on this move, settle timeout immediately
        if (moveResult.gameEnding?.isOver && moveResult.gameEnding.winner && moveResult.gameEnding.reason) {
          await handleGameOver(gameId, moveResult.gameEnding.winner, moveResult.gameEnding.reason);
          return;
        }
        socket.emit('game:move_error', { error: moveResult.error || 'Invalid move' });
        return;
      }

      // Active move proves player is connected; clear any lingering abandonment timer
      if (clearDisconnectTimer(gameId, uid)) {
        io.to(`game_${gameId}`).emit('game:opponent_reconnected');
      }
      if (uid === moveResult.newState.whiteUid) moveResult.newState.whiteConnected = true;
      if (uid === moveResult.newState.blackUid) moveResult.newState.blackConnected = true;

      await redisService.saveGameState(gameId, moveResult.newState);

      io.to(`game_${gameId}`).emit('game:move', {
        move: moveResult.sanMove || move,
        ply: moveResult.ply,
        fen: moveResult.newState.fen,
        pgn: moveResult.newState.pgn,
        whiteTimeRemainingMs: moveResult.newState.whiteTimeRemainingMs,
        blackTimeRemainingMs: moveResult.newState.blackTimeRemainingMs,
      });

      if (moveResult.gameEnding?.isOver && moveResult.gameEnding.winner && moveResult.gameEnding.reason) {
        await handleGameOver(gameId, moveResult.gameEnding.winner, moveResult.gameEnding.reason);
        return;
      }

      if (moveResult.newState.isBot) {
        triggerBotMove(gameId);
      }
    } catch (err: unknown) {
      logger.error('game:move handler failed', {
        socketId: socket.id,
        error: err instanceof Error ? err.message : String(err),
      });
      socket.emit('game:move_error', { error: 'Failed to process move' });
    }
  });

  socket.on('game:resign', async (rawPayload: unknown) => {
    try {
      if (!checkRateLimit()) return;
      const uid = socket.data.uid as string | null;
      if (!uid) return;

      const parsed = gameIdPayloadSchema.safeParse(rawPayload);
      if (!parsed.success) return;
      const { gameId } = parsed.data;

      const state = await redisService.getGameState(gameId);
      if (!state || state.status !== 'active') return;

      if (uid !== state.whiteUid && uid !== state.blackUid) {
        socket.emit('error', { message: 'Not a participant' });
        return;
      }

      const winner = uid === state.whiteUid ? 'black' : 'white';
      await handleGameOver(gameId, winner, 'resignation');
    } catch (err: unknown) {
      logger.error('game:resign handler failed', {
        socketId: socket.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  socket.on('game:draw_offer', async (rawPayload: unknown) => {
    try {
      if (!checkRateLimit()) return;
      const uid = socket.data.uid as string | null;
      if (!uid) return;

      const parsed = gameIdPayloadSchema.safeParse(rawPayload);
      if (!parsed.success) return;
      const { gameId } = parsed.data;

      const state = await redisService.getGameState(gameId);
      if (!state || state.status !== 'active' || state.isBot) return;

      if (uid !== state.whiteUid && uid !== state.blackUid) {
        socket.emit('error', { message: 'Not a participant' });
        return;
      }

      state.drawOfferBy = uid === state.whiteUid ? 'white' : 'black';
      await redisService.saveGameState(gameId, state);

      socket.to(`game_${gameId}`).emit('game:draw_offered');
    } catch (err: unknown) {
      logger.error('game:draw_offer handler failed', {
        socketId: socket.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  socket.on('game:draw_respond', async (rawPayload: unknown) => {
    try {
      if (!checkRateLimit()) return;
      const uid = socket.data.uid as string | null;
      if (!uid) return;

      const parsed = drawRespondPayloadSchema.safeParse(rawPayload);
      if (!parsed.success) return;
      const { gameId, accept } = parsed.data;

      const state = await redisService.getGameState(gameId);
      if (!state || state.status !== 'active') return;

      if (uid !== state.whiteUid && uid !== state.blackUid) {
        socket.emit('error', { message: 'Not a participant' });
        return;
      }

      const responder = uid === state.whiteUid ? 'white' : 'black';
      if (state.drawOfferBy && state.drawOfferBy !== responder) {
        if (accept) {
          await handleGameOver(gameId, 'draw', 'agreed');
        } else {
          state.drawOfferBy = null;
          await redisService.saveGameState(gameId, state);
          socket.to(`game_${gameId}`).emit('game:draw_declined');
        }
      }
    } catch (err: unknown) {
      logger.error('game:draw_respond handler failed', {
        socketId: socket.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  socket.on('disconnect', async () => {
    try {
      const gameId = socket.data.gameId as string | undefined;
      const uid = socket.data.uid as string | null;
      if (!gameId || !uid) return;

      // Multi-tab / rapid-reconnect check: do not mark disconnected if another socket for uid is still in the room
      const roomSockets = await io.in(`game_${gameId}`).fetchSockets();
      const hasOtherActiveSocket = roomSockets.some(
        (s) => s.id !== socket.id && s.data?.uid === uid
      );
      if (hasOtherActiveSocket) return;

      const state = await redisService.getGameState(gameId);
      if (!state || state.status !== 'active') return;
      if (uid !== state.whiteUid && uid !== state.blackUid) return;

      if (uid === state.whiteUid) state.whiteConnected = false;
      if (uid === state.blackUid) state.blackConnected = false;
      await redisService.saveGameState(gameId, state);

      socket.to(`game_${gameId}`).emit('game:opponent_disconnected');

      // Start Chess.com-style abandonment timer keyed per player
      const timeoutMs = PvpEngine.getAbandonmentTimeoutMs(state.timeControlCategory);
      clearDisconnectTimer(gameId, uid);

      const timerKey = `${gameId}:${uid}`;
      const timer = setTimeout(async () => {
        disconnectTimers.delete(timerKey);
        try {
          const currentState = await redisService.getGameState(gameId);
          if (currentState && currentState.status === 'active') {
            const stillDisconnected =
              (uid === currentState.whiteUid && !currentState.whiteConnected) ||
              (uid === currentState.blackUid && !currentState.blackConnected);
            if (stillDisconnected) {
              const winner = uid === currentState.whiteUid ? 'black' : 'white';
              await handleGameOver(gameId, winner, 'abandoned');
            }
          }
        } catch (timerErr: unknown) {
          logger.error('Abandonment timeout handler failed', {
            gameId,
            uid,
            error: timerErr instanceof Error ? timerErr.message : String(timerErr),
          });
        }
      }, timeoutMs);

      disconnectTimers.set(timerKey, timer);
    } catch (err: unknown) {
      logger.error('game disconnect handler failed', {
        socketId: socket.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });
};
