import { Request, Response } from 'express';
import { db, bucket } from '../config/firebase.config';
import { logger } from '../utils/logger';
import { success, error } from '../utils/response';
import { updateProfileSchema } from '../schemas/user.schema';
import type { PublicUser, GameArchiveEntry, HeadToHeadStats } from '@checkmate/shared-types';

function detectImageSignature(
  buf: Buffer
): { extension: string; contentType: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { extension: 'jpg', contentType: 'image/jpeg' };
  }
  if (
    buf.length >= 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { extension: 'png', contentType: 'image/png' };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { extension: 'webp', contentType: 'image/webp' };
  }
  return null;
}

const MAX_HEAD_TO_HEAD_QUERY = 100;

export const userController = {
  // ─── GET /v1/users/:uid ─────────────────────────────────────
  async getPublicProfile(req: Request, res: Response): Promise<void> {
    try {
      const uid = String(req.params.uid || '').trim();
      if (!uid) {
        res.status(400).json(error('User ID is required'));
        return;
      }

      const doc = await db.collection('users').doc(uid).get();
      if (!doc.exists) {
        res.status(404).json(error('User not found'));
        return;
      }

      const data = doc.data()!;
      const publicProfile: PublicUser = {
        uid,
        displayName: data.displayName || 'Player',
        avatarUrl: data.avatarUrl || null,
        country: data.country || '',
        bio: data.bio || '',
        elo: data.elo || {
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
        },
        peakElo: data.peakElo || {
          blitz: data.elo?.blitz || 1200,
          rapid: data.elo?.rapid || 1200,
          bullet: data.elo?.bullet || 1200,
          classic: data.elo?.classic || 1200,
        },
        stats: data.stats || {
          wins: 0,
          losses: 0,
          draws: 0,
          winStreak: data.elo?.blitzStreak || 0,
          bestWinStreak: data.elo?.blitzStreak || 0,
          totalCrownsWon: 0,
        },
        createdAt: data.createdAt || new Date().toISOString(),
      };

      res.json(success({ user: publicProfile }));
    } catch (err: unknown) {
      logger.error('GetPublicProfile error', {
        error: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json(error('Failed to fetch profile'));
    }
  },

  // ─── PATCH /v1/users/me ─────────────────────────────────────
  async updateProfile(req: Request, res: Response): Promise<void> {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json(error('Unauthorized'));
        return;
      }

      const parsed = updateProfileSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json(error(parsed.error.issues[0]?.message || 'Invalid profile fields'));
        return;
      }

      const { displayName, country, bio, avatarUrl } = parsed.data;
      const file = req.file;

      const updates: Record<string, string | null> = {};
      if (displayName !== undefined) updates.displayName = displayName;
      if (country !== undefined) updates.country = country;
      if (bio !== undefined) updates.bio = bio;
      if (avatarUrl !== undefined) updates.avatarUrl = avatarUrl || null;

      if (file) {
        const verifiedImage = detectImageSignature(file.buffer);
        if (!verifiedImage) {
          res.status(400).json(error('Uploaded file is not a valid JPEG, PNG, or WebP image'));
          return;
        }
        const fileName = `avatars/${uid}/${Date.now()}_avatar.${verifiedImage.extension}`;
        const fileUpload = bucket.file(fileName);

        await fileUpload.save(file.buffer, {
          metadata: {
            contentType: verifiedImage.contentType,
          },
        });

        await fileUpload.makePublic();
        updates.avatarUrl = `https://storage.googleapis.com/${bucket.name}/${fileName}`;
      }

      if (Object.keys(updates).length === 0) {
        res.status(400).json(error('No fields to update'));
        return;
      }

      await db.collection('users').doc(uid).update(updates);

      const updatedDoc = await db.collection('users').doc(uid).get();
      const userData: Record<string, unknown> = { ...(updatedDoc.data() ?? {}) };

      if (!userData.kycStatus) userData.kycStatus = 'unverified';
      if (!userData.wallet) {
        userData.wallet = { availableBalance: 0, stakedBalance: 0, bonusBalance: 0, currency: 'USD' };
      }
      if (!userData.elo) {
        userData.elo = { blitz: 1200, rapid: 1200, bullet: 1200, classic: 1200, gamesPlayed: 0 };
      }

      res.json(success({ user: { uid, ...userData } }, 'Profile updated'));
    } catch (err: unknown) {
      logger.error('UpdateProfile error', {
        error: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json(error('Failed to update profile'));
    }
  },

  // ─── GET /v1/users/:uid/games ───────────────────────────────
  async getUserGameHistory(req: Request, res: Response): Promise<void> {
    try {
      const uid = String(req.params.uid || '').trim();
      if (!uid) {
        res.status(400).json(error('User ID is required'));
        return;
      }
      const limit = Math.min(Math.max(1, parseInt(String(req.query.limit ?? ''), 10) || 10), 50);

      const [whiteGames, blackGames] = await Promise.all([
        db
          .collection('games')
          .where('whiteUid', '==', uid)
          .where('status', '==', 'completed')
          .limit(limit)
          .get(),
        db
          .collection('games')
          .where('blackUid', '==', uid)
          .where('status', '==', 'completed')
          .limit(limit)
          .get(),
      ]);

      const allDocs = [...whiteGames.docs, ...blackGames.docs];

      const opponentUids = new Set<string>();
      allDocs.forEach((doc) => {
        const data = doc.data();
        const oppUid = data.whiteUid === uid ? data.blackUid : data.whiteUid;
        if (typeof oppUid === 'string' && !oppUid.startsWith('bot') && !oppUid.startsWith('guest_')) {
          opponentUids.add(oppUid);
        }
      });

      const userDocsMap = new Map<string, FirebaseFirestore.DocumentData>();
      if (opponentUids.size > 0) {
        const opponentRefs = Array.from(opponentUids).map((id) => db.collection('users').doc(id));
        const snapshots = await db.getAll(...opponentRefs, {
          fieldMask: ['displayName', 'avatarUrl', 'country', 'elo'],
        });
        snapshots.forEach((snap) => {
          if (snap.exists && snap.data()) userDocsMap.set(snap.id, snap.data()!);
        });
      }

      const games: GameArchiveEntry[] = allDocs.map((doc) => {
        const data = doc.data();
        const isWhite = data.whiteUid === uid;
        const opponentUid = String(isWhite ? data.blackUid : data.whiteUid);
        const isOpponentBot = opponentUid === 'bot' || Boolean(data.isBot);
        const opponentData = userDocsMap.get(opponentUid);

        let userResult: 'win' | 'loss' | 'draw' = 'draw';
        if (data.result === 'draw') {
          userResult = 'draw';
        } else if ((data.result === 'white' && isWhite) || (data.result === 'black' && !isWhite)) {
          userResult = 'win';
        } else {
          userResult = 'loss';
        }

        const stake = Number(data.stakeAmountCrowns || 0);
        let netCrownsWon = 0;
        if (userResult === 'win') {
          netCrownsWon = stake;
        } else if (userResult === 'loss') {
          netCrownsWon = -stake;
        }

        const category = String(data.timeControlCategory || 'blitz');
        const opponentElo = isOpponentBot
          ? data.botDifficulty === 'master'
            ? 2200
            : data.botDifficulty === 'advanced'
              ? 1700
              : 1200
          : (opponentData?.elo?.[category] ?? 1200);

        return {
          id: doc.id,
          opponent: {
            uid: opponentUid,
            displayName: isOpponentBot
              ? `Stockfish Bot (${data.botDifficulty || 'casual'})`
              : opponentData?.displayName || (opponentUid.startsWith('guest_') ? 'Guest' : 'Player'),
            avatarUrl: isOpponentBot ? null : opponentData?.avatarUrl || null,
            country: opponentData?.country || '',
            elo: opponentElo,
          },
          userColor: isWhite ? 'white' : 'black',
          result: userResult,
          resultReason: data.resultReason || 'resignation',
          timeControlCategory: category,
          timeControlId: data.timeControlId || 'blitz_3_0',
          stakeAmountCrowns: stake,
          netCrownsWon,
          movesCount: Array.isArray(data.moves) ? data.moves.length : 0,
          pgn: data.pgn || '',
          fen: data.fen || '',
          completedAt: data.completedAt || new Date().toISOString(),
        };
      });

      games.sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime());
      const paginatedGames = games.slice(0, limit);

      res.json(success({ games: paginatedGames, total: paginatedGames.length }));
    } catch (err: unknown) {
      logger.error('GetUserGameHistory error', {
        error: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json(error('Failed to fetch game history'));
    }
  },

  // ─── GET /v1/users/:uid/head-to-head ────────────────────────
  async getHeadToHead(req: Request, res: Response): Promise<void> {
    try {
      const uid = String(req.params.uid || '').trim();
      const callerUid = req.user?.uid || (typeof req.query.callerUid === 'string' ? req.query.callerUid.trim() : '');

      if (!uid || !callerUid) {
        res.status(400).json(error('Caller UID required for head-to-head comparison'));
        return;
      }

      const [whiteGames, blackGames] = await Promise.all([
        db
          .collection('games')
          .where('whiteUid', '==', callerUid)
          .where('blackUid', '==', uid)
          .where('status', '==', 'completed')
          .limit(MAX_HEAD_TO_HEAD_QUERY)
          .get(),
        db
          .collection('games')
          .where('whiteUid', '==', uid)
          .where('blackUid', '==', callerUid)
          .where('status', '==', 'completed')
          .limit(MAX_HEAD_TO_HEAD_QUERY)
          .get(),
      ]);

      const allMatches = [...whiteGames.docs, ...blackGames.docs];
      let userWins = 0;
      let opponentWins = 0;
      let draws = 0;

      allMatches.forEach((doc) => {
        const data = doc.data();
        const isCallerWhite = data.whiteUid === callerUid;
        if (data.result === 'draw') {
          draws++;
        } else if ((data.result === 'white' && isCallerWhite) || (data.result === 'black' && !isCallerWhite)) {
          userWins++;
        } else {
          opponentWins++;
        }
      });

      const stats: HeadToHeadStats = {
        totalGames: allMatches.length,
        userWins,
        opponentWins,
        draws,
        userScore: userWins + draws * 0.5,
        opponentScore: opponentWins + draws * 0.5,
      };

      res.json(success({ stats }));
    } catch (err: unknown) {
      logger.error('GetHeadToHead error', {
        error: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json(error('Failed to fetch head-to-head stats'));
    }
  },
};
