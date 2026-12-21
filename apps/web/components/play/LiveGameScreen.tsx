"use client";

import { useEffect, useState, useMemo } from "react";
import { Chess } from "chess.js";
import { useGameStore } from "@/stores/game.store";
import { CheckMateBoard, BOARD_HIGHLIGHT_STYLES } from "@/components/chess/CheckMateBoard";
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

  const {
    fen,
    whiteTimeRemainingMs,
    blackTimeRemainingMs,
    status,
    result,
    resultReason,
    payout,
    eloChanges,
    error,
    lastMove,
    joinGame,
    leaveGame,
    makeMove,
    resign,
    offerDraw,
  } = useGameStore();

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
      const minDim = Math.max(240, Math.min(vh - 250, vw - 40, 800)); // Clamp for short/mobile viewports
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
    <div className="flex flex-col xl:flex-row items-center xl:items-stretch justify-center gap-4 lg:gap-8 min-h-screen p-2 sm:p-4 md:p-8 bg-background relative overflow-hidden">
      {/* Background glow effects */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[80vw] h-[80vw] max-w-[1000px] max-h-[1000px] bg-gold/5 rounded-full blur-[100px] pointer-events-none" />

      {status === 'connecting' && (
        <div className="absolute inset-0 bg-background/80 backdrop-blur-sm z-50 flex flex-col items-center justify-center">
          <div className="animate-spin w-12 h-12 border-4 border-gold border-t-transparent rounded-full mb-4" />
          <h2 className="text-white font-headline text-xl">Connecting to match...</h2>
        </div>
      )}

      {status === 'waiting' && (
        <div className="absolute inset-0 bg-background/80 backdrop-blur-sm z-50 flex flex-col items-center justify-center">
          <h2 className="text-white font-headline text-xl mb-4">Waiting for opponent to connect...</h2>
        </div>
      )}

      <div className="w-full flex flex-col items-center max-w-[800px] z-10 shrink-0 lg:self-center">
        
        {/* Opponent / Top Player Card */}
        <div className="w-full mb-4">
          <PlayerCard 
            uid={playerColor === 'black' ? gameData.whiteUid : gameData.blackUid}
            name={gameData.isBot ? `Stockfish (${gameData.botDifficulty})` : playerColor ? "Opponent" : "Simulated Black"}
            isBot={gameData.isBot}
            color={playerColor === 'black' ? 'white' : 'black'}
            timeRemainingMs={playerColor === 'black' ? whiteTimeRemainingMs : blackTimeRemainingMs}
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
        <div className="w-full mt-4">
          <PlayerCard 
            uid={playerColor ? uid : gameData.whiteUid}
            name={playerColor ? (user ? user.displayName || "Anonymous" : "Guest") : "Simulated White"}
            color={playerColor || 'white'}
            timeRemainingMs={playerColor === 'black' ? blackTimeRemainingMs : whiteTimeRemainingMs}
            isActive={
              playerColor 
                ? ((playerColor === 'white' && fen.split(' ')[1] === 'w') || (playerColor === 'black' && fen.split(' ')[1] === 'b'))
                : (fen.split(' ')[1] === 'w')
            }
          />
        </div>
      </div>

      {/* Right Column: Move History & Controls */}
      <div className="w-full xl:w-[320px] flex flex-col gap-4 max-h-[400px] xl:max-h-[800px] z-10 self-stretch xl:self-center shrink-0">
        <div className="flex-1 min-h-[200px] xl:min-h-[300px]">
          <MoveHistory />
        </div>
        <GameControls 
          status={status}
          onResign={() => uid && resign(uid)}
          onOfferDraw={() => uid && offerDraw(uid)}
        />
      </div>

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
  );
}
