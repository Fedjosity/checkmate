import { Router } from 'express';
import { optionalAuth } from '../middleware/auth.middleware';
import { leaderboardController } from '../controllers/leaderboard.controller';

const router = Router();

// GET /v1/leaderboard — public (optionalAuth enables caller's myRank)
router.get('/', optionalAuth, leaderboardController.getLeaderboard);

// GET /v1/leaderboard/stats — public
router.get('/stats', leaderboardController.getStats);

export default router;
