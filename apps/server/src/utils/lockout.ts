// Temporary account lockout after repeated wrong passwords.
//
// 5 wrong passwords in a row locks THAT ACCOUNT for 15 minutes. The lock is
// timed, never permanent: a permanent lock would let anyone who knows an email
// address lock its owner out. It is stored on the user document (not in memory),
// so it survives restarts and works across several server instances. The
// per-IP rate limit on the auth routes still applies on top of this.

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

/**
 * The shared public demo login is exempt: its password is published in the
 * README, so anyone could otherwise lock every reviewer out just by typing
 * wrong passwords.
 */
export const DEMO_EMAIL = "user_test@demo.com";
export const isDemoAccount = (email: string | undefined | null): boolean =>
  (email ?? "").trim().toLowerCase() === DEMO_EMAIL;

export function isLocked(user: { lockedUntil?: Date | null }, now: Date = new Date()): boolean {
  return !!user.lockedUntil && user.lockedUntil.getTime() > now.getTime();
}

/** Whole minutes left on a lock, rounded up so "0 minutes" is never shown. */
export function minutesUntilUnlock(user: { lockedUntil?: Date | null }, now: Date = new Date()): number {
  if (!isLocked(user, now)) return 0;
  return Math.ceil((user.lockedUntil!.getTime() - now.getTime()) / 60000);
}

export function lockUntil(now: Date = new Date()): Date {
  return new Date(now.getTime() + LOCK_MINUTES * 60000);
}

/** True once the count of wrong passwords reaches the limit. */
export function shouldLock(failedCount: number): boolean {
  return failedCount >= MAX_FAILED_ATTEMPTS;
}

export function lockedMessage(user: { lockedUntil?: Date | null }, now: Date = new Date()): string {
  const m = minutesUntilUnlock(user, now);
  return `Too many failed attempts. Try again in ${m} minute${m === 1 ? "" : "s"}, or use "Forgot password?" to reset your password.`;
}

export const DISABLED_MESSAGE = "This account has been disabled. Please contact the site administrator.";
