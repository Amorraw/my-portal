// Cash-flow forecast: projects the chequing balance day by day and estimates the
// chance of going below $0.
//
// Two kinds of money movement are modelled differently:
//  - Scheduled: pay, rent, bills and other recurring items found by
//    detectRecurring (regular interval, steady amount). Projected on their dates.
//  - Everyday: everything else that leaves chequing. Simulated by drawing whole
//    days at random from your own last 90 days (a bootstrap), so the spread of
//    outcomes reflects how lumpy your real spending is.
// 1,000 simulated futures give a likely range (10th–90th percentile) and the
// share of futures that dip below zero.
import { advanceDate, detectRecurring, normalizeDesc, type DetectTxn } from "../recurringDetect";

export interface ForecastEvent { date: string; name: string; amount: number; type: "income" | "expense"; }
export interface ForecastDay { date: string; p10: number; p50: number; p90: number; belowZero: number; events: ForecastEvent[]; }
export interface CashFlowForecast {
  startBalance: number;
  horizonDays: number;
  runs: number;
  days: ForecastDay[];
  overdraftProbability: number;  // % of simulated futures that go below $0 at any point
  lowest: { date: string; p50: number; p10: number };
  nextPayday: string | null;
  riskDriver: ForecastEvent | null; // the biggest scheduled outflow just before the riskiest day
  scheduled: ForecastEvent[];
  everydaySpending: { dailyAverage: number; daysSampled: number };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
// Local calendar date (not toISOString, which is UTC and can shift the day).
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
// Calendar-day arithmetic, so a 23- or 25-hour daylight-saving day can't skip or repeat a date.
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

// Small seeded PRNG (mulberry32) so a forecast is repeatable for the same data.
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))));
  return sorted[idx];
}

const lastDayOfMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

/**
 * Pay on the 15th and the last day (semi-monthly) averages ~15 days apart, so
 * the detector files it under "biweekly"; projecting it every 14 days drifts by
 * a day or two each month. When a series' dates fall on two fixed days of the
 * month, return those days (31 meaning "last day of the month").
 */
export function semiMonthlyDays(dates: Date[]): [number, number] | null {
  if (dates.length < 4) return null;
  const doms = dates.map(d => (d.getDate() === lastDayOfMonth(d.getFullYear(), d.getMonth()) ? 31 : d.getDate()));
  const groups: number[][] = [];
  for (const v of [...doms].sort((a, b) => a - b)) {
    const g = groups.find(gr => Math.abs(gr[0] - v) <= 2);
    g ? g.push(v) : groups.push([v]);
  }
  if (groups.length !== 2 || groups.some(g => g.length < 2)) return null;
  const mode = (g: number[]) => [...g].sort((a, b) => g.filter(x => x === b).length - g.filter(x => x === a).length)[0];
  return [mode(groups[0]), mode(groups[1])];
}

/** Dates of a semi-monthly schedule strictly after `after` and up to `end`. */
function semiMonthlyDates(days: [number, number], after: Date, end: Date): Date[] {
  const out: Date[] = [];
  for (let y = after.getFullYear(), m = after.getMonth(); new Date(y, m, 1) <= end; m++) {
    for (const d of days) {
      const date = new Date(y, m, Math.min(d, lastDayOfMonth(y, m)));
      if (date > after && date <= end) out.push(date);
    }
  }
  return out.sort((a, b) => +a - +b);
}

export interface ForecastInput {
  startBalance: number;
  /** Transactions on the cash account(s) being forecast, ideally 6+ months. */
  txns: DetectTxn[];
  now: Date;
  horizonDays?: number;
  runs?: number;
  seed?: number;
}

export function buildCashFlowForecast({ startBalance, txns, now, horizonDays = 45, runs = 1000, seed = 42 }: ForecastInput): CashFlowForecast {
  const today = startOfDay(now);
  const horizonEnd = addDays(today, horizonDays);

  // ── Scheduled items ─────────────────────────────────────────────────────────
  const series = detectRecurring(txns.filter(t => t.type !== "transfer" && t.description))
    .filter(s => s.confidence >= 0.5 && s.frequency !== "daily");
  const scheduledKeys = new Set(series.map(s => s.key));
  const scheduled: ForecastEvent[] = [];
  for (const s of series) {
    const semi = s.frequency === "biweekly" ? semiMonthlyDays(s.history.map(h => h.date)) : null;
    if (semi) {
      for (const d of semiMonthlyDates(semi, today, horizonEnd)) scheduled.push({ date: isoDay(d), name: s.name, amount: s.amount, type: s.type });
      continue;
    }
    let next = startOfDay(s.nextDueDate);
    // A missed or late item is assumed to arrive on its next regular date.
    while (next <= today) next = startOfDay(advanceDate(next, s.frequency));
    while (next <= horizonEnd) {
      scheduled.push({ date: isoDay(next), name: s.name, amount: s.amount, type: s.type });
      next = startOfDay(advanceDate(next, s.frequency));
    }
  }
  scheduled.sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount);
  const netByDay = new Map<string, number>();
  for (const e of scheduled) netByDay.set(e.date, (netByDay.get(e.date) ?? 0) + (e.type === "income" ? e.amount : -e.amount));

  // ── Everyday spending: daily totals over the last 90 days ───────────────────
  const windowStart = addDays(today, -90);
  const daily = new Map<string, number>();
  for (let d = windowStart; d < today; d = addDays(d, 1)) daily.set(isoDay(d), 0);
  for (const t of txns) {
    if (t.type !== "expense" || !(t.amount > 0)) continue;
    const d = startOfDay(new Date(t.date));
    if (d < windowStart || d >= today) continue;
    if (scheduledKeys.has(normalizeDesc(t.description || ""))) continue;
    const k = isoDay(d);
    daily.set(k, (daily.get(k) ?? 0) + t.amount);
  }
  const dailyTotals = [...daily.values()];
  const dailyAverage = dailyTotals.length ? dailyTotals.reduce((s, v) => s + v, 0) / dailyTotals.length : 0;

  // ── Monte Carlo ─────────────────────────────────────────────────────────────
  const rand = seededRandom(seed);
  const byDay: number[][] = Array.from({ length: horizonDays }, () => []);
  let wentNegative = 0;
  const negativeOnDay = new Array(horizonDays).fill(0);
  for (let r = 0; r < runs; r++) {
    let bal = startBalance;
    let dipped = false;
    for (let i = 0; i < horizonDays; i++) {
      const key = isoDay(addDays(today, i + 1));
      bal += netByDay.get(key) ?? 0;
      if (dailyTotals.length) bal -= dailyTotals[Math.floor(rand() * dailyTotals.length)];
      byDay[i].push(bal);
      if (bal < 0) { dipped = true; negativeOnDay[i]++; }
    }
    if (dipped) wentNegative++;
  }

  const days: ForecastDay[] = byDay.map((vals, i) => {
    const sorted = [...vals].sort((a, b) => a - b);
    const date = isoDay(addDays(today, i + 1));
    return {
      date,
      p10: round2(percentile(sorted, 10)),
      p50: round2(percentile(sorted, 50)),
      p90: round2(percentile(sorted, 90)),
      belowZero: round2((negativeOnDay[i] / runs) * 100),
      events: scheduled.filter(e => e.date === date),
    };
  });

  const lowestDay = days.reduce((lo, d) => (d.p10 < lo.p10 ? d : lo), days[0]);

  // What causes the risk: the day the chance of being below $0 jumps the most
  // (or, with no risk, the lowest point), and the largest scheduled bill due
  // on that day or the two days before it.
  let pivot = lowestDay;
  let biggestJump = 0;
  days.forEach((d, i) => {
    const jump = d.belowZero - (i > 0 ? days[i - 1].belowZero : 0);
    if (jump > biggestJump) { biggestJump = jump; pivot = d; }
  });
  const [py, pm, pd] = pivot.date.split("-").map(Number);
  const windowFrom = isoDay(new Date(py, pm - 1, pd - 2));
  const riskDriver = scheduled
    .filter(e => e.type === "expense" && e.date >= windowFrom && e.date <= pivot.date)
    .sort((a, b) => b.amount - a.amount)[0] ?? null;

  return {
    startBalance: round2(startBalance),
    horizonDays,
    runs,
    days,
    overdraftProbability: round2((wentNegative / runs) * 100),
    lowest: { date: lowestDay.date, p50: lowestDay.p50, p10: lowestDay.p10 },
    nextPayday: scheduled.find(e => e.type === "income")?.date ?? null,
    riskDriver,
    scheduled,
    everydaySpending: { dailyAverage: round2(dailyAverage), daysSampled: dailyTotals.length },
  };
}
