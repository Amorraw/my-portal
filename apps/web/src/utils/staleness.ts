// Freshness rules for the shared financial snapshot.
//
// FinancialDataContext fetched once per app load and only re-fetched when a page
// explicitly called refresh() after its own mutation. Anything that changed the
// data from somewhere else left every consumer showing figures from minutes ago:
//
//  * demo seeding — /api/demo/activate reloads the page ~1.2s after responding,
//    but account balances are recalculated from transactions after that, so the
//    snapshot captured on reload reported $0 of account assets. The Accounts page
//    then showed net worth $129,200.05 short, because its own /api/accounts fetch
//    was current while the context's snapshot was not.
//  * a second tab, or the API poked directly.
//  * simply leaving the tab open across a month boundary, after which
//    month-to-date cash flow is wrong.
//
// Pure so the thresholds are testable without mounting a provider.

/** Beyond this, a cached snapshot is not trusted for a fresh mount. */
export const SNAPSHOT_MAX_AGE_MS = 30_000;

/** Returning to a backgrounded tab re-checks against a shorter window. */
export const FOCUS_MAX_AGE_MS = 10_000;

/**
 * True when a snapshot should be re-fetched.
 *
 * `lastUpdatedAt === null` means nothing has loaded yet — stale by definition, so
 * a consumer's ensureFresh() on first mount triggers the initial load rather than
 * racing the provider's own effect.
 */
export function isSnapshotStale(
  lastUpdatedAt: number | null,
  now: number,
  maxAgeMs: number = SNAPSHOT_MAX_AGE_MS,
): boolean {
  if (lastUpdatedAt === null) return true;
  // A clock that jumped backwards (NTP correction, laptop sleep) would otherwise
  // produce a negative age and pin the data as fresh forever.
  const age = now - lastUpdatedAt;
  if (age < 0) return true;
  return age >= maxAgeMs;
}

/**
 * Whether becoming visible again should trigger a re-fetch. Refreshing on every
 * focus would hammer the API for someone alt-tabbing between windows, so it is
 * still age-gated, just on a shorter fuse than a route change.
 */
export function shouldRefreshOnFocus(lastUpdatedAt: number | null, now: number): boolean {
  return isSnapshotStale(lastUpdatedAt, now, FOCUS_MAX_AGE_MS);
}
