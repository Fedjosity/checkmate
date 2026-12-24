"use client";

import { useEffect, useState, useMemo } from "react";
import { Chess } from "chess.js";
import { useGameStore } from "@/stores/game.store";
import { CheckMateBoard, BOARD_HIGHLIGHT_STYLES } from "@/components/chess/CheckMateBoard";
import { GameRail } from "@/components/landing/GameRail";
import { PlayerCard } from "./PlayerCard";
import { GameControls } from "./GameControls";
import { MoveHistory } from "./MoveHistory";
import { GameResultModal } from "./GameResultModal";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";

interface LiveGameScreenProps {
  gameId: string;
  gameData: any; // GameInfo from API
  guestId?: string;
}

export function LiveGameScreen({ gameId, gameData, guestId }: LiveGameScreenProps) {
  const router = useRouter();
  const { user } = useAuth();
  
  const isDemo = gameData.mode === 'demo' || gameData.isDemo;
  const uid = user?.uid || guestId || (isDemo ? 'spectator_demo' : undefined);
  const playerColor = uid === gameData.whiteUid ? 'white' : uid === gameData.blackUid ? 'black' : null;

  const fen = useGameStore((s) => s.fen);
  const status = useGameStore((s) => s.status);
  const result = useGameStore((s) => s.result);
  const resultReason = useGameStore((s) => s.resultReason);
  const payout = useGameStore((s) => s.payout);
  const eloChanges = useGameStore((s) => s.eloChanges);
  const error = useGameStore((s) => s.error);
  const lastMove = useGameStore((s) => s.lastMove);
  const joinGame = useGameStore((s) => s.joinGame);
  const leaveGame = useGameStore((s) => s.leaveGame);
  const makeMove = useGameStore((s) => s.makeMove);
  const resign = useGameStore((s) => s.resign);
  const offerDraw = useGameStore((s) => s.offerDraw);

  const [boardWidth, setBoardWidth] = useState(320);
  const [moveSquares, setMoveSquares] = useState<Record<string, React.CSSProperties>>({});
  const [optionSquares, setOptionSquares] = useState<Record<string, React.CSSProperties>>({});
  const [moveFrom, setMoveFrom] = useState<string | null>(null);

  useEffect(() => {
    if (!uid && !isDemo) {
      toast.error("You are not authenticated to view this game.");
      router.push('/play');
      return;
    }

    joinGame(gameId, uid || 'spectator_demo');

    const handleResize = () => {
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const railReserve = vw >= 768 ? 180 : 0;
      const panelReserve = vw >= 1280 ? 380 : 0;
      const minDim = Math.max(240, Math.min(vh - 250, vw - railReserve - panelReserve - 48, 720));
      setBoardWidth(minDim);
    };

    handleResize();
    window.addEventListener('resize', handleResize);

    return () => {
      leaveGame();
      window.removeEventListener('resize', handleResize);
    };
  }, [gameId, uid, isDemo, joinGame, leaveGame, router]);

  useEffect(() => {
    if (error) {
      toast.error(error);
      router.push('/play');
    }
  }, [error, router]);

  // Last move highlighting
  useEffect(() => {
    if (lastMove) {
      setMoveSquares({
        [lastMove.from]: BOARD_HIGHLIGHT_STYLES.lastMove,
        [lastMove.to]: BOARD_HIGHLIGHT_STYLES.lastMove,
      });
    } else {
      setMoveSquares({});
    }
  }, [lastMove]);

  const getMoveOptions = (square: string) => {
    try {
      const chess = new Chess(fen === 'start' ? undefined : fen);
      const moves = chess.moves({
        square: square as any,
        verbose: true
      });
      if (moves.length === 0) {
        setOptionSquares({});
        return;
      }
      
      const newSquares: Record<string, React.CSSProperties> = {};
      moves.forEach((move) => {
        const targetPiece = chess.get(move.to);
        const sourcePiece = chess.get(square as any);
        newSquares[move.to] =
          targetPiece && targetPiece.color !== sourcePiece?.color
            ? BOARD_HIGHLIGHT_STYLES.legalCapture
            : BOARD_HIGHLIGHT_STYLES.legalMove;
      });
      newSquares[square] = BOARD_HIGHLIGHT_STYLES.selected;
      setOptionSquares(newSquares);
    } catch (e) {
      setOptionSquares({});
    }
  };

  const onPieceDragBegin = (piece: string, sourceSquare: string) => {
    // Only show dots if it's our piece
    if (status !== 'active') return;
    if ((playerColor === 'white' && piece[0] !== 'w') || (playerColor === 'black' && piece[0] !== 'b')) return;
    
    getMoveOptions(sourceSquare);
  };

  const onSquareClick = (square: string) => {
    if (status !== 'active') return;
    const chess = new Chess(fen === 'start' ? undefined : fen);
    const piece = chess.get(square as any);

    // If we have a square selected, try to move there
    if (moveFrom) {
      // If we clicked our own piece again, just re-select it
      if (piece && ((playerColor === 'white' && piece.color === 'w') || (playerColor === 'black' && piece.color === 'b'))) {
        setMoveFrom(square);
        getMoveOptions(square);
        return;
      }
      
      const moveString = moveFrom + square + (chess.get(moveFrom as any)?.type === 'p' && (square[1] === '1' || square[1] === '8') ? 'q' : '');
      const isLegal = chess.moves({ verbose: true }).find((m: any) => m.from === moveFrom && m.to === square);

      if (isLegal && uid) {
        makeMove(moveString, uid);
        setMoveFrom(null);
        setOptionSquares({});
      } else {
        setMoveFrom(null);
        setOptionSquares({});
      }
      return;
    }

    // No square selected yet
    if (piece && ((playerColor === 'white' && piece.color === 'w') || (playerColor === 'black' && piece.color === 'b'))) {
      setMoveFrom(square);
      getMoveOptions(square);
    } else {
      setOptionSquares({});
    }
  };

  const onDrop = (sourceSquare: string, targetSquare: string, piece: string) => {
    setOptionSquares({});
    setMoveFrom(null);
    if (status !== 'active') return false;
    
    const move = sourceSquare + targetSquare + (piece[1] === 'P' && (targetSquare[1] === '1' || targetSquare[1] === '8') ? 'q' : '');
    
    if (uid) {
      makeMove(move, uid);
    }
    return true; // react-chessboard will optimistically update if we return true
  };

  const checkSquareStyles = useMemo(() => {
    try {
      const chess = new Chess(fen === 'start' ? undefined : fen);
      if (chess.inCheck()) {
        const turnColor = chess.turn(); // 'w' or 'b'
      // Find the king's square
      const board = chess.board();
      for (let i = 0; i < 8; i++) {
        for (let j = 0; j < 8; j++) {
          const piece = board[i][j];
          if (piece && piece.type === 'k' && piece.color === turnColor) {
            return {
              [piece.square]: {
                background: "radial-gradient(circle, rgba(255,0,0,.6) 10%, rgba(255,0,0,0) 80%)",
                boxShadow: "inset 0 0 15px rgba(255, 0, 0, 0.5)",
              }
            };
          }
        }
      }
      }
    } catch (e) {
      // Ignore invalid FEN errors during intermediate states
    }
    return {};
  }, [fen]);

  const mergedSquareStyles = useMemo(
    () => ({
      ...moveSquares,
      ...optionSquares,
      ...checkSquareStyles,
    }),
    [moveSquares, optionSquares, checkSquareStyles]
  );

  if (!uid && !isDemo) return <div className="text-white text-center mt-20">Authenticating...</div>;

  return (
    <div className="min-h-screen bg-surface text-text-primary flex flex-col">
      <GameRail />

      <main className="flex-1 md:pl-[180px] pb-24 md:pb-4 flex flex-col">
      <div className="flex-1 flex flex-col xl:flex-row items-center xl:items-stretch justify-center gap-4 lg:gap-8 p-3 sm:p-4 lg:p-6 relative overflow-hidden">
        {/* Background glow effects */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[80vw] h-[80vw] max-w-[900px] max-h-[900px] bg-gold/5 rounded-full blur-[100px] pointer-events-none" />

        {status === 'connecting' && (
          <div className="absolute inset-0 bg-surface/85 backdrop-blur-sm z-50 flex flex-col items-center justify-center">
            <div className="animate-spin motion-reduce:animate-none w-10 h-10 border-4 border-gold border-t-transparent rounded-full mb-3" />
            <h2 className="text-text-primary font-headline-md text-lg font-bold">Connecting to match...</h2>
          </div>
        )}

        {status === 'waiting' && (
          <div className="absolute inset-0 bg-surface/85 backdrop-blur-sm z-50 flex flex-col items-center justify-center">
            <h2 className="text-text-primary font-headline-md text-lg font-bold">Waiting for opponent to connect...</h2>
          </div>
        )}

        <div className="w-full flex flex-col items-center max-w-[780px] z-10 shrink-0 lg:self-center gap-2.5">
          {/* Opponent / Top Player Card */}
          <div className="w-full" style={{ maxWidth: boardWidth + 6 }}>
            <PlayerCard 
              uid={playerColor === 'black' ? gameData.whiteUid : gameData.blackUid}
              name={gameData.isBot ? `Stockfish (${gameData.botDifficulty})` : playerColor ? "Opponent" : "Simulated Black"}
              isBot={gameData.isBot}
              color={playerColor === 'black' ? 'white' : 'black'}
              isActive={
                playerColor 
                  ? ((playerColor === 'white' && fen.split(' ')[1] === 'b') || (playerColor === 'black' && fen.split(' ')[1] === 'w'))
                  : (fen.split(' ')[1] === 'b')
              }
            />
          </div>

          {/* Board */}
          <CheckMateBoard
            id={`game-board-${gameId}`}
            boardWidthPx={boardWidth}
            position={fen}
            onPieceDrop={onDrop}
            onSquareClick={onSquareClick}
            onPieceDragBegin={onPieceDragBegin}
            onPieceDragEnd={() => setOptionSquares({})}
            isDraggablePiece={({ piece }) => playerColor ? piece.startsWith(playerColor === 'white' ? 'w' : 'b') : false}
            boardOrientation={(playerColor || 'white') as 'white' | 'black'}
            customSquareStyles={mergedSquareStyles}
            showBoardNotation={true}
            animationDuration={180}
          />

          {/* My / Bottom Player Card */}
          <div className="w-full" style={{ maxWidth: boardWidth + 6 }}>
            <PlayerCard 
              uid={playerColor ? uid : gameData.whiteUid}
              name={playerColor ? (user ? user.displayName || "Anonymous" : "Guest") : "Simulated White"}
              color={playerColor || 'white'}
              isActive={
                playerColor 
                  ? ((playerColor === 'white' && fen.split(' ')[1] === 'w') || (playerColor === 'black' && fen.split(' ')[1] === 'b'))
                  : (fen.split(' ')[1] === 'w')
              }
            />
          </div>
        </div>

        {/* Right Tactical Panel (Stitch Screen 3 style) */}
        <aside className="w-full xl:w-[340px] flex flex-col max-h-[420px] xl:max-h-[760px] z-10 self-stretch xl:self-center shrink-0 rounded-md bg-[#141923] border border-[#1E2534] shadow-[0_4px_0_#07090D] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1E2534] flex items-center justify-between gap-2 bg-[#10151E]">
            <div className="min-w-0">
              <div className="text-xs font-headline-md font-bold text-text-primary capitalize truncate">
                {gameData.timeControlCategory || 'Live Match'}
                {gameData.stakeAmountCrowns > 0
                  ? ` • ${gameData.stakeAmountCrowns * 2} 👑 Pot (0% Rake)`
                  : ' • Casual'}
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-stats-mono uppercase text-emerald-400 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse motion-reduce:animate-none" />
              Live
            </span>
          </div>

          <div className="flex-1 min-h-[180px] xl:min-h-[300px] overflow-hidden">
            <MoveHistory />
          </div>

          {status === 'active' && (
            <div className="p-3 bg-[#10151E]">
              <GameControls 
                status={status}
                onResign={() => uid && resign(uid)}
                onOfferDraw={() => uid && offerDraw(uid)}
              />
            </div>
          )}
        </aside>

        <GameResultModal 
          isOpen={status === 'completed'}
          result={result}
          reason={resultReason}
          playerColor={playerColor}
          payout={payout}
          eloChanges={eloChanges}
          onClose={() => router.push('/play')}
        />
      </div>
      </main>
    </div>
  );
}
