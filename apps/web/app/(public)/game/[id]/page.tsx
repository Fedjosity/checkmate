"use client";

import { useSyncExternalStore } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { getGame } from "@/lib/api/games";
import { getApiErrorMessage } from "@/lib/api/client";
import { LiveGameScreen } from "@/components/play/LiveGameScreen";
import { useAuth } from "@/hooks/useAuth";

const emptySubscribe = () => () => {};

function readStoredGuestId(): string | undefined {
  try {
    const raw = window.localStorage.getItem("checkmate_guest");
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { guestId?: string; expiresAt?: string };
    if (parsed.guestId && (!parsed.expiresAt || new Date(parsed.expiresAt) > new Date())) {
      return parsed.guestId;
    }
  } catch {
    // Ignore malformed localStorage entries
  }
  return undefined;
}

export default function GamePage() {
  const params = useParams();
  const id = typeof params?.id === "string" ? params.id : "";
  const { user, isLoading: isAuthLoading } = useAuth();

  const storedGuestId = useSyncExternalStore(
    emptySubscribe,
    readStoredGuestId,
    () => undefined
  );
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const guestId = !user ? storedGuestId : undefined;

  const gameQuery = useQuery({
    queryKey: ["game", id, user?.uid ?? guestId ?? "anon"],
    queryFn: () => getGame(id, guestId),
    enabled: Boolean(id) && !isAuthLoading && isClient,
    retry: 1,
  });

  if (isAuthLoading || !isClient || gameQuery.isLoading) {
    return (
      <div
        role="status"
        aria-label="Loading game"
        className="flex items-center justify-center min-h-screen bg-[#161920]"
      >
        <div className="animate-spin w-12 h-12 border-4 border-[#C9A84C] border-t-transparent rounded-full" />
      </div>
    );
  }

  if (gameQuery.isError || !gameQuery.data) {
    const message = gameQuery.isError
      ? getApiErrorMessage(gameQuery.error, "Failed to load game")
      : "Game not found";

    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-[#161920] text-[#F4F1EA] gap-4 px-6 text-center">
        <h1 className="font-headline text-3xl text-red-400">Error Loading Game</h1>
        <p className="text-[#9BA3B4] max-w-md">{message}</p>
        <div className="flex items-center gap-3 mt-2">
          <button
            type="button"
            disabled={gameQuery.isFetching}
            onClick={() => gameQuery.refetch()}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1E222B] border border-[#282E3A] text-sm font-semibold text-[#F4F1EA] hover:border-[#C9A84C]/50 disabled:opacity-50 transition-colors"
          >
            {gameQuery.isFetching ? "Retrying..." : "Try Again"}
          </button>
          <Link
            href="/play"
            className="min-h-[44px] inline-flex items-center px-5 py-2.5 rounded-xl text-sm font-semibold text-[#C9A84C] hover:underline"
          >
            Return to Play
          </Link>
        </div>
      </div>
    );
  }

  return <LiveGameScreen gameId={id} gameData={gameQuery.data} guestId={guestId} />;
}
