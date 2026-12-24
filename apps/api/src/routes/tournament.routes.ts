import { Router } from 'express';
import { requireAuth, optionalAuth } from '../middleware/auth.middleware';
import {
  tournamentReadLimiter,
  tournamentCreateLimiter,
  tournamentRegisterLimiter,
  tournamentMutationLimiter,
} from '../middleware/rateLimit.middleware';
import { validateRequest } from '../middleware/validate.middleware';
import { tournamentController } from '../controllers/tournament.controller';
import {
  createTournamentSchema,
  recordTournamentMatchResultSchema,
} from '../schemas/tournament.schema';

const router = Router();

// Public discovery (Redis-rate-limited per IP; optionalAuth enables ?tab=mine)
router.get('/', tournamentReadLimiter, optionalAuth, tournamentController.list);
router.get('/:id', tournamentReadLimiter, tournamentController.getById);

// Protected mutations (authenticated + Redis-rate-limited per user)
router.post(
  '/',
  requireAuth,
  tournamentCreateLimiter,
  validateRequest(createTournamentSchema),
  tournamentController.create
);
router.post('/:id/register', requireAuth, tournamentRegisterLimiter, tournamentController.register);
router.post('/:id/start', requireAuth, tournamentMutationLimiter, tournamentController.start);
router.post(
  '/:id/matches/:matchId/result',
  requireAuth,
  tournamentMutationLimiter,
  validateRequest(recordTournamentMatchResultSchema),
  tournamentController.recordResult
);

export default router;
