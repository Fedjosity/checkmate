import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import * as admin from 'firebase-admin';
import { requireAuth } from '../middleware/auth.middleware';
import { otpLimiter } from '../middleware/rateLimit.middleware';
import { validateRequest } from '../middleware/validate.middleware';
import { registerSchema, verifyEmailSchema } from '../schemas/auth.schema';
import { db } from '../config/firebase.config';
import { emailService } from '../services/email/email.service';
import { renderEmailTemplate } from '../utils/templateLoader';
import { timingSafeStringEqual } from '../utils/crypto';
import { logger } from '../utils/logger';
import { success, error } from '../utils/response';
import { guestSessionService } from '../services/guestSession.service';

const router = Router();

const DEFAULT_WALLET = {
  availableBalance: 0,
  stakedBalance: 0,
  bonusBalance: 0,
  currency: 'USD',
};

const DEFAULT_ELO = {
  blitz: 1200,
  rapid: 1200,
  bullet: 1200,
  classic: 1200,
  gamesPlayed: 0,
  blitzRP: 0,
  rapidRP: 0,
  bulletRP: 0,
  classicRP: 0,
  blitzStreak: 0,
  rapidStreak: 0,
  bulletStreak: 0,
  classicStreak: 0,
  isTop500: false,
};

function generateOTP(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

const guestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  keyGenerator: (req: Request) => req.ip || 'unknown',
  message: {
    success: false,
    message: 'Too many guest sessions created. Try again later.',
    data: null,
  },
});

// ─── POST /auth/guest ────────────────────────────────────────
router.post('/guest', guestLimiter, async (_req: Request, res: Response) => {
  try {
    const session = guestSessionService.createGuestSession();
    logger.info('Guest session created', { guestId: session.guestId });

    res.json(
      success({
        guestId: session.guestId,
        displayName: session.displayName,
        elo: session.elo,
        expiresAt: session.expiresAt.toISOString(),
      })
    );
  } catch (err: unknown) {
    logger.error('Failed to create guest session', {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json(error('Failed to create guest session'));
  }
});

// ─── POST /auth/register ────────────────────────────────────
router.post(
  '/register',
  requireAuth,
  validateRequest(registerSchema),
  async (req: Request, res: Response) => {
    try {
      const firebaseUser = req.user!;
      const body = req.body as { displayName?: string; email?: string; country?: string };
      const resolvedEmail = (firebaseUser.email || body.email || '').toLowerCase().trim();

      if (!resolvedEmail) {
        res.status(400).json(error('Email is required'));
        return;
      }

      const uid = firebaseUser.uid;

      const existingDoc = await db.collection('users').doc(uid).get();
      if (existingDoc.exists) {
        const userData = existingDoc.data();
        res.json(success({ user: { uid, ...userData } }, 'User already registered'));
        return;
      }

      const isEmailVerified = firebaseUser.email_verified === true;
      const finalDisplayName =
        body.displayName?.trim() ||
        (typeof firebaseUser.name === 'string' && firebaseUser.name.trim()) ||
        resolvedEmail.split('@')[0];
      const finalCountry = body.country?.trim() || 'Other';

      const now = new Date().toISOString();
      const userData = {
        email: resolvedEmail,
        displayName: finalDisplayName,
        country: finalCountry,
        avatarUrl: typeof firebaseUser.picture === 'string' ? firebaseUser.picture : null,
        emailVerified: isEmailVerified,
        kycStatus: 'unverified',
        wallet: DEFAULT_WALLET,
        elo: DEFAULT_ELO,
        createdAt: now,
      };

      await db.collection('users').doc(uid).set(userData);

      if (!isEmailVerified) {
        const code = generateOTP();
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

        await db.collection('emailVerifications').doc(uid).set({
          code,
          expiresAt: admin.firestore.Timestamp.fromDate(expiresAt),
          attempts: 0,
          maxAttempts: 5,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        const firstName = finalDisplayName.split(' ')[0];
        await emailService.send({
          to: resolvedEmail,
          toName: finalDisplayName,
          subject: 'Verify your email — CheckMate',
          htmlBody: renderEmailTemplate('emailVerification.html', { firstName, code }),
        });

        logger.info('Verification email sent', { uid });
      }

      res.status(201).json(success({ user: { uid, ...userData } }, 'User registered'));
    } catch (err: unknown) {
      logger.error('Register error', {
        error: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json(error('Registration failed. Please try again.'));
    }
  }
);

// ─── GET /auth/me ───────────────────────────────────────────
router.get('/me', requireAuth, async (req: Request, res: Response) => {
  try {
    const firebaseUser = req.user!;
    const uid = firebaseUser.uid;
    const doc = await db.collection('users').doc(uid).get();

    if (!doc.exists) {
      res.status(404).json(error('User not found'));
      return;
    }

    const userData: Record<string, unknown> = { ...(doc.data() ?? {}) };

    if (!userData.kycStatus) userData.kycStatus = 'unverified';
    if (!userData.wallet) userData.wallet = DEFAULT_WALLET;
    if (!userData.elo) userData.elo = DEFAULT_ELO;

    if (firebaseUser.email_verified && !userData.emailVerified) {
      await db.collection('users').doc(uid).update({ emailVerified: true });
      userData.emailVerified = true;
    }

    res.json(success({ user: { uid, ...userData } }));
  } catch (err: unknown) {
    logger.error('GetMe error', {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json(error('Failed to fetch user'));
  }
});

// ─── POST /auth/verify-email ────────────────────────────────
router.post(
  '/verify-email',
  requireAuth,
  otpLimiter,
  validateRequest(verifyEmailSchema),
  async (req: Request, res: Response) => {
    try {
      const uid = req.user!.uid;
      const { code } = req.body as { code: string };
      const verificationRef = db.collection('emailVerifications').doc(uid);
      const userRef = db.collection('users').doc(uid);

      const outcome = await db.runTransaction(async (tx) => {
        const verificationDoc = await tx.get(verificationRef);
        if (!verificationDoc.exists) {
          return { status: 400 as const, message: 'No verification code found. Request a new one.' };
        }

        const verification = verificationDoc.data()!;
        const expiresAt = verification.expiresAt?.toDate?.() as Date | undefined;
        if (!expiresAt || new Date() > expiresAt) {
          tx.delete(verificationRef);
          return { status: 400 as const, message: 'Code expired. Request a new one.' };
        }

        const attempts = Number(verification.attempts ?? 0);
        const maxAttempts = Number(verification.maxAttempts ?? 5);
        if (attempts >= maxAttempts) {
          tx.delete(verificationRef);
          return { status: 429 as const, message: 'Too many attempts. Request a new code.' };
        }

        const storedCode = String(verification.code ?? '');
        if (!timingSafeStringEqual(storedCode, code.trim())) {
          const nextAttempts = attempts + 1;
          if (nextAttempts >= maxAttempts) {
            tx.delete(verificationRef);
          } else {
            tx.update(verificationRef, { attempts: nextAttempts });
          }
          const remaining = Math.max(0, maxAttempts - nextAttempts);
          return {
            status: 400 as const,
            message: `Incorrect code. ${remaining} attempt${remaining !== 1 ? 's' : ''} remaining.`,
          };
        }

        tx.update(userRef, { emailVerified: true });
        tx.delete(verificationRef);
        return { status: 200 as const, message: 'Email verified successfully' };
      });

      if (outcome.status !== 200) {
        res.status(outcome.status).json(error(outcome.message));
        return;
      }

      res.json(success({ emailVerified: true }, outcome.message));
    } catch (err: unknown) {
      logger.error('VerifyEmail error', {
        error: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json(error('Verification failed. Please try again.'));
    }
  }
);

// ─── POST /auth/resend-verification ─────────────────────────
router.post('/resend-verification', requireAuth, otpLimiter, async (req: Request, res: Response) => {
  try {
    const uid = req.user!.uid;

    const userDoc = await db.collection('users').doc(uid).get();
    if (!userDoc.exists) {
      res.status(404).json(error('User not found'));
      return;
    }

    const userData = userDoc.data()!;
    if (userData.emailVerified) {
      res.status(400).json(error('Email is already verified'));
      return;
    }

    const verificationRef = db.collection('emailVerifications').doc(uid);
    const existingDoc = await verificationRef.get();
    if (existingDoc.exists) {
      const existing = existingDoc.data()!;
      const createdAt = existing.createdAt?.toDate?.() as Date | undefined;
      if (createdAt && Date.now() - createdAt.getTime() < 60_000) {
        res.status(429).json(error('Please wait a moment before requesting again.'));
        return;
      }
    }

    const code = generateOTP();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await verificationRef.set({
      code,
      expiresAt: admin.firestore.Timestamp.fromDate(expiresAt),
      attempts: 0,
      maxAttempts: 5,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    const displayName = String(userData.displayName || 'Player');
    const firstName = displayName.split(' ')[0];
    await emailService.send({
      to: String(userData.email),
      toName: displayName,
      subject: 'Your new verification code — CheckMate',
      htmlBody: renderEmailTemplate('emailVerification.html', { firstName, code }),
    });

    logger.info('Resent verification email', { uid });
    res.json(success(null, 'New verification code sent'));
  } catch (err: unknown) {
    logger.error('ResendVerification error', {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json(error('Failed to resend code. Please try again.'));
  }
});

export default router;
