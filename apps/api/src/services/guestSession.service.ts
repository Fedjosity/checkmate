import crypto from 'crypto';
import { env } from '../config/env.config';

const GUEST_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_GUEST_SESSIONS = 10_000;
const GUEST_ID_PATTERN = /^guest_[a-f0-9]{16}$/;

export interface GuestSession {
  guestId: string;
  displayName: string;
  elo: number;
  createdAt: Date;
  expiresAt: Date;
}

const guestSessions = new Map<string, GuestSession>();

function evictOldestIfNeeded(): void {
  if (guestSessions.size < MAX_GUEST_SESSIONS) return;
  const oldestKey = guestSessions.keys().next().value;
  if (oldestKey) {
    guestSessions.delete(oldestKey);
  }
}

export function createGuestSession(): GuestSession {
  evictOldestIfNeeded();
  const guestId = 'guest_' + crypto.randomBytes(8).toString('hex');
  const displayName = 'Guest ' + crypto.randomInt(1000, 10000);

  const session: GuestSession = {
    guestId,
    displayName,
    elo: 1200,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + GUEST_SESSION_TTL_MS),
  };

  guestSessions.set(guestId, session);
  return session;
}

export function getGuestSession(guestId: string): GuestSession | null {
  if (!guestId || typeof guestId !== 'string' || !GUEST_ID_PATTERN.test(guestId)) {
    return null;
  }

  let session = guestSessions.get(guestId);

  // Auto-restore only in non-production dev so attackers cannot forge/evict sessions in prod
  if (!session && env.NODE_ENV !== 'production') {
    evictOldestIfNeeded();
    session = {
      guestId,
      displayName: 'Guest ' + guestId.slice(-4),
      elo: 1200,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + GUEST_SESSION_TTL_MS),
    };
    guestSessions.set(guestId, session);
  }

  if (!session) return null;

  if (session.expiresAt < new Date()) {
    guestSessions.delete(guestId);
    return null;
  }

  return session;
}

export function getGuestSessionCount(): number {
  return guestSessions.size;
}

// Cleanup expired sessions every hour (unref so it doesn't keep test runners alive)
const cleanupTimer = setInterval(() => {
  const now = new Date();
  guestSessions.forEach((session, id) => {
    if (session.expiresAt < now) {
      guestSessions.delete(id);
    }
  });
}, 60 * 60 * 1000);
cleanupTimer.unref();

export const guestSessionService = {
  createGuestSession,
  getGuestSession,
  getGuestSessionCount,
};
