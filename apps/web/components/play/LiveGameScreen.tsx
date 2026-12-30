"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { Chess, type Square } from "chess.js";
import { toast } from "sonner";
import { useGameStore } from "@/store/game.store";
import { CheckMateBoard, BOARD_HIGHLIGHT_STYLES } from "@/components/chess/CheckMateBoard";
import { GameRail } from "@/components/landing/GameRail";
import { useAuth } from "@/hooks/useAuth";
import { setSoundMuted } from "@/lib/sounds";
import { PlayerCard } from "./PlayerCard";
import { GameControls } from "./GameControls";
import { MoveHistory } from "./MoveHistory";
import { GameResultModal, type EloChangesPayload } from "./GameResultModal";

export interface LiveGameInfo {
  mode?: string;
  isDemo?: boolean;
  isBot?: boolean;
  isUnlimited?: boolean;
  botDifficulty?: string;
  whiteUid: string;
  blackUid: string;
  whiteDisplayName?: string;
  blackDisplayName?: string;
  whiteElo?: number;
  blackElo?: number;
  timeControlId?: string;
  timeControlCategory?: string;
  stakeAmountCrowns?: number;
}

interface LiveGameScreenProps {
  gameId: string;
  gameData: LiveGameInfo;
  guestId?: string;
}

function formatCrownsUsd(crowns: number): string {
  return `$${(crowns / 100).toFixed(2)}`;
}

function computeCheckSquareStyles(displayFen: string): Record<string, React.CSSProperties> {
  try {
    const chess = new Chess(displayFen === "start" ? undefined : displayFen);
    if (chess.inCheck()) {
      const turnColor = chess.turn();
      const board = chess.board();
      for (let i = 0; i < 8; i++) {
        for (let j = 0; j < 8; j++) {
          const piece = board[i][j];
          if (piece && piece.type === "k" && piece.color === turnColor) {
            return {
              [piece.square]: {
                background:
                  "radial-gradient(circle, rgba(194,85,90,0.65) 12%, rgba(194,85,90,0) 80%)",
                boxShadow: "inset 0 0 14px rgba(194, 85, 90, 0.55)",
              },
            };
          }
        }
      }
    }
  } catch {
    // Ignore invalid FEN errors during intermediate states
  }
  return {};
}

export function LiveGameScreen({ gameId, gameData, guestId }: LiveGameScreenProps) {
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();

  const isDemo = gameData.mode === "demo" || Boolean(gameData.isDemo);
  const uid = user?.uid || guestId || (isDemo ? "spectator_demo" : undefined);
  const playerColor: "white" | "black" | null =
    uid === gameData.whiteUid ? "white" : uid === gameData.blackUid ? "black" : null;

  const fen = useGameStore((s) => s.fen);
  const pgn = useGameStore((s) => s.pgn);
  const status = useGameStore((s) => s.status);
  const result = useGameStore((s) => s.result);
  const resultReason = useGameStore((s) => s.resultReason);
  const payout = useGameStore((s) => s.payout);
  const eloChanges = useGameStore((s) => s.eloChanges) as EloChangesPayload | null;
  const error = useGameStore((s) => s.error);
  const lastMove = useGameStore((s) => s.lastMove);
  const joinGame = useGameStore((s) => s.joinGame);
  const leaveGame = useGameStore((s) => s.leaveGame);
  const makeMove = useGameStore((s) => s.makeMove);
  const resign = useGameStore((s) => s.resign);
  const offerDraw = useGameStore((s) => s.offerDraw);

  const [isFlipped, setIsFlipped] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [viewingPly, setViewingPly] = useState<number | null>(null);
  const [isResultDismissed, setIsResultDismissed] = useState(false);

  const [optionSquares, setOptionSquares] = useState<Record<string, React.CSSProperties>>({});
  const [moveFrom, setMoveFrom] = useState<string | null>(null);

  useEffect(() => {
    setSoundMuted(!soundOn);
  }, [soundOn]);

  useEffect(() => {
    if (isAuthLoading && !guestId && !isDemo) {
      return;
    }

    if (!uid && !isDemo) {
      toast.error("You are not authenticated to view this game.");
      router.push("/play");
      return;
    }

    joinGame(gameId, uid || "spectator_demo");

    return () => {
      leaveGame();
    };
  }, [gameId, uid, isDemo, guestId, isAuthLoading, joinGame, leaveGame, router]);

  useEffect(() => {
    if (error) {
      toast.error(error);
      router.push("/play");
    }
  }, [error, router]);

  // Reset result dismissal and scrubbed ply when a new game loads
  const [prevGameId, setPrevGameId] = useState(gameId);
  if (prevGameId !== gameId) {
    setPrevGameId(gameId);
    setIsResultDismissed(false);
    setViewingPly(null);
  }

  // Clear stale square highlights when board position or scrubbed ply changes
  const selectionKey = `${viewingPly ?? "live"}:${fen}`;
  const [prevSelectionKey, setPrevSelectionKey] = useState(selectionKey);
  if (prevSelectionKey !== selectionKey) {
    setPrevSelectionKey(selectionKey);
    setMoveFrom(null);
    setOptionSquares({});
  }

  // Compute historical board position when user scrubs MoveHistory
  const { displayFen, displayLastMove, isViewingLive } = useMemo(() => {
    if (viewingPly === null) {
      return { displayFen: fen, displayLastMove: lastMove, isViewingLive: true };
    }

    const replay = new Chess();
    try {
      const full = new Chess();
      if (pgn) full.loadPgn(pgn);
      const verboseMoves = full.history({ verbose: true });
      const targetPly = Math.max(0, Math.min(viewingPly, verboseMoves.length));
      if (targetPly === verboseMoves.length) {
        return { displayFen: fen, displayLastMove: lastMove, isViewingLive: true };
      }
      for (let i = 0; i < targetPly; i++) {
        replay.move(verboseMoves[i]);
      }
      const prevMove = targetPly > 0 ? verboseMoves[targetPly - 1] : null;
      return {
        displayFen: replay.fen(),
        displayLastMove: prevMove ? { from: prevMove.from, to: prevMove.to } : null,
        isViewingLive: false,
      };
    } catch {
      return { displayFen: fen, displayLastMove: lastMove, isViewingLive: true };
    }
  }, [fen, pgn, lastMove, viewingPly]);

  const moveSquares = useMemo<Record<string, React.CSSProperties>>(() => {
    if (!displayLastMove) return {};
    return {
      [displayLastMove.from]: BOARD_HIGHLIGHT_STYLES.lastMove,
      [displayLastMove.to]: BOARD_HIGHLIGHT_STYLES.lastMove,
    };
  }, [displayLastMove]);

  const getMoveOptions = (square: string) => {
    try {
      const chess = new Chess(fen === "start" ? undefined : fen);
      const sq = square as Square;
      const moves = chess.moves({ square: sq, verbose: true });
      if (moves.length === 0) {
        setOptionSquares({});
        return;
      }

      const sourcePiece = chess.get(sq);
      const newSquares: Record<string, React.CSSProperties> = {};
      moves.forEach((move) => {
        const targetPiece = chess.get(move.to);
        newSquares[move.to] =
          targetPiece && targetPiece.color !== sourcePiece?.color
            ? BOARD_HIGHLIGHT_STYLES.legalCapture
            : BOARD_HIGHLIGHT_STYLES.legalMove;
      });
      newSquares[square] = BOARD_HIGHLIGHT_STYLES.selected;
      setOptionSquares(newSquares);
    } catch {
      setOptionSquares({});
    }
  };

  const canInteract = status === "active" && isViewingLive && Boolean(playerColor);

  const onPieceDragBegin = (piece: string, sourceSquare: string) => {
    if (!canInteract) return;
    if ((playerColor === "white" && piece[0] !== "w") || (playerColor === "black" && piece[0] !== "b")) {
      return;
    }
    getMoveOptions(sourceSquare);
  };

  const onSquareClick = (square: string) => {
    if (!canInteract) return;
    const chess = new Chess(fen === "start" ? undefined : fen);
    const sq = square as Square;
    const piece = chess.get(sq);

    if (moveFrom) {
      if (
        piece &&
        ((playerColor === "white" && piece.color === "w") ||
          (playerColor === "black" && piece.color === "b"))
      ) {
        setMoveFrom(square);
        getMoveOptions(square);
        return;
      }

      const fromPiece = chess.get(moveFrom as Square);
      const isPromotion =
        fromPiece?.type === "p" && (square[1] === "1" || square[1] === "8");
      const moveString = `${moveFrom}${square}${isPromotion ? "q" : ""}`;
      const isLegal = chess
        .moves({ verbose: true })
        .some((m) => m.from === moveFrom && m.to === square);

      if (isLegal && uid) {
        makeMove(moveString, uid);
      }
      setMoveFrom(null);
      setOptionSquares({});
      return;
    }

    if (
      piece &&
      ((playerColor === "white" && piece.color === "w") ||
        (playerColor === "black" && piece.color === "b"))
    ) {
      setMoveFrom(square);
      getMoveOptions(square);
    } else {
      setOptionSquares({});
    }
  };

  const onDrop = (sourceSquare: string, targetSquare: string, piece: string) => {
    setOptionSquares({});
    setMoveFrom(null);
    if (!canInteract || !uid) return false;

    try {
      const chess = new Chess(fen === "start" ? undefined : fen);
      const isLegal = chess
        .moves({ verbose: true })
        .some((m) => m.from === sourceSquare && m.to === targetSquare);
      if (!isLegal) return false;
    } catch {
      return false;
    }

    const isPromotion =
      piece[1] === "P" && (targetSquare[1] === "1" || targetSquare[1] === "8");
    const move = `${sourceSquare}${targetSquare}${isPromotion ? "q" : ""}`;

    makeMove(move, uid);
    return true;
  };

  const checkSquareStyles = useMemo(
    () => computeCheckSquareStyles(displayFen),
    [displayFen]
  );

  const mergedSquareStyles = useMemo(
    () => ({
      ...moveSquares,
      ...optionSquares,
      ...checkSquareStyles,
    }),
    [moveSquares, optionSquares, checkSquareStyles]
  );

  if ((isAuthLoading && !guestId && !isDemo) || (!uid && !isDemo)) {
    return (
      <div className="min-h-screen bg-[#161920] text-[#F4F1EA] flex items-center justify-center">
        Authenticating...
      </div>
    );
  }

  const activeTurnToken = fen === "start" ? "w" : fen.split(" ")[1] || "w";
  const baseOrientation: "white" | "black" = playerColor || "white";
  const effectiveOrientation: "white" | "black" = isFlipped
    ? baseOrientation === "white"
      ? "black"
      : "white"
    : baseOrientation;

  const myName = playerColor
    ? user?.displayName || "Guest"
    : gameData.whiteDisplayName || "White";
  const opponentName = gameData.isBot
    ? `Stockfish (${gameData.botDifficulty || "Casual"})`
    : playerColor === "black"
    ? gameData.whiteDisplayName || "Opponent"
    : gameData.blackDisplayName || "Opponent";

  const whiteCardProps = {
    uid: gameData.whiteUid,
    name: playerColor === "white" ? myName : gameData.whiteDisplayName || opponentName,
    elo: gameData.whiteElo,
    avatarUrl: playerColor === "white" ? user?.avatarUrl : null,
    isBot: Boolean(gameData.isBot && playerColor === "black"),
    isMe: playerColor === "white",
    color: "white" as const,
    isActive: status === "active" && activeTurnToken === "w",
    isUnlimited: Boolean(gameData.isUnlimited),
    soundEnabled: soundOn,
  };

  const blackCardProps = {
    uid: gameData.blackUid,
    name: playerColor === "black" ? myName : gameData.blackDisplayName || opponentName,
    elo: gameData.blackElo,
    avatarUrl: playerColor === "black" ? user?.avatarUrl : null,
    isBot: Boolean(gameData.isBot && playerColor !== "black"),
    isMe: playerColor === "black",
    color: "black" as const,
    isActive: status === "active" && activeTurnToken === "b",
    isUnlimited: Boolean(gameData.isUnlimited),
    soundEnabled: soundOn,
  };

  const topPlayerProps = effectiveOrientation === "white" ? blackCardProps : whiteCardProps;
  const bottomPlayerProps = effectiveOrientation === "white" ? whiteCardProps : blackCardProps;

  const potCrowns = (gameData.stakeAmountCrowns ?? 0) * 2;
  const modeLabel = `${gameData.isBot ? "Stockfish AI" : gameData.timeControlCategory || "Live Match"}${
    gameData.timeControlId ? ` • ${gameData.timeControlId}` : ""
  }`;

  return (
    <div className="min-h-screen bg-[#161920] text-[#F4F1EA] flex flex-col">
      <GameRail />

      <main className="flex-1 md:pl-[180px] pb-24 md:pb-8 min-w-0 relative">
        {status === "connecting" && (
          <div className="fixed inset-0 md:left-[180px] bg-[#161920]/85 backdrop-blur-sm z-40 flex flex-col items-center justify-center gap-3">
            <div className="animate-spin motion-reduce:animate-none w-10 h-10 border-4 border-[#C9A84C] border-t-transparent rounded-full" />
            <h2 className="text-[#F4F1EA] font-headline-md text-lg font-bold">
              Connecting to match...
            </h2>
          </div>
        )}

        {status === "waiting" && (
          <div className="fixed inset-0 md:left-[180px] bg-[#161920]/85 backdrop-blur-sm z-40 flex flex-col items-center justify-center gap-2">
            <h2 className="text-[#F4F1EA] font-headline-md text-lg font-bold">
              Waiting for opponent to connect...
            </h2>
          </div>
        )}

        <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 pt-3 sm:pt-4">
          {/* Subtle Room Header */}
          <div className="mb-2 flex items-center justify-between gap-2">
            <Link
              href="/"
              className="min-h-[44px] px-2.5 -ml-2.5 rounded-lg text-[13px] font-semibold text-[#9BA3B4] hover:text-[#F4F1EA] hover:bg-[#1E222B] inline-flex items-center gap-1.5 transition-colors"
            >
              <ArrowBackIcon sx={{ fontSize: 16 }} aria-hidden="true" />
              <span>Play Hub</span>
            </Link>

            {status === "completed" && isResultDismissed && (
              <button
                type="button"
                onClick={() => setIsResultDismissed(false)}
                className="min-h-[44px] px-3.5 rounded-lg bg-[#1E222B] hover:bg-[#252A36] text-xs font-semibold text-[#C9A84C] cursor-pointer"
              >
                Show Match Result
              </button>
            )}
          </div>

          {/* 2-Column Live Arena Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-5 lg:gap-7 items-start">
            {/* LEFT / CENTER — BOARD STAGE */}
            <section
              aria-label="Live Chessboard Arena"
              className="w-full max-w-[660px] mx-auto lg:mx-0 min-w-0"
            >
              <PlayerCard {...topPlayerProps} />

              <div className="my-1">
                <CheckMateBoard
                  id={`game-board-${gameId}`}
                  position={displayFen}
                  onPieceDrop={onDrop}
                  onSquareClick={onSquareClick}
                  onPieceDragBegin={onPieceDragBegin}
                  onPieceDragEnd={() => setOptionSquares({})}
                  isDraggablePiece={({ piece }) =>
                    canInteract &&
                    Boolean(playerColor) &&
                    piece.startsWith(playerColor === "white" ? "w" : "b")
                  }
                  boardOrientation={effectiveOrientation}
                  customSquareStyles={mergedSquareStyles}
                  showBoardNotation={true}
                  animationDuration={180}
                />
              </div>

              <PlayerCard {...bottomPlayerProps} />
            </section>

            {/* RIGHT PANEL — 360px Fixed Width on Desktop, Stacked on Mobile */}
            <aside
              aria-label="Match Controls and Move History"
              className="w-full lg:w-[360px] bg-[#1E222B] rounded-xl flex flex-col overflow-hidden"
            >
              {/* 1. MATCH HEADER */}
              <div className="px-4 py-3.5 border-b border-[#282E3A] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[14px] font-bold text-[#F4F1EA] capitalize truncate">
                    {modeLabel}
                  </div>
                  <div className="inline-flex items-center gap-1.5 shrink-0">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        status === "completed" ? "bg-[#9BA3B4]" : "bg-[#4B9B6E]"
                      }`}
                      aria-hidden="true"
                    />
                    <span className="font-tabular text-[11px] font-semibold text-[#9BA3B4]">
                      {status === "completed" ? "Finished" : "Live"}
                    </span>
                  </div>
                </div>

                {potCrowns > 0 ? (
                  <div className="flex items-center justify-between gap-2 bg-[#161920] rounded-lg px-3 py-2">
                    <div className="inline-flex items-center gap-2 min-w-0">
                      <Image
                        src="/Crown Coin Logo Official.png"
                        alt=""
                        width={16}
                        height={16}
                        className="w-4 h-4 object-contain shrink-0"
                      />
                      <span className="font-tabular text-[12px] font-bold text-[#C9A84C] truncate">
                        {potCrowns.toLocaleString()} Crowns Pot • 0% Rake
                      </span>
                    </div>
                    <span className="font-tabular text-[11px] text-[#9BA3B4] shrink-0">
                      {formatCrownsUsd(potCrowns)}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 bg-[#161920] rounded-lg px-3 py-2 text-[12px] text-[#9BA3B4]">
                    <span>{gameData.isBot ? "Stockfish Practice" : "Casual / Ranked Match"}</span>
                    <span className="font-tabular">0% Rake</span>
                  </div>
                )}
              </div>

              {/* 2. MOVE HISTORY + SCRUBBING */}
              <MoveHistory viewingPly={viewingPly} onSelectPly={setViewingPly} />

              {/* 3. MATCH CONTROLS */}
              <GameControls
                key={gameId}
                status={status}
                canAct={Boolean(playerColor)}
                soundOn={soundOn}
                onResign={() => uid && resign(uid)}
                onOfferDraw={() => uid && offerDraw(uid)}
                onFlipBoard={() => setIsFlipped((prev) => !prev)}
                onToggleSound={() => setSoundOn((prev) => !prev)}
              />
            </aside>
          </div>
        </div>

        <GameResultModal
          isOpen={status === "completed" && !isResultDismissed}
          result={result}
          reason={resultReason}
          playerColor={playerColor}
          playerName={myName}
          opponentName={opponentName}
          payout={payout}
          eloChanges={eloChanges}
          onReviewBoard={() => setIsResultDismissed(true)}
        />
      </main>
    </div>
  );
}
