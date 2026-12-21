import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { validateRequest } from '../middleware/validate.middleware';
import { tournamentController } from '../controllers/tournament.controller';
import {
  createTournamentSchema,
  recordTournamentMatchResultSchema,
} from '../schemas/tournament.schema';

const router = Router();

// Public discovery
router.get('/', tournamentController.list);
router.get('/:id', tournamentController.getById);

// Protected mutations
router.post('/', requireAuth, validateRequest(createTournamentSchema), tournamentController.create);
router.post('/:id/register', requireAuth, tournamentController.register);
router.post('/:id/start', requireAuth, tournamentController.start);
router.post(
  '/:id/matches/:matchId/result',
  requireAuth,
  validateRequest(recordTournamentMatchResultSchema),
  tournamentController.recordResult
);

export default router;
