"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import { useGameStore } from "@/stores/game.store";
import { Chess } from "chess.js";
import { cn } from "@/lib/utils/cn";

export const MoveHistory = memo(function MoveHistory() {
  const pgn = useGameStore((s) => s.pgn);
  const scrollRef = useRef<HTMLDivElement>(null);

  const movePairs = useMemo(() => {
    const chess = new Chess();
    try {
      chess.loadPgn(pgn);
    } catch {
      // Ignore incomplete/intermediate PGN frames
    }
    const history = chess.history();
    const pairs: { white: string; black?: string; index: number }[] = [];
    for (let i = 0; i < history.length; i += 2) {
      pairs.push({
        index: i / 2 + 1,
        white: history[i],
        black: history[i + 1],
      });
    }
    return pairs;
  }, [pgn]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [pgn]);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto font-stats-mono tabular-nums text-xs sm:text-sm divide-y divide-[#1E2534]/40"
      >
        {movePairs.length === 0 ? (
          <div className="text-[#8C93A4] text-center py-8 text-xs">
            Waiting for first move...
          </div>
        ) : (
          movePairs.map((pair, idx) => {
            const isLastWhite = idx === movePairs.length - 1 && !pair.black;
            const isLastBlack = idx === movePairs.length - 1 && Boolean(pair.black);

            return (
              <div
                key={pair.index}
                className={cn(
                  "flex items-center px-3 py-1.5",
                  idx % 2 === 0 ? "bg-[#0D1017]/50" : "bg-[#141923]"
                )}
              >
                <div className="w-8 text-[#6B7280] text-xs select-none shrink-0">
                  {pair.index}.
                </div>

                <div className="flex-1 grid grid-cols-2 gap-1.5">
                  <div
                    className={cn(
                      "px-2 py-1 rounded-[3px] transition-colors",
                      isLastWhite
                        ? "bg-gold/15 text-primary font-semibold border-l-2 border-gold"
                        : "text-text-primary"
                    )}
                  >
                    {pair.white}
                  </div>
                  {pair.black ? (
                    <div
                      className={cn(
                        "px-2 py-1 rounded-[3px] transition-colors",
                        isLastBlack
                          ? "bg-gold/15 text-primary font-semibold border-l-2 border-gold"
                          : "text-[#D0C5B2]"
                      )}
                    >
                      {pair.black}
                    </div>
                  ) : (
                    <div />
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});
