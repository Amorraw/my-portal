// Small offset-pagination helper shared by list endpoints.

export interface PageRequest {
  /** 1-based page actually served (clamped into range). */
  page: number;
  pageSize: number;
  totalPages: number;
  /** Number of documents to skip for this page. */
  skip: number;
}

/** Parses a query-string value as an integer, falling back and clamping into [min, max]. */
export function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "string" ? parseInt(value, 10) : typeof value === "number" ? Math.trunc(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Works out which slice to serve. A page past the end is clamped to the last
 * page (rather than returning an empty list), and an empty collection still
 * reports one page so "Page 1 of 1" never reads "Page 1 of 0".
 */
export function resolvePage(
  total: number,
  query: { page?: unknown; limit?: unknown },
  opts: { defaultSize: number; maxSize: number }
): PageRequest {
  const pageSize = clampInt(query.limit, opts.defaultSize, 1, opts.maxSize);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(clampInt(query.page, 1, 1, Number.MAX_SAFE_INTEGER), totalPages);
  return { page, pageSize, totalPages, skip: (page - 1) * pageSize };
}
