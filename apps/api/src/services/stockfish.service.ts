import { spawn, ChildProcess } from 'child_process';
import { logger } from '../utils/logger';
import { AppError } from '../utils/errors';

const MAX_STOCKFISH_INSTANCES = 50;
const INIT_TIMEOUT_MS = 10_000;
const MOVE_TIMEOUT_MS = 30_000;
const IDLE_TTL_MS = 15 * 60 * 1000; // 15 minutes idle reaper

interface StockfishInstance {
  process: ChildProcess;
  gameId: string;
  depth: number;
  busy: boolean;
  lastActivityAt: number;
}

const instances = new Map<string, StockfishInstance>();

// Reap orphaned/idle Stockfish processes so abandoned bot games cannot exhaust capacity
const idleReaper = setInterval(() => {
  const cutoff = Date.now() - IDLE_TTL_MS;
  instances.forEach((inst, gameId) => {
    if (!inst.busy && inst.lastActivityAt < cutoff) {
      logger.info('Reaping idle Stockfish instance', { gameId });
      destroyInstance(gameId);
    }
  });
}, 60_000);
idleReaper.unref();

const DIFFICULTY_DEPTH: Record<string, number> = {
  novice: 1,
  casual: 5,
  intermediate: 10,
  advanced: 15,
  grandmaster: 20,
};

const DIFFICULTY_DELAY: Record<string, [number, number]> = {
  novice: [800, 1200],
  casual: [600, 900],
  intermediate: [400, 700],
  advanced: [200, 500],
  grandmaster: [100, 300],
};

function getRandomDelay(difficulty: string): number {
  const [min, max] = DIFFICULTY_DELAY[difficulty] ?? [400, 700];
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function waitForToken(
  proc: ChildProcess,
  token: string,
  timeoutMs: number,
  label: string
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    let outputBuffer = '';

    const cleanup = () => {
      clearTimeout(timeout);
      proc.stdout?.removeListener('data', onData);
      proc.removeListener('exit', onExit);
      proc.removeListener('error', onError);
    };

    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error(`Stockfish ${label} timeout`));
    }, timeoutMs);

    const onExit = (code: number | null) => {
      cleanup();
      reject(new Error(`Stockfish exited prematurely during ${label} (code ${code})`));
    };

    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };

    const onData = (data: Buffer) => {
      outputBuffer += data.toString();
      if (outputBuffer.includes(token)) {
        cleanup();
        resolve(outputBuffer);
      }
    };

    proc.stdout?.on('data', onData);
    proc.once('exit', onExit);
    proc.once('error', onError);
  });
}

export async function createInstance(gameId: string, difficulty: string): Promise<void> {
  // Clean up any existing instance for this game to avoid orphaned processes
  if (instances.has(gameId)) {
    destroyInstance(gameId);
  }

  if (instances.size >= MAX_STOCKFISH_INSTANCES) {
    throw new AppError('Bot capacity reached. Please try again shortly.', 503);
  }

  const depth = DIFFICULTY_DEPTH[difficulty] ?? 5;

  let stockfishPath: string;
  try {
    stockfishPath = process.env.STOCKFISH_PATH || require.resolve('stockfish/bin/stockfish-18-single.js');
  } catch {
    try {
      stockfishPath = require.resolve('stockfish/bin/stockfish-18-asm.js');
    } catch {
      stockfishPath = './node_modules/stockfish/bin/stockfish-18-single.js';
    }
  }

  const proc = spawn('node', [stockfishPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const instance: StockfishInstance = {
    process: proc,
    gameId,
    depth,
    busy: false,
    lastActivityAt: Date.now(),
  };

  instances.set(gameId, instance);
  proc.stderr?.resume(); // Prevent stderr buffer deadlock
  proc.stdin?.on('error', (err) => {
    logger.warn('Stockfish stdin error', { gameId, error: err.message });
  });
  proc.on('error', (err) => {
    logger.error('Stockfish process error', { gameId, error: err.message });
    if (instances.get(gameId) === instance) {
      instances.delete(gameId);
    }
  });
  proc.once('exit', () => {
    if (instances.get(gameId) === instance) {
      instances.delete(gameId);
    }
  });

  try {
    const uciReady = waitForToken(proc, 'uciok', INIT_TIMEOUT_MS, 'init');
    proc.stdin?.write('uci\n');
    await uciReady;

    const readyOk = waitForToken(proc, 'readyok', INIT_TIMEOUT_MS, 'isready');
    proc.stdin?.write('isready\n');
    await readyOk;
  } catch (err) {
    destroyInstance(gameId);
    throw err;
  }

  logger.info('Stockfish instance created', { gameId, difficulty, depth });
}

export async function getBestMove(gameId: string, fen: string): Promise<string> {
  const instance = instances.get(gameId);
  if (!instance) {
    throw new Error(`No bot instance for game ${gameId}`);
  }
  if (instance.busy) {
    throw new Error(`Bot instance for game ${gameId} is already calculating`);
  }

  const difficulty =
    Object.keys(DIFFICULTY_DEPTH).find((k) => DIFFICULTY_DEPTH[k] === instance.depth) ?? 'casual';

  instance.busy = true;
  instance.lastActivityAt = Date.now();
  let move = '';
  try {
    const outputPromise = waitForToken(instance.process, 'bestmove', MOVE_TIMEOUT_MS, 'move');
    instance.process.stdin?.write(`position fen ${fen}\n`);
    instance.process.stdin?.write(`go depth ${instance.depth}\n`);
    const output = await outputPromise;

    const bestMoveLine = output
      .split('\n')
      .find((line) => line.startsWith('bestmove'));
    const parts = bestMoveLine?.trim().split(/\s+/);
    move = parts?.[1] ?? '';
    if (!move || move === '(none)') {
      throw new Error('Stockfish returned no legal move');
    }
  } finally {
    instance.busy = false;
    instance.lastActivityAt = Date.now();
  }

  const delay = getRandomDelay(difficulty);
  await new Promise<void>((r) => setTimeout(r, delay));

  return move;
}

export function destroyInstance(gameId: string): void {
  const instance = instances.get(gameId);
  if (!instance) return;

  try {
    instance.process.stdin?.write('quit\n');
    instance.process.kill();
    const forceKill = setTimeout(() => {
      if (!instance.process.killed) {
        instance.process.kill('SIGKILL');
      }
    }, 2000);
    forceKill.unref();
  } catch {
    // Process may already be dead
  }

  instances.delete(gameId);
  logger.info('Stockfish instance destroyed', { gameId });
}

export function hasInstance(gameId: string): boolean {
  return instances.has(gameId);
}

export function destroyAll(): void {
  instances.forEach((_val, gameId) => {
    destroyInstance(gameId);
  });
}

export const stockfishService = {
  createInstance,
  getBestMove,
  destroyInstance,
  destroyAll,
  hasInstance,
};
