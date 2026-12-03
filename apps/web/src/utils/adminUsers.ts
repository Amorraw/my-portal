// Small presentation helpers for the admin pages.

export const DEMO_EMAIL = "user_test@demo.com";
export const isDemoEmail = (email: string | undefined | null): boolean =>
  (email ?? "").trim().toLowerCase() === DEMO_EMAIL;

export const STATUS_LABEL: Record<"active" | "disabled" | "locked", string> = {
  active: "Active",
  disabled: "Disabled",
  locked: "Locked",
};

export function displayName(u: { firstName?: string; lastName?: string }): string {
  return [u.firstName, u.lastName].filter(Boolean).join(" ") || "—";
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "Never", "Today", "Yesterday", or the date — short enough for a table cell. */
export function formatLastLogin(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString();
}

/** Whole minutes until a lock expires, rounded up; 0 when there is no active lock. */
export function minutesLeft(lockedUntil: string | null | undefined, now: Date = new Date()): number {
  if (!lockedUntil) return 0;
  const ms = new Date(lockedUntil).getTime() - now.getTime();
  return ms > 0 ? Math.ceil(ms / 60000) : 0;
}
