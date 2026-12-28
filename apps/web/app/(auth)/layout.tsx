"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { needsOnboarding } from "@/lib/auth/authGuards";
import { Spinner } from "@/components/ui/Spinner";
import { GameRail } from "@/components/landing/GameRail";

const emptySubscribe = () => () => {};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  useEffect(() => {
    if (!isMounted || isLoading) return;

    if (!isAuthenticated) {
      router.replace("/login");
      return;
    }

    if (isAuthenticated && user) {
      if (pathname === "/onboarding") return;

      if (needsOnboarding(user)) {
        router.replace("/onboarding");
      }
    }
  }, [isAuthenticated, isLoading, user, router, pathname, isMounted]);

  if (!isMounted || isLoading) {
    return (
      <div className="min-h-screen bg-[#161920] flex items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!isAuthenticated) return null;

  if (pathname === "/onboarding") {
    return <>{children}</>;
  }

  if (user && needsOnboarding(user)) {
    return (
      <div className="min-h-screen bg-[#161920] flex items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#161920] text-[#F4F1EA] flex flex-col">
      <GameRail />
      <main className="flex-1 md:pl-[180px] pb-24 md:pb-12 min-w-0 px-4 sm:px-6 lg:px-8 pt-6">
        {children}
      </main>
    </div>
  );
}
