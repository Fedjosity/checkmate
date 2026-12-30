import { Request, Response } from 'express';
import * as admin from 'firebase-admin';
import { db } from '../config/firebase.config';
import { getActiveCount } from '../socket';
import { redisService } from '../services/redis.service';
import { logger } from '../utils/logger';
import { success, error } from '../utils/response';
import type { LeaderboardEntry } from '@checkmate/shared-types';

type TimeControl = 'blitz' | 'rapid' | 'bullet' | 'classic';
const VALID_TIME_CONTROLS: readonly TimeControl[] = ['blitz', 'rapid', 'bullet', 'classic'];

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

function cacheTtlWithJitter(baseSeconds = 30, jitterSeconds = 15): number {
  return baseSeconds + Math.floor(Math.random() * jitterSeconds);
}

function getRpValue(elo: Record<string, unknown> | undefined, tc: TimeControl): number {
  const rpKey = `${tc}RP`;
  const rp = elo?.[rpKey];
  if (typeof rp === 'number') return rp;
  const rating = elo?.[tc];
  return typeof rating === 'number' ? rating : 1200;
}

export const leaderboardController = {
  async getLeaderboard(req: Request, res: Response): Promise<void> {
    try {
      const limit = Math.min(Math.max(1, parseInt(String(req.query.limit ?? ''), 10) || 20), 100);
      const rawTc = String(req.query.timeControl ?? 'blitz') as TimeControl;
      const tc: TimeControl = VALID_TIME_CONTROLS.includes(rawTc) ? rawTc : 'blitz';
      const country = String(req.query.country ?? '').trim().slice(0, 64);

      const cacheKey = `leaderboard:${tc}:${country || 'all'}:${limit}`;
      let players: LeaderboardEntry[] | null = null;

      const cached = await redisService.get(cacheKey);
      if (cached) {
        try {
          players = JSON.parse(cached) as LeaderboardEntry[];
        } catch {
          players = null;
        }
      }

      if (!players) {
        let snapshot: admin.firestore.QuerySnapshot;
        let usedFallback = false;

        if (country) {
          try {
            snapshot = await db
              .collection('users')
              .where('country', '==', country)
              .orderBy(`elo.${tc}RP`, 'desc')
              .select('displayName', 'avatarUrl', 'country', 'bio', 'elo', 'peakElo', 'stats')
              .limit(limit)
              .get();
          } catch (queryErr: unknown) {
            const msg = queryErr instanceof Error ? queryErr.message : String(queryErr);
            if (!msg.includes('FAILED_PRECONDITION')) throw queryErr;
            usedFallback = true;
            logger.warn('Country leaderboard composite index missing; using bounded fallback', {
              country,
              tc,
            });
            snapshot = await db
              .collection('users')
              .where('country', '==', country)
              .select('displayName', 'avatarUrl', 'country', 'bio', 'elo', 'peakElo', 'stats')
              .limit(limit * 2)
              .get();
          }
        } else {
          snapshot = await db
            .collection('users')
            .orderBy(`elo.${tc}RP`, 'desc')
            .select('displayName', 'avatarUrl', 'country', 'bio', 'elo', 'peakElo', 'stats')
            .limit(limit)
            .get();
        }

        const rawPlayers = snapshot.docs.map((doc) => {
          const data = doc.data();
          return {
            uid: doc.id,
            displayName: String(data.displayName ?? 'Unknown'),
            avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
            country: String(data.country ?? ''),
            bio: String(data.bio ?? ''),
            elo: data.elo ?? DEFAULT_ELO,
            peakElo: data.peakElo,
            stats: data.stats,
          };
        });

        rawPlayers.sort((a, b) => getRpValue(b.elo, tc) - getRpValue(a.elo, tc));

        players = rawPlayers.slice(0, limit).map((p, idx) => ({
          ...p,
          rank: idx + 1,
        }));

        if (!usedFallback) {
          await redisService
            .set(cacheKey, JSON.stringify(players), cacheTtlWithJitter(30, 15))
            .catch((cacheErr: unknown) =>
              logger.warn('Failed to cache leaderboard', {
                error: cacheErr instanceof Error ? cacheErr.message : String(cacheErr),
              })
            );
        }
      }

      // Compute caller's rank cheaply: check cached page first, otherwise 1 count() aggregation
      let myRank: number | null = null;
      const uid = req.user?.uid;
      if (uid) {
        const inPage = players.find((p) => p.uid === uid);
        if (inPage) {
          myRank = inPage.rank;
        } else {
          const myDoc = await db.collection('users').doc(uid).get();
          if (myDoc.exists) {
            const myData = myDoc.data()!;
            if (!country || myData.country === country) {
              const myRp = getRpValue(myData.elo as Record<string, unknown> | undefined, tc);
              let rankQuery: admin.firestore.Query = db.collection('users');
              if (country) {
                rankQuery = rankQuery.where('country', '==', country);
              }
              const higherCountSnap = await rankQuery
                .where(`elo.${tc}RP`, '>', myRp)
                .count()
                .get();
              myRank = higherCountSnap.data().count + 1;
            }
          }
        }
      }

      res.json(success({ players, myRank, total: players.length, timeControl: tc, country }));
    } catch (err: unknown) {
      logger.error('GetLeaderboard error', {
        error: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json(error('Failed to fetch leaderboard'));
    }
  },

  async getStats(_req: Request, res: Response): Promise<void> {
    try {
      const activePlayers = getActiveCount();
      const cacheKey = 'leaderboard:stats:gamesPlayed';
      let gamesPlayed: number | null = null;

      const cached = await redisService.get(cacheKey);
      if (cached) {
        const parsed = Number(cached);
        if (Number.isFinite(parsed)) gamesPlayed = parsed;
      }

      if (gamesPlayed === null) {
        const gamesSnap = await db
          .collection('games')
          .where('status', '==', 'completed')
          .count()
          .get();
        gamesPlayed = gamesSnap.data().count || 120;
        await redisService
          .set(cacheKey, String(gamesPlayed), cacheTtlWithJitter(30, 15))
          .catch((cacheErr: unknown) =>
            logger.warn('Failed to cache leaderboard stats', {
              error: cacheErr instanceof Error ? cacheErr.message : String(cacheErr),
            })
          );
      }

      const totalPaidOutCents = 350000;

      res.json(success({ gamesPlayed, totalPaidOutCents, activePlayers }));
    } catch (err: unknown) {
      logger.error('GetStats error', {
        error: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json(error('Failed to fetch platform stats'));
    }
  },
};
