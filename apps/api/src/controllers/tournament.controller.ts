import { Request, Response } from 'express';
import { tournamentService } from '../services/tournament.service';
import { success, error } from '../utils/response';
import { AppError } from '../utils/errors';
import { logger } from '../utils/logger';
import { listTournamentsQuerySchema } from '../schemas/tournament.schema';
import { CreateTournamentPayload } from '@checkmate/shared-types';

interface AuthedRequest extends Request {
  user?: { uid: string; role?: string };
}

function handleControllerError(res: Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json(error(err.message));
    return;
  }
  const message = err instanceof Error ? err.message : String(err);
  logger.error(fallbackMessage, { error: message });
  res.status(500).json(error(fallbackMessage));
}

export const tournamentController = {
  async list(req: AuthedRequest, res: Response): Promise<void> {
    try {
      const parsed = listTournamentsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json(error('Invalid query parameters'));
        return;
      }

      const tournaments = await tournamentService.listTournaments({
        ...parsed.data,
        uid: req.user?.uid,
      });
      res.json(success({ tournaments }));
    } catch (err) {
      handleControllerError(res, err, 'Failed to load tournaments');
    }
  },

  async getById(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id || '').trim();
      if (!id) {
        res.status(400).json(error('Tournament ID is required'));
        return;
      }
      const tournament = await tournamentService.getTournamentById(id);
      res.json(success({ tournament }));
    } catch (err) {
      handleControllerError(res, err, 'Failed to load tournament');
    }
  },

  async create(req: AuthedRequest, res: Response): Promise<void> {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json(error('Authentication required'));
        return;
      }
      const tournament = await tournamentService.createTournament(
        uid,
        req.body as CreateTournamentPayload
      );
      res.status(201).json(success({ tournament }, 'Tournament created'));
    } catch (err) {
      handleControllerError(res, err, 'Failed to create tournament');
    }
  },

  async register(req: AuthedRequest, res: Response): Promise<void> {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json(error('Authentication required'));
        return;
      }
      const id = String(req.params.id || '').trim();
      if (!id) {
        res.status(400).json(error('Tournament ID is required'));
        return;
      }
      const tournament = await tournamentService.registerForTournament(id, uid);
      res.json(success({ tournament }, 'Registered for tournament'));
    } catch (err) {
      handleControllerError(res, err, 'Failed to register for tournament');
    }
  },

  async start(req: AuthedRequest, res: Response): Promise<void> {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json(error('Authentication required'));
        return;
      }
      const id = String(req.params.id || '').trim();
      if (!id) {
        res.status(400).json(error('Tournament ID is required'));
        return;
      }
      const tournament = await tournamentService.startOrCancelTournament(id, uid);
      res.json(success({ tournament }));
    } catch (err) {
      handleControllerError(res, err, 'Failed to start tournament');
    }
  },

  async recordResult(req: AuthedRequest, res: Response): Promise<void> {
    try {
      const actorUid = req.user?.uid;
      if (!actorUid) {
        res.status(401).json(error('Authentication required'));
        return;
      }
      const id = String(req.params.id || '').trim();
      const matchId = String(req.params.matchId || '').trim();
      if (!id || !matchId) {
        res.status(400).json(error('Tournament ID and Match ID are required'));
        return;
      }
      const { winnerUid } = req.body as { winnerUid: string };
      const tournament = await tournamentService.recordMatchResultAndMaybeSettle(
        id,
        matchId,
        winnerUid,
        actorUid
      );
      res.json(success({ tournament }));
    } catch (err) {
      handleControllerError(res, err, 'Failed to record tournament match result');
    }
  },
};
