import { Request, Response, NextFunction } from 'express';
import { auth, db } from '../config/firebase.config';
import { AppError } from '../utils/errors';
import { getGuestSession } from '../services/guestSession.service';

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token === 'undefined' || token === 'null') return null;
  return token;
}

export const requireAuth = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      throw new AppError('Unauthorized: Missing or invalid token', 401);
    }

    const decodedToken = await auth.verifyIdToken(token);
    req.user = decodedToken;
    req.isGuest = false;
    next();
  } catch (err) {
    if (err instanceof AppError) return next(err);
    next(new AppError('Unauthorized: Invalid token', 401));
  }
};

/**
 * Populates req.user when a valid Firebase Bearer token is provided,
 * and allows the request to proceed unauthenticated otherwise.
 */
export const optionalAuth = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const token = extractBearerToken(req);
    if (token) {
      req.user = await auth.verifyIdToken(token);
      req.isGuest = false;
    }
  } catch {
    // Ignore invalid/expired token on optional-auth routes; caller sees req.user === undefined
  }
  next();
};

/**
 * Enforces server-side admin role verification against Firestore (never trusts client claims alone).
 * Must run after requireAuth.
 */
export const requireAdmin = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const uid = req.user?.uid;
    if (!uid) {
      return next(new AppError('Unauthorized', 401));
    }

    const userSnap = await db.collection('users').doc(uid).get();
    const role = userSnap.data()?.role;
    if (role !== 'admin') {
      return next(new AppError('Forbidden: Admin access required', 403));
    }

    next();
  } catch (err) {
    next(err);
  }
};

/**
 * Middleware that accepts both authenticated Firebase users AND guest sessions.
 * Used for endpoints accessible to guests (e.g., Play Online, Bot games).
 */
export const allowGuestOrAuth = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const token = extractBearerToken(req);
    if (token) {
      try {
        req.user = await auth.verifyIdToken(token);
        req.isGuest = false;
        return next();
      } catch {
        // Token verification failed; fall through to guest header check
      }
    }

    const guestIdHeader = req.headers['x-guest-id'];
    const guestId = typeof guestIdHeader === 'string' ? guestIdHeader.trim() : '';
    if (guestId) {
      const guestSession = getGuestSession(guestId);
      if (guestSession) {
        req.guestUser = guestSession;
        req.isGuest = true;
        return next();
      }
    }

    throw new AppError('Unauthorized: Provide a valid token or guest session', 401);
  } catch (err) {
    if (err instanceof AppError) {
      return next(err);
    }
    next(new AppError('Unauthorized: Invalid credentials', 401));
  }
};
