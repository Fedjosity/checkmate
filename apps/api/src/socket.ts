import { Server as SocketIOServer, Socket } from 'socket.io';
import http from 'http';
import * as admin from 'firebase-admin';
import { env } from './config/env.config';
import { logger } from './utils/logger';
import { guestSessionService } from './services/guestSession.service';
import { startMatchmakingLoop, registerMatchmakingHandlers } from './socket/handlers/matchmaking.handler';
import { registerGameHandlers } from './socket/handlers/game.handler';

let io: SocketIOServer;
let connectedCount = 0;

export const initSocket = (server: http.Server) => {
  io = new SocketIOServer(server, {
    cors: {
      origin: env.CORS_ORIGIN,
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  // Authenticate every socket handshake before handlers run
  io.use(async (socket, next) => {
    try {
      const token =
        typeof socket.handshake.auth?.token === 'string'
          ? socket.handshake.auth.token
          : undefined;
      const guestId =
        typeof socket.handshake.auth?.guestId === 'string'
          ? socket.handshake.auth.guestId
          : undefined;

      if (token) {
        const decoded = await admin.auth().verifyIdToken(token);
        socket.data.uid = decoded.uid;
        socket.data.isGuest = false;
        return next();
      }

      if (guestId) {
        const guest = guestSessionService.getGuestSession(guestId);
        if (guest) {
          socket.data.uid = guest.guestId;
          socket.data.isGuest = true;
          return next();
        }
      }

      // Allow anonymous read-only sockets (e.g. demo board / presence count),
      // while all game/matchmaking mutations require a verified socket.data.uid.
      socket.data.uid = null;
      socket.data.isGuest = true;
      return next();
    } catch (err: unknown) {
      logger.warn('Rejected socket handshake with invalid auth token', {
        socketId: socket.id,
        error: err instanceof Error ? err.message : String(err),
      });
      return next(new Error('Unauthorized'));
    }
  });

  startMatchmakingLoop(io);

  io.on('connection', (socket: Socket) => {
    connectedCount++;
    const uid = socket.data.uid as string | null;
    if (uid && !socket.data.isGuest) {
      socket.join(uid);
    }

    logger.info('Socket connected', { socketId: socket.id, uid: uid ?? 'anon', total: connectedCount });

    registerMatchmakingHandlers(socket);
    registerGameHandlers(io, socket);

    socket.on('disconnect', () => {
      connectedCount = Math.max(0, connectedCount - 1);
      logger.info('Socket disconnected', { socketId: socket.id, total: connectedCount });
    });
  });

  return io;
};

export const getIO = () => {
  if (!io) {
    throw new Error('Socket.io not initialized');
  }
  return io;
};

/** Returns the number of currently connected socket clients (live presence count) */
export const getActiveCount = (): number => connectedCount;
