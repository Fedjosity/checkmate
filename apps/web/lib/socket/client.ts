import { io, Socket } from 'socket.io-client';
import { getFirebaseToken } from '../firebase/auth';

let socket: Socket | null = null;

function readStoredGuestId(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem('checkmate_guest');
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { guestId?: string; expiresAt?: string };
    if (parsed.guestId && (!parsed.expiresAt || new Date(parsed.expiresAt) > new Date())) {
      return parsed.guestId;
    }
  } catch {
    // Ignore malformed localStorage entries
  }
  return undefined;
}

export const getSocket = (): Socket => {
  if (!socket) {
    socket = io(process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000', {
      autoConnect: true,
      withCredentials: true,
      auth: (cb) => {
        getFirebaseToken()
          .then((token) => {
            if (token) {
              cb({ token });
            } else {
              const guestId = readStoredGuestId();
              cb(guestId ? { guestId } : {});
            }
          })
          .catch(() => {
            const guestId = readStoredGuestId();
            cb(guestId ? { guestId } : {});
          });
      },
    });
  }
  return socket;
};

/**
 * Re-authenticates the existing socket connection after login, logout, or guest creation.
 */
export const refreshSocketAuth = (): void => {
  if (!socket) return;
  socket.disconnect();
  socket.connect();
};
