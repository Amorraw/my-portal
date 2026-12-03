// Helpers for paged lists (currently the admin Users page).

/** The 1-based, inclusive range of rows shown on a page — `{ from: 0, to: 0 }` when there are none. */
export function pageRange(page: number, pageSize: number, total: number): { from: number; to: number } {
  if (total <= 0) return { from: 0, to: 0 };
  const from = (page - 1) * pageSize + 1;
  return { from, to: Math.min(page * pageSize, total) };
}

/** "Showing 16–30 of 38", or "No users" style text is left to the caller for the empty case. */
export function describeRange(page: number, pageSize: number, total: number): string {
  const { from, to } = pageRange(page, pageSize, total);
  return `Showing ${from}–${to} of ${total}`;
}
