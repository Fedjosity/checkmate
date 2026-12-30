import type { Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { redisService } from '../services/redis.service';

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 100, // Limit each IP to 100 requests per `window` (here, per 15 minutes).
  standardHeaders: 'draft-7', // draft-6: `RateLimit-*` headers; draft-7: combined `RateLimit` header
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers.
  message: {
    success: false,
    message: 'Too many requests, please try again later.',
    data: null,
  },
});

interface RedisRateLimitOptions {
  keyPrefix: string;
  windowSeconds: number;
  maxRequests: number;
  keyBy?: 'ip' | 'userOrIp';
}

/**
 * Redis-backed fixed-window rate limiter (with automatic in-memory fallback via redisService).
 * Protects high-value financial, tournament, and public discovery endpoints from abuse.
 */
export function createRedisRateLimiter(options: RedisRateLimitOptions) {
  const { keyPrefix, windowSeconds, maxRequests, keyBy = 'userOrIp' } = options;
  if (!Number.isFinite(windowSeconds) || windowSeconds <= 0) {
    throw new Error(`Invalid rate-limit windowSeconds for ${keyPrefix}: ${windowSeconds}`);
  }

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const uid = (req as Request & { user?: { uid?: string } }).user?.uid;
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      const identity = keyBy === 'userOrIp' && uid ? `u:${uid}` : `ip:${ip}`;
      const nowMs = Date.now();
      const windowMs = windowSeconds * 1000;
      const bucket = Math.floor(nowMs / windowMs);
      const key = `rl:${keyPrefix}:${identity}:${bucket}`;

      const count = await redisService.incrWithExpire(key, windowSeconds + 5);
      const remaining = Math.max(0, maxRequests - count);

      res.setHeader('RateLimit-Limit', String(maxRequests));
      res.setHeader('RateLimit-Remaining', String(remaining));

      if (count > maxRequests) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil(((bucket + 1) * windowMs - nowMs) / 1000)
        );
        res.setHeader('Retry-After', String(retryAfterSeconds));
        res.status(429).json({
          success: false,
          message: 'Too many requests. Please wait a moment before trying again.',
          data: null,
        });
        return;
      }

      next();
    } catch {
      // Fail open on unexpected rate-limiter infrastructure errors rather than breaking legitimate traffic
      next();
    }
  };
}

export const tournamentReadLimiter = createRedisRateLimiter({
  keyPrefix: 'tourney:read',
  windowSeconds: 60,
  maxRequests: 60,
  keyBy: 'ip',
});

export const tournamentCreateLimiter = createRedisRateLimiter({
  keyPrefix: 'tourney:create',
  windowSeconds: 60,
  maxRequests: 5,
  keyBy: 'userOrIp',
});

export const tournamentRegisterLimiter = createRedisRateLimiter({
  keyPrefix: 'tourney:register',
  windowSeconds: 60,
  maxRequests: 10,
  keyBy: 'userOrIp',
});

export const tournamentMutationLimiter = createRedisRateLimiter({
  keyPrefix: 'tourney:mutate',
  windowSeconds: 60,
  maxRequests: 20,
  keyBy: 'userOrIp',
});

export const walletMutationLimiter = createRedisRateLimiter({
  keyPrefix: 'wallet:mutate',
  windowSeconds: 60,
  maxRequests: 10,
  keyBy: 'userOrIp',
});

export const walletLookupLimiter = createRedisRateLimiter({
  keyPrefix: 'wallet:lookup',
  windowSeconds: 60,
  maxRequests: 20,
  keyBy: 'userOrIp',
});

export const otpLimiter = createRedisRateLimiter({
  keyPrefix: 'auth:otp',
  windowSeconds: 300,
  maxRequests: 5,
  keyBy: 'userOrIp',
});
