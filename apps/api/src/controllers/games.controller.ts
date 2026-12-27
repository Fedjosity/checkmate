import { Request, Response } from 'express';
import { gameService } from '../services/game.service';
import { matchmakingService } from '../services/matchmaking.service';
import { rpToRank, Rank } from '@checkmate/shared-types';
import { success, error } from '../utils/response';
import { AppError } from '../utils/errors';
import { logger } from '../utils/logger';

export const createBotGame = async (req: Request, res: Response) => {
  try {
    const uid = req.user!.uid;
    const { difficulty, timeControlId, playerColor } = req.body as {
      difficulty: string;
      timeControlId: string;
      playerColor?: 'white' | 'black' | 'random';
    };

    const gameId = await gameService.createBotGame({
      uid,
      timeControlId,
      difficulty,
      playerColor,
    });

    logger.info('Bot game created', { gameId, uid, difficulty, timeControlId });
    res.json(success({ gameId }));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to create bot game';
    logger.error('Failed to create bot game', { error: message });
    const status = err instanceof AppError ? err.statusCode : 400;
    res.status(status).json(error(message));
  }
};

export const createPlayOnlineGame = async (req: Request, res: Response) => {
  try {
    const isGuest = Boolean(req.isGuest);
    const { timeControlId } = req.body as { timeControlId: string };

    let uid: string;
    let elo: number;
    const rank: Rank = rpToRank(0, false);

    if (isGuest) {
      const guestUser = req.guestUser;
      if (!guestUser) {
        res.status(401).json(error('Guest session required'));
        return;
      }
      uid = guestUser.guestId;
      elo = guestUser.elo;
    } else {
      if (!req.user?.uid) {
        res.status(401).json(error('Authentication required'));
        return;
      }
      uid = req.user.uid;
      elo = 1200;
    }

    if (!matchmakingService.markJoining(uid)) {
      res.status(409).json(error('You are already in a matchmaking queue'));
      return;
    }

    try {
      matchmakingService.addToQueue({
        uid,
        socketId: '',
        mode: 'play_online',
        timeControlId,
        stakeAmountCrowns: 0,
        elo,
        rank,
        joinedAt: new Date(),
        status: 'waiting',
      });
    } finally {
      matchmakingService.clearJoining(uid);
    }

    res.json(success({ queued: true }));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to create play online game';
    logger.error('Failed to create play online game', { error: message });
    res.status(400).json(error(message));
  }
};

export const getGame = async (req: Request, res: Response) => {
  try {
    const gameId = String(req.params.id || '').trim();
    if (!gameId) {
      res.status(400).json(error('Game ID is required'));
      return;
    }

    const game = (await gameService.getGame(gameId)) as Record<string, unknown> | null;
    if (!game) {
      res.status(404).json(error('Game not found'));
      return;
    }

    const requesterId = req.isGuest ? req.guestUser?.guestId : req.user?.uid;
    const isDemo = game.mode === 'demo' || game.isDemo === true;
    const isParticipant =
      Boolean(requesterId) && (game.whiteUid === requesterId || game.blackUid === requesterId);

    if (!isDemo && !isParticipant) {
      res.status(403).json(error('You are not a participant in this game'));
      return;
    }

    res.json(success({ game }));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch game';
    logger.error('Failed to fetch game', { error: message });
    res.status(400).json(error(message));
  }
};

export const getGameHistory = async (req: Request, res: Response) => {
  try {
    const uid = req.user!.uid;
    const page = Math.max(1, parseInt(String(req.query.page ?? ''), 10) || 1);
    const limit = Math.min(Math.max(1, parseInt(String(req.query.limit ?? ''), 10) || 20), 50);

    const result = await gameService.getGameHistory(uid, page, limit);
    res.json(success(result));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch game history';
    logger.error('Failed to fetch game history', { error: message });
    res.status(400).json(error(message));
  }
};
