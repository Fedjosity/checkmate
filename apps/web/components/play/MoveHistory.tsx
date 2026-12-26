"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import FirstPageIcon from "@mui/icons-material/FirstPage";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import LastPageIcon from "@mui/icons-material/LastPage";
import { Chess } from "chess.js";
import { useGameStore } from "@/stores/game.store";
import { cn } from "@/lib/utils/cn";

interface MoveHistoryProps {
  viewingPly: number | null;
  onSelectPly: (ply: number | null) => void;
}

export const MoveHistory = memo(function MoveHistory({
  viewingPly,
  onSelectPly,
}: MoveHistoryProps) {
  const pgn = useGameStore((s) => s.pgn);
  const scrollRef = useRef<HTMLDivElement>(null);

  const { movePairs, totalPlies } = useMemo(() => {
    const chess = new Chess();
    try {
      if (pgn) {
        chess.loadPgn(pgn);
      }
    } catch {
      // Ignore incomplete/intermediate PGN frames
    }
    const history = chess.history();
    const pairs: {
      moveNumber: number;
      white?: { san: string; ply: number };
      black?: { san: string; ply: number };
    }[] = [];

    for (let i = 0; i < history.length; i += 2) {
      pairs.push({
        moveNumber: i / 2 + 1,
        white: { san: history[i], ply: i + 1 },
        black: history[i + 1] ? { san: history[i + 1], ply: i + 2 } : undefined,
      });
    }
    return { movePairs: pairs, totalPlies: history.length };
  }, [pgn]);

  const activePly = viewingPly === null ? totalPlies : Math.min(viewingPly, totalPlies);
  const isViewingLive = viewingPly === null || viewingPly >= totalPlies;

  useEffect(() => {
    if (scrollRef.current && isViewingLive) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [totalPlies, isViewingLive]);

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Sub-header */}
      <div className="px-4 py-2 border-b border-[#282E3A] flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9BA3B4]">
        <span>Move History</span>
        {!isViewingLive ? (
          <button
            type="button"
            onClick={() => onSelectPly(null)}
            className="min-h-[44px] px-2 -mr-2 inline-flex items-center text-[#C9A84C] hover:text-[#D4B45B] normal-case tracking-normal cursor-pointer"
          >
            Ply {activePly}/{totalPlies} • Return live
          </button>
        ) : (
          <span className="font-tabular normal-case tracking-normal">
            Move {Math.ceil(totalPlies / 2)}
          </span>
        )}
      </div>

      {/* Scrollable SAN Table */}
      <div
        ref={scrollRef}
        className="h-[220px] lg:h-[348px] overflow-y-auto px-2 py-2 space-y-0.5"
        role="region"
        aria-label="Algebraic move list"
      >
        {movePairs.length === 0 ? (
          <div className="text-[#9BA3B4]/70 text-center py-10 text-xs">
            Waiting for first move...
          </div>
        ) : (
          movePairs.map((pair) => (
            <div
              key={pair.moveNumber}
              className="grid grid-cols-[38px_1fr_1fr] items-center gap-1 text-[13px] font-tabular"
            >
              <span className="text-right pr-2 text-[#9BA3B4]/75 text-[12px] select-none">
                {pair.moveNumber}.
              </span>

              {pair.white ? (
                <button
                  type="button"
                  onClick={() =>
                    onSelectPly(pair.white!.ply === totalPlies ? null : pair.white!.ply)
                  }
                  className={cn(
                    "min-h-[44px] px-2.5 rounded text-left transition-colors cursor-pointer",
                    activePly === pair.white.ply
                      ? "bg-[#252A36] text-[#C9A84C] font-bold"
                      : "text-[#F4F1EA] hover:bg-[#252A36]/60"
                  )}
                >
                  {pair.white.san}
                </button>
              ) : (
                <span />
              )}

              {pair.black ? (
                <button
                  type="button"
                  onClick={() =>
                    onSelectPly(pair.black!.ply === totalPlies ? null : pair.black!.ply)
                  }
                  className={cn(
                    "min-h-[44px] px-2.5 rounded text-left transition-colors cursor-pointer",
                    activePly === pair.black.ply
                      ? "bg-[#252A36] text-[#C9A84C] font-bold"
                      : "text-[#F4F1EA] hover:bg-[#252A36]/60"
                  )}
                >
                  {pair.black.san}
                </button>
              ) : (
                <span />
              )}
            </div>
          ))
        )}
      </div>

      {/* Playback Scrub Buttons (|<, <, >, >| — all min-h-[44px]) */}
      <div className="px-3 py-2.5 border-t border-[#282E3A] bg-[#181C24] grid grid-cols-4 gap-1.5">
        <button
          type="button"
          onClick={() => onSelectPly(0)}
          disabled={activePly === 0}
          aria-label="Jump to start"
          className="min-h-[44px] rounded-lg bg-[#1E222B] hover:bg-[#252A36] disabled:opacity-35 text-[#F4F1EA] flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default"
        >
          <FirstPageIcon sx={{ fontSize: 18 }} />
        </button>
        <button
          type="button"
          onClick={() => onSelectPly(Math.max(0, activePly - 1))}
          disabled={activePly === 0}
          aria-label="Previous move"
          className="min-h-[44px] rounded-lg bg-[#1E222B] hover:bg-[#252A36] disabled:opacity-35 text-[#F4F1EA] flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default"
        >
          <ChevronLeftIcon sx={{ fontSize: 18 }} />
        </button>
        <button
          type="button"
          onClick={() => {
            const next = Math.min(totalPlies, activePly + 1);
            onSelectPly(next >= totalPlies ? null : next);
          }}
          disabled={activePly >= totalPlies}
          aria-label="Next move"
          className="min-h-[44px] rounded-lg bg-[#1E222B] hover:bg-[#252A36] disabled:opacity-35 text-[#F4F1EA] flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default"
        >
          <ChevronRightIcon sx={{ fontSize: 18 }} />
        </button>
        <button
          type="button"
          onClick={() => onSelectPly(null)}
          disabled={activePly >= totalPlies}
          aria-label="Jump to latest move"
          className="min-h-[44px] rounded-lg bg-[#1E222B] hover:bg-[#252A36] disabled:opacity-35 text-[#F4F1EA] flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default"
        >
          <LastPageIcon sx={{ fontSize: 18 }} />
        </button>
      </div>
    </div>
  );
});
