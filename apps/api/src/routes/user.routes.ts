import { Router } from 'express';
import multer from 'multer';
import { requireAuth, optionalAuth } from '../middleware/auth.middleware';
import { AppError } from '../utils/errors';
import { userController } from '../controllers/user.controller';

const ALLOWED_AVATAR_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_AVATAR_MIMES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new AppError('Only JPEG, PNG, and WebP images are allowed for avatars', 400));
    }
  },
});

// ─── User Profile & Settings ─────────────────────────────────
router.patch('/me', requireAuth, upload.single('avatar'), userController.updateProfile);
router.get('/:uid/games', userController.getUserGameHistory);
router.get('/:uid/head-to-head', optionalAuth, userController.getHeadToHead);
router.get('/:uid', userController.getPublicProfile);

export default router;
