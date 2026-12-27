import { create } from 'zustand';
import { getSocket } from '@/lib/socket/client';
import { Chess } from 'chess.js';
import {
  playMoveSound,
  playCaptureSound,
  playCheckSound,
  playGameStartSound,
  playGameEndSound,
} from '@/lib/sounds';

export interface EloChangeSummary {
  winner?: { newElo: number; newRP: number; rpChange: number };
  loser?: { newElo: number; newRP: number; rpChange: number };
}

interface ConfirmedBoardSnapshot {
  fen: string;
  pgn: string;
  lastMove: { from: string; to: string } | null;
}

interface GameStartPayload {
  fen: string;
  pgn?: string;
  moves?: string[];
  whiteTimeRemainingMs?: number;
  blackTimeRemainingMs?: number;
}

interface GameMovePayload {
  fen: string;
  pgn: string;
  whiteTimeRemainingMs: number;
  blackTimeRemainingMs: number;
}

interface ClockSyncPayload {
  whiteTimeRemainingMs: number;
  blackTimeRemainingMs: number;
}

interface GameOverPayload {
  result?: 'white' | 'black' | 'draw';
  winner?: 'white' | 'black' | 'draw';
  reason?: string;
  payout?: number;
  eloChanges?: EloChangeSummary | null;
}

interface GameState {
  gameId: string | null;
  fen: string;
  pgn: string;
  whiteTimeRemainingMs: number;
  blackTimeRemainingMs: number;
  status: 'connecting' | 'waiting' | 'active' | 'completed' | 'error';
  result: 'white' | 'black' | 'draw' | null;
  resultReason: string | null;
  payout: number;
  eloChanges: EloChangeSummary | null;
  error: string | null;
  lastMove: { from: string; to: string } | null;
  lastConfirmedState: ConfirmedBoardSnapshot | null;

  joinGame: (gameId: string, uid?: string) => void;
  leaveGame: () => void;
  makeMove: (move: string, uid?: string) => void;
  resign: (uid?: string) => void;
  offerDraw: (uid?: string) => void;
  respondDraw: (uid: string, accept: boolean) => void;
  _setFen: (fen: string, pgn?: string) => void;
}

let detachGameListeners: (() => void) | null = null;

export const useGameStore = create<GameState>((set, get) => ({
  gameId: null,
  fen: 'start',
  pgn: '',
  whiteTimeRemainingMs: 0,
  blackTimeRemainingMs: 0,
  status: 'connecting',
  result: null,
  resultReason: null,
  payout: 0,
  eloChanges: null,
  error: null,
  lastMove: null,
  lastConfirmedState: null,

  joinGame: (gameId: string) => {
    const socket = getSocket();

    // Unbind only this store's previous handlers so unrelated socket listeners stay intact
    detachGameListeners?.();
    detachGameListeners = null;

    set({
      gameId,
      fen: 'start',
      pgn: '',
      lastMove: null,
      lastConfirmedState: null,
      status: 'connecting',
      error: null,
      result: null,
      resultReason: null,
      payout: 0,
      eloChanges: null,
    });

    const onWaiting = () => {
      set({ status: 'waiting' });
    };

    const onStart = (data: GameStartPayload) => {
      playGameStartSound();
      const confirmedPgn = data.pgn ?? '';
      set((prev) => ({
        status: 'active',
        fen: data.fen,
        pgn: confirmedPgn || prev.pgn,
        whiteTimeRemainingMs: data.whiteTimeRemainingMs ?? prev.whiteTimeRemainingMs,
        blackTimeRemainingMs: data.blackTimeRemainingMs ?? prev.blackTimeRemainingMs,
        lastConfirmedState: {
          fen: data.fen,
          pgn: confirmedPgn || prev.pgn,
          lastMove: prev.lastMove,
        },
        error: null,
      }));
    };

    const onMove = (data: GameMovePayload) => {
      const alreadyAppliedOptimistically = data.fen === get().fen;
      let lastMove: { from: string; to: string } | null = null;

      try {
        const chess = new Chess();
        chess.loadPgn(data.pgn);
        const history = chess.history({ verbose: true });
        if (history.length > 0) {
          const last = history[history.length - 1];
          lastMove = { from: last.from, to: last.to };

          if (!alreadyAppliedOptimistically) {
            if (chess.isCheck() || chess.isCheckmate()) {
              playCheckSound();
            } else if (last.captured) {
              playCaptureSound();
            } else {
              playMoveSound();
            }
          }
        }
      } catch {
        // Ignore PGN sound parse edge cases
      }

      set({
        fen: data.fen,
        pgn: data.pgn,
        whiteTimeRemainingMs: data.whiteTimeRemainingMs,
        blackTimeRemainingMs: data.blackTimeRemainingMs,
        lastMove,
        lastConfirmedState: { fen: data.fen, pgn: data.pgn, lastMove },
        error: null,
      });
    };

    const onMoveError = (data: { error?: string }) => {
      const confirmed = get().lastConfirmedState;
      if (confirmed) {
        set({
          fen: confirmed.fen,
          pgn: confirmed.pgn,
          lastMove: confirmed.lastMove,
          error: data?.error || 'Move rejected by server',
        });
      } else {
        set({ error: data?.error || 'Move rejected by server' });
      }
    };

    const onClockSync = (data: ClockSyncPayload) => {
      set({
        whiteTimeRemainingMs: data.whiteTimeRemainingMs,
        blackTimeRemainingMs: data.blackTimeRemainingMs,
      });
    };

    const onOver = (data: GameOverPayload) => {
      playGameEndSound();
      set({
        status: 'completed',
        result: data.result ?? data.winner ?? null,
        resultReason: data.reason || 'agreed',
        payout: data.payout || 0,
        eloChanges: data.eloChanges || null,
      });
    };

    const onError = (data: { message?: string }) => {
      set({ status: 'error', error: data?.message || 'Connection error' });
    };

    socket.on('game:waiting', onWaiting);
    socket.on('game:start', onStart);
    socket.on('game:move', onMove);
    socket.on('game:move_error', onMoveError);
    socket.on('game:clock_sync', onClockSync);
    socket.on('game:over', onOver);
    socket.on('error', onError);

    detachGameListeners = () => {
      socket.off('game:waiting', onWaiting);
      socket.off('game:start', onStart);
      socket.off('game:move', onMove);
      socket.off('game:move_error', onMoveError);
      socket.off('game:clock_sync', onClockSync);
      socket.off('game:over', onOver);
      socket.off('error', onError);
    };

    socket.emit('game:join', { gameId });
  },

  leaveGame: () => {
    detachGameListeners?.();
    detachGameListeners = null;
    set({
      gameId: null,
      fen: 'start',
      pgn: '',
      whiteTimeRemainingMs: 0,
      blackTimeRemainingMs: 0,
      status: 'connecting',
      result: null,
      resultReason: null,
      payout: 0,
      eloChanges: null,
      error: null,
      lastMove: null,
      lastConfirmedState: null,
    });
  },

  makeMove: (move: string) => {
    const { gameId, fen, pgn, lastMove, lastConfirmedState } = get();
    if (!gameId) return;

    const chess = new Chess();
    try {
      if (pgn) {
        chess.loadPgn(pgn);
      } else if (fen && fen !== 'start') {
        chess.load(fen);
      }
      const expectedPly = chess.history().length;
      const snapshotBeforeMove: ConfirmedBoardSnapshot = lastConfirmedState ?? {
        fen,
        pgn,
        lastMove,
      };

      const moveObj = chess.move(move);
      if (moveObj) {
        if (chess.isCheck() || chess.isCheckmate()) {
          playCheckSound();
        } else if (moveObj.captured) {
          playCaptureSound();
        } else {
          playMoveSound();
        }

        set({
          fen: chess.fen(),
          pgn: chess.pgn(),
          lastMove: { from: moveObj.from, to: moveObj.to },
          lastConfirmedState: snapshotBeforeMove,
          error: null,
        });

        getSocket().emit('game:move', {
          gameId,
          move,
          ply: expectedPly,
          clientTimestamp: Date.now(),
        });
      }
    } catch {
      // Invalid move locally, ignore
    }
  },

  resign: () => {
    const { gameId } = get();
    if (!gameId) return;
    getSocket().emit('game:resign', { gameId });
  },

  offerDraw: () => {
    const { gameId } = get();
    if (!gameId) return;
    getSocket().emit('game:draw_offer', { gameId });
  },

  respondDraw: (_uid: string, accept: boolean) => {
    const { gameId } = get();
    if (!gameId) return;
    getSocket().emit('game:draw_respond', { gameId, accept });
  },

  _setFen: (fen: string, pgn?: string) => set({ fen, pgn: pgn || '' }),
}));
