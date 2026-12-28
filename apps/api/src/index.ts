import http from 'http';
import { app } from './app';
import { env } from './config/env.config';
import { initSocket } from './socket';
import { logger } from './utils/logger';

const server = http.createServer(app);

// Initialize Socket.io
initSocket(server);

const PORT = env.PORT || 4000;

server.listen(PORT, () => {
  logger.info('CheckMate API server started', { port: PORT, env: env.NODE_ENV });
});
