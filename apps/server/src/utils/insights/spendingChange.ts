// "Why did spending change?" For each category, compares the latest complete
// month with the average month in the six before it, and splits the change
// into two parts that add up exactly:
//   frequency effect = (purchases now − usual purchases) × usual purchase size
//   size effect      = purchases now × (purchase size now − usual purchase size)
// It also finds when a lasting rise began: the earliest recent month from which
// spending stayed above its usual range (mean + 1 standard deviation).
import { spendingGroup } from "./spendingGroups";

export interface ChangeTxn { type: string; amount: number; category?: string | null; date: Date | string; }

export interface CategoryChange {
  category: string;
  thisMonth: number;
  usual: number;            // average month in the baseline
  change: number;           // thisMonth − usual (= frequencyEffect + sizeEffect)
  changePct: number | null;
  count: number;            // purchases this month
  usualCount: number;       // average purchases per baseline month
  avgSize: number;          // average purchase this month
  usualAvgSize: number;
  frequencyEffect: number;
  sizeEffect: number;
  since: string | null;     // YYYY-MM a lasting rise began, if any
  explanation: string;
}

export interface SpendingChange {
  month: string;            // YYYY-MM analysed
  baselineFrom: string;
  baselineTo: string;
  totalThisMonth: number;
  totalUsual: number;
  changes: CategoryChange[]; // largest absolute change first
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const money = (n: number) => `$${Math.round(Math.abs(n)).toLocaleString("en-CA")}`;
const monthName = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-CA", { month: "short", year: "numeric" });
};

function describe(c: Omit<CategoryChange, "explanation">): string {
  const dir = c.change >= 0 ? "up" : "down";
  const parts: string[] = [];
  const countDiff = c.count - c.usualCount;
  if (Math.abs(c.frequencyEffect) >= 1) {
    const n = Math.abs(Math.round(countDiff * 10) / 10);
    parts.push(`${n} ${countDiff >= 0 ? "more" : "fewer"} purchase${n === 1 ? "" : "s"} (${c.frequencyEffect >= 0 ? "+" : "−"}${money(c.frequencyEffect)})`);
  }
  if (Math.abs(c.sizeEffect) >= 1) {
    parts.push(`${c.sizeEffect >= 0 ? "bigger" : "smaller"} purchases, ${money(c.avgSize)} vs ${money(c.usualAvgSize)} on average (${c.sizeEffect >= 0 ? "+" : "−"}${money(c.sizeEffect)})`);
  }
  const why = parts.length ? `: ${parts.join(" and ")}` : "";
  const since = c.since ? ` Higher than usual every month since ${monthName(c.since)}.` : "";
  return `${c.category} ${dir} ${money(c.change)}${why}.${since}`;
}

export function buildSpendingChange(txns: ChangeTxn[], now: Date, baselineMonths = 6, minChange = 20): SpendingChange {
  const target = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const months: string[] = [];
  for (let i = baselineMonths; i >= 1; i--) months.push(ym(new Date(target.getFullYear(), target.getMonth() - i, 1)));
  const targetKey = ym(target);

  // Per category, per month: total and count of purchases.
  const stats = new Map<string, Map<string, { total: number; count: number }>>();
  for (const t of txns) {
    if (t.type !== "expense" || !(t.amount > 0)) continue;
    const category = (t.category ?? "").trim() || "Uncategorized";
    const g = spendingGroup(category);
    if (g === "savings" || g === "debt") continue; // transfers, not spending
    const key = ym(new Date(t.date));
    if (key !== targetKey && !months.includes(key)) continue;
    const byMonth = stats.get(category) ?? new Map();
    const s = byMonth.get(key) ?? { total: 0, count: 0 };
    s.total += t.amount; s.count += 1;
    byMonth.set(key, s);
    stats.set(category, byMonth);
  }

  const changes: CategoryChange[] = [];
  let totalThisMonth = 0, totalUsual = 0;
  for (const [category, byMonth] of stats) {
    const now_ = byMonth.get(targetKey) ?? { total: 0, count: 0 };
    const base = months.map(m => byMonth.get(m) ?? { total: 0, count: 0 });
    const usual = base.reduce((s, b) => s + b.total, 0) / baselineMonths;
    const usualCount = base.reduce((s, b) => s + b.count, 0) / baselineMonths;
    const usualAvgSize = usualCount > 0 ? usual / usualCount : 0;
    const avgSize = now_.count > 0 ? now_.total / now_.count : 0;
    totalThisMonth += now_.total;
    totalUsual += usual;

    // Exact split: Δ = (n − n̄)·s̄ + n·(s − s̄). With no usual purchases, it's all frequency.
    const frequencyEffect = usualCount > 0 ? (now_.count - usualCount) * usualAvgSize : now_.total;
    const sizeEffect = usualCount > 0 ? now_.count * (avgSize - usualAvgSize) : 0;
    const change = now_.total - usual;
    if (Math.abs(change) < minChange) continue;

    // When did a lasting rise start? Earliest month whose total, and every month after
    // it including the target, sits above mean + 1 sd of the months before it.
    let since: string | null = null;
    if (change > 0) {
      const series = [...base.map(b => b.total), now_.total];
      const keys = [...months, targetKey];
      for (let i = 2; i < series.length; i++) {
        const prior = series.slice(0, i);
        const mean = prior.reduce((s, v) => s + v, 0) / prior.length;
        const sd = Math.sqrt(prior.reduce((s, v) => s + (v - mean) ** 2, 0) / prior.length);
        if (series.slice(i).every(v => v > mean + Math.max(sd, 0.05 * mean))) { since = keys[i]; break; }
      }
      if (since === targetKey) since = null; // just this month: not a lasting shift yet
    }

    const c = {
      category,
      thisMonth: round2(now_.total),
      usual: round2(usual),
      change: round2(change),
      changePct: usual > 0 ? round2((change / usual) * 100) : null,
      count: now_.count,
      usualCount: round2(usualCount),
      avgSize: round2(avgSize),
      usualAvgSize: round2(usualAvgSize),
      frequencyEffect: round2(frequencyEffect),
      sizeEffect: round2(sizeEffect),
      since,
    };
    changes.push({ ...c, explanation: describe(c) });
  }
  changes.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));

  return {
    month: targetKey,
    baselineFrom: months[0],
    baselineTo: months[months.length - 1],
    totalThisMonth: round2(totalThisMonth),
    totalUsual: round2(totalUsual),
    changes,
  };
}
