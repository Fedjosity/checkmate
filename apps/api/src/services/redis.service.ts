import Redis from 'ioredis';
import { env } from '../config/env.config';
import { logger } from '../utils/logger';

export interface LiveGameState {
  id: string;
  whiteUid: string;
  blackUid: string;
  fen: string;
  pgn: string;
  moves: string[];
  moveTimesMs?: number[];
  mode: string;
  isBot: boolean;
  botDifficulty?: string;
  timeControlId: string;
  timeControlCategory: string;
  baseTimeMs: number;
  incrementMs: number;
  isUnlimited: boolean;
  stakeAmountCrowns: number;
  whiteTimeRemainingMs: number;
  blackTimeRemainingMs: number;
  lastMoveTimestamp: number;
  status: 'waiting' | 'active' | 'completed';
  whiteConnected: boolean;
  blackConnected: boolean;
  drawOfferBy?: 'white' | 'black' | null;
  disconnectTimeoutAt?: number | null;
  createdAt: number;
}

// In-memory fallback for local dev when Redis server is offline (bounded to prevent memory leaks)
const MAX_MEMORY_STORE_ENTRIES = 10_000;
const memoryStore = new Map<string, { value: string; expiresAt?: number }>();

class RedisService {
  private client: Redis | null = null;
  private isConnected = false;

  constructor() {
    this.init();
  }

  private init() {
    const url = env.REDIS_URL || 'redis://127.0.0.1:6379';
    try {
      this.client = new Redis(url, {
        maxRetriesPerRequest: 2,
        retryStrategy(times) {
          if (times > 3) {
            return null; // Stop retrying, fallback to memory
          }
          return Math.min(times * 100, 1000);
        },
        lazyConnect: true,
      });

      this.client.connect().then(() => {
        this.isConnected = true;
        logger.info('✅ Connected to Redis successfully');
      }).catch((err) => {
        this.isConnected = false;
        logger.warn(`⚠️ Redis not available at ${url}. Falling back to in-memory store for local development. (${err.message})`);
      });

      this.client.on('error', (err) => {
        if (this.isConnected) {
          logger.error('Redis Client Error', err);
        }
        this.isConnected = false;
      });

      this.client.on('connect', () => {
        this.isConnected = true;
      });
    } catch (err: unknown) {
      this.isConnected = false;
      logger.warn('Failed to initialize Redis client, using in-memory store fallback.', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private enforceMemoryCap() {
    if (memoryStore.size < MAX_MEMORY_STORE_ENTRIES) return;
    const now = Date.now();
    memoryStore.forEach((item, k) => {
      if (item.expiresAt && item.expiresAt <= now) {
        memoryStore.delete(k);
      }
    });
    if (memoryStore.size >= MAX_MEMORY_STORE_ENTRIES) {
      const oldestKey = memoryStore.keys().next().value;
      if (oldestKey !== undefined) {
        memoryStore.delete(oldestKey);
      }
    }
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (this.isConnected && this.client) {
      try {
        if (ttlSeconds) {
          await this.client.set(key, value, 'EX', ttlSeconds);
        } else {
          await this.client.set(key, value);
        }
        return;
      } catch (err: unknown) {
        logger.debug('Redis SET fallback to memory', {
          key,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    this.enforceMemoryCap();
    const expiresAt = ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined;
    memoryStore.set(key, { value, expiresAt });
  }

  async get(key: string): Promise<string | null> {
    if (this.isConnected && this.client) {
      try {
        return await this.client.get(key);
      } catch (err: unknown) {
        logger.debug('Redis GET fallback to memory', {
          key,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const item = memoryStore.get(key);
    if (!item) return null;
    if (item.expiresAt && item.expiresAt <= Date.now()) {
      memoryStore.delete(key);
      return null;
    }
    return item.value;
  }

  async del(key: string): Promise<void> {
    if (this.isConnected && this.client) {
      try {
        await this.client.del(key);
        return;
      } catch (err: unknown) {
        logger.debug('Redis DEL fallback to memory', {
          key,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    memoryStore.delete(key);
  }

  /**
   * Atomically increments a counter key with a fixed-window TTL.
   * Uses a Redis transaction (INCR + EXPIRE NX) so keys cannot be stranded without TTL.
   */
  async incrWithExpire(key: string, ttlSeconds: number): Promise<number> {
    if (this.isConnected && this.client) {
      try {
        if (ttlSeconds > 0) {
          const results = await this.client
            .multi()
            .incr(key)
            .expire(key, ttlSeconds, 'NX')
            .exec();
          const count = results?.[0]?.[1];
          if (typeof count === 'number') {
            return count;
          }
        } else {
          return await this.client.incr(key);
        }
      } catch (err: unknown) {
        logger.debug('Redis INCR fallback to memory', {
          key,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const now = Date.now();
    const existing = memoryStore.get(key);
    if (!existing || (existing.expiresAt && existing.expiresAt <= now)) {
      this.enforceMemoryCap();
      const expiresAt = ttlSeconds > 0 ? now + ttlSeconds * 1000 : undefined;
      memoryStore.set(key, { value: '1', expiresAt });
      return 1;
    }

    const next = (parseInt(existing.value, 10) || 0) + 1;
    memoryStore.set(key, { value: String(next), expiresAt: existing.expiresAt });
    return next;
  }

  // --- Live Game Helpers ---
  private gameKey(gameId: string): string {
    return `game:live:${gameId}`;
  }

  async saveGameState(gameId: string, state: LiveGameState, ttlSeconds: number = 86400): Promise<void> {
    const serialized = JSON.stringify(state);
    await this.set(this.gameKey(gameId), serialized, ttlSeconds);
  }

  async getGameState(gameId: string): Promise<LiveGameState | null> {
    const data = await this.get(this.gameKey(gameId));
    if (!data) return null;
    try {
      return JSON.parse(data) as LiveGameState;
    } catch {
      return null;
    }
  }

  async deleteGameState(gameId: string): Promise<void> {
    await this.del(this.gameKey(gameId));
  }
}

export const redisService = new RedisService();
