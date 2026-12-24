import type { User } from '@checkmate/shared-types';

const ONBOARDING_STORAGE_PREFIX = 'onboarding_complete:';
const LEGACY_ONBOARDING_KEY = 'onboarding_complete';

function getOnboardingKey(uid: string): string {
  return `${ONBOARDING_STORAGE_PREFIX}${uid}`;
}

export function markOnboardingComplete(uid?: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(getOnboardingKey(uid), 'true');
    window.localStorage.removeItem(LEGACY_ONBOARDING_KEY);
  } catch {
    // Ignore storage quota/private mode errors
  }
}

export function clearOnboardingStorage(uid?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (uid) {
      window.localStorage.removeItem(getOnboardingKey(uid));
    }
    window.localStorage.removeItem(LEGACY_ONBOARDING_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Single source of truth for whether an authenticated user still needs to complete onboarding.
 * Respects server-side profile completion and scopes localStorage per user UID so accounts on
 * shared devices never bleed onboarding state.
 */
export function needsOnboarding(user: User | null): boolean {
  if (!user) return false;
  if (!user.emailVerified) return true;

  const hasCompletedProfile = Boolean(user.displayName?.trim() && user.country?.trim());
  if (hasCompletedProfile) {
    markOnboardingComplete(user.uid);
    return false;
  }

  if (typeof window !== 'undefined') {
    try {
      return !window.localStorage.getItem(getOnboardingKey(user.uid));
    } catch {
      return true;
    }
  }

  return false;
}

export function getPostAuthRedirectPath(user: User | null): string {
  if (!user) return '/login';
  return needsOnboarding(user) ? '/onboarding' : '/dashboard';
}
