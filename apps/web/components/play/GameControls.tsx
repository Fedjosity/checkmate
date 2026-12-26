"use client";

import { useEffect, useState } from "react";
import FlagOutlinedIcon from "@mui/icons-material/FlagOutlined";
import HandshakeOutlinedIcon from "@mui/icons-material/HandshakeOutlined";
import SwapVertIcon from "@mui/icons-material/SwapVert";
import VolumeUpOutlinedIcon from "@mui/icons-material/VolumeUpOutlined";
import VolumeOffOutlinedIcon from "@mui/icons-material/VolumeOffOutlined";
import { cn } from "@/lib/utils/cn";

type GameStatus = "connecting" | "waiting" | "active" | "completed" | "error";

interface GameControlsProps {
  status: GameStatus;
  canAct: boolean;
  soundOn: boolean;
  onResign: () => void;
  onOfferDraw: () => void;
  onFlipBoard: () => void;
  onToggleSound: () => void;
}

export function GameControls({
  status,
  canAct,
  soundOn,
  onResign,
  onOfferDraw,
  onFlipBoard,
  onToggleSound,
}: GameControlsProps) {
  const [resignConfirmOpen, setResignConfirmOpen] = useState(false);
  const [drawOffered, setDrawOffered] = useState(false);

  useEffect(() => {
    if (status !== "active") {
      setResignConfirmOpen(false);
      setDrawOffered(false);
    }
  }, [status]);

  const isActivePlayer = status === "active" && canAct;

  return (
    <div className="p-3.5 border-t border-[#282E3A] space-y-2.5">
      {isActivePlayer && resignConfirmOpen ? (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setResignConfirmOpen(false);
              onResign();
            }}
            className="min-h-[44px] rounded-lg bg-[#C2555A]/20 hover:bg-[#C2555A]/30 text-[#E07A7F] ring-1 ring-[#C2555A]/45 text-[13px] font-bold transition-colors cursor-pointer"
          >
            Confirm Resign
          </button>
          <button
            type="button"
            onClick={() => setResignConfirmOpen(false)}
            className="min-h-[44px] rounded-lg bg-[#161920] hover:bg-[#252A36] text-[#F4F1EA] text-[13px] font-semibold transition-colors cursor-pointer"
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          {isActivePlayer && (
            <>
              <button
                type="button"
                disabled={drawOffered}
                onClick={() => {
                  if (drawOffered) return;
                  setDrawOffered(true);
                  onOfferDraw();
                }}
                className={cn(
                  "flex-1 min-w-0 min-h-[44px] px-2 sm:px-3 rounded-lg text-[12px] sm:text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors",
                  drawOffered
                    ? "bg-[#252A36] text-[#C9A84C] ring-1 ring-[#C9A84C]/50 cursor-default"
                    : "bg-[#161920] hover:bg-[#252A36] text-[#F4F1EA] cursor-pointer"
                )}
              >
                <HandshakeOutlinedIcon sx={{ fontSize: 17 }} aria-hidden="true" />
                <span>{drawOffered ? "Draw Sent" : "Draw"}</span>
              </button>

              <button
                type="button"
                onClick={() => setResignConfirmOpen(true)}
                className="flex-1 min-w-0 min-h-[44px] px-2 sm:px-3 rounded-lg bg-[#161920] hover:bg-[#C2555A]/15 hover:text-[#E07A7F] text-[12px] sm:text-[13px] font-semibold text-[#9BA3B4] inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                <FlagOutlinedIcon sx={{ fontSize: 17 }} aria-hidden="true" />
                <span>Resign</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onFlipBoard}
            aria-label="Flip board"
            title="Flip board"
            className={cn(
              "min-h-[44px] min-w-[44px] rounded-lg bg-[#161920] hover:bg-[#252A36] text-[#9BA3B4] hover:text-[#F4F1EA] flex items-center justify-center transition-colors shrink-0 cursor-pointer",
              !isActivePlayer && "flex-1 gap-1.5 px-3 text-[13px] font-semibold"
            )}
          >
            <SwapVertIcon sx={{ fontSize: 18 }} />
            {!isActivePlayer && <span>Flip Board</span>}
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundOn ? "Mute sound" : "Unmute sound"}
            title={soundOn ? "Sound On" : "Sound Off"}
            className="min-h-[44px] min-w-[44px] rounded-lg bg-[#161920] hover:bg-[#252A36] text-[#9BA3B4] hover:text-[#F4F1EA] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            {soundOn ? (
              <VolumeUpOutlinedIcon sx={{ fontSize: 18 }} />
            ) : (
              <VolumeOffOutlinedIcon sx={{ fontSize: 18 }} />
            )}
          </button>
        </div>
      )}
    </div>
  );
}
