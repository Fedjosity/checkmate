"use client";

import { useEffect } from "react";
import type { User } from "@checkmate/shared-types";
import { onAuthStateChange } from "@/lib/firebase/auth";
import { getMe } from "@/lib/api/auth";
import { refreshSocketAuth } from "@/lib/socket/client";
import { useAuthStore } from "@/store/auth.store";

interface GetMeResponse {
  data?: {
    user?: User;
  };
}

function getHttpStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const record = err as Record<string, unknown>;
  if (typeof record.statusCode === "number") return record.statusCode;
  if (typeof record.status === "number") return record.status;
  const response = record.response as Record<string, unknown> | undefined;
  if (response && typeof response.status === "number") return response.status;
  return undefined;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setUser, setLoading, clear } = useAuthStore();

  useEffect(() => {
    let active = true;
    let lastAuthUid: string | null | undefined = undefined;

    const unsubscribe = onAuthStateChange(async (firebaseUser) => {
      if (!active) return;

      const nextUid = firebaseUser?.uid ?? null;
      if (lastAuthUid !== undefined && lastAuthUid !== nextUid) {
        refreshSocketAuth();
      }
      lastAuthUid = nextUid;

      if (!firebaseUser) {
        clear();
        return;
      }

      const currentStoredUser = useAuthStore.getState().user;
      if (!currentStoredUser || currentStoredUser.uid !== firebaseUser.uid) {
        setLoading(true);
      }

      try {
        const response = (await getMe()) as unknown as GetMeResponse;
        const dbUser = response?.data?.user ?? null;
        if (!active) return;

        if (dbUser) {
          setUser(dbUser);
        } else {
          clear();
        }
      } catch (err: unknown) {
        if (!active) return;
        const status = getHttpStatus(err);
        // Always clear on explicit auth rejection (revoked/deleted session)
        if (status === 401 || status === 403) {
          clear();
          return;
        }
        // Only preserve matching stored user on transient errors; clear mismatched accounts
        const stored = useAuthStore.getState().user;
        if (!stored || stored.uid !== firebaseUser.uid) {
          clear();
        } else {
          setLoading(false);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [setUser, setLoading, clear]);

  return <>{children}</>;
}
