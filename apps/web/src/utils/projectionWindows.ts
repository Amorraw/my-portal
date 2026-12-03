// Splits a long year-by-year projection into fixed-size windows (10 years by
// default) for paged display — a breadcrumb picks the window, the chart and
// the line-by-line table below it both show only that window's years.
// Used by the Recommendation page under Build & Grow / Grow.

/** The start index (into the full projection array) of every window. The
 *  final window may hold fewer than `size` entries when the array doesn't
 *  divide evenly. */
export function windowStarts(count: number, size: number): number[] {
  if (count <= 0 || size <= 0) return [];
  const starts: number[] = [];
  for (let i = 0; i < count; i += size) starts.push(i);
  return starts;
}

export interface ProjectionWindow {
  /** Index of the first row of this window in the full projection array. */
  start: number;
  /** Index of the last row (inclusive). */
  end: number;
  startYear: number;
  endYear: number;
}

/** One entry per window, with each window's calendar year range. `years` is
 *  the calendar year of every row in the full projection, in order (so
 *  `years[i]` is the year for `projections[i]`). */
export function buildWindows(years: number[], size: number): ProjectionWindow[] {
  return windowStarts(years.length, size).map((start) => {
    const end = Math.min(start + size, years.length) - 1;
    return { start, end, startYear: years[start], endYear: years[end] };
  });
}

/** Calendar-year tick marks every 5 years across [startYear, endYear],
 *  always ending on endYear itself even when that final gap is under 5 years
 *  — a short window (or the last, partial window of the whole projection)
 *  still gets a tick exactly at its own end rather than stopping short of it
 *  or overshooting past it. */
export function fiveYearTicks(startYear: number, endYear: number): number[] {
  if (endYear <= startYear) return [startYear];
  const ticks: number[] = [];
  for (let y = startYear; y < endYear; y += 5) ticks.push(y);
  if (ticks[ticks.length - 1] !== endYear) ticks.push(endYear);
  return ticks;
}

/** A short breadcrumb label for one window, e.g. "2026" or "2026–2035". */
export function windowLabel(w: ProjectionWindow): string {
  return w.startYear === w.endYear ? String(w.startYear) : `${w.startYear}–${w.endYear}`;
}
