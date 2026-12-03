// Helpers for preserving a user's intended destination across the login
// redirect. Extracted from App.tsx so the behaviour is unit-testable: the
// deep-link bug (any hard-loaded route silently becoming the Dashboard) came
// from routing before the session check resolved and losing this path.

/** Routes that exist only for unauthenticated users. */
export const AUTH_ONLY_PATHS = ["/login", "/forgot-password", "/reset-password"];

/** True when `path` is one of the auth-only routes (ignoring query/hash). */
export function isAuthOnlyPath(path: string): boolean {
  return AUTH_ONLY_PATHS.some((p) => path === p || path.startsWith(p + "?") || path.startsWith(p + "#"));
}

/**
 * Where to send an authenticated user who has landed on an auth-only page.
 * Returns the originally requested deep link when there is a usable one,
 * otherwise `defaultTarget` (the Dashboard, unless the caller passes something
 * else — App.tsx sends an admin here instead). Never returns an auth-only
 * path, which would loop.
 */
export function resolveRedirectTarget(requestedFrom: string | undefined | null, defaultTarget: string = "/"): string {
  if (!requestedFrom) return defaultTarget;
  if (!requestedFrom.startsWith("/")) return defaultTarget;
  if (isAuthOnlyPath(requestedFrom)) return defaultTarget;
  return requestedFrom;
}

/** Full path (including query and hash) of a location, for round-tripping. */
export function fullPath(location: { pathname: string; search?: string; hash?: string }): string {
  return location.pathname + (location.search ?? "") + (location.hash ?? "");
}
