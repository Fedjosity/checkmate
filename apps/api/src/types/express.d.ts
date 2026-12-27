import type { DecodedIdToken } from 'firebase-admin/auth';
import type { GuestSession } from '../services/guestSession.service';

declare global {
  namespace Express {
    interface Request {
      user?: DecodedIdToken;
      guestUser?: GuestSession;
      isGuest?: boolean;
      rawBody?: Buffer;
      validatedQuery?: unknown;
    }
  }
}

export {};
