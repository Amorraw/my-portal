// Subscription and bill price increases ("price creep"): for each recurring
// expense, compare the price now with the price it used to be. An increase is
// reported only once it has stuck (the last two charges are both at the new
// level), so a one-off extra charge doesn't count.
import type { RecurringSeries } from "../recurringDetect";

export interface PriceChange {
  name: string;
  category: string;
  frequency: string;
  oldPrice: number;
  newPrice: number;
  increase: number;      // per charge
  increasePct: number;
  since: string;         // ISO date of the first charge at the new price
  yearlyImpact: number;  // extra per year at the new price
  charges: { date: string; amount: number }[];
}

const PER_YEAR: Record<string, number> = { weekly: 52, biweekly: 26, monthly: 12, quarterly: 4, yearly: 1 };
const round2 = (n: number) => Math.round(n * 100) / 100;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Thresholds: at least $1 and 3% more per charge, so rounding and tax wobble aren't flagged. */
export function findPriceChanges(series: RecurringSeries[], minIncrease = 1, minPct = 3): PriceChange[] {
  const out: PriceChange[] = [];
  for (const s of series) {
    if (s.type !== "expense" || !PER_YEAR[s.frequency] || s.history.length < 4) continue;
    const h = s.history;
    const latest = h[h.length - 1].amount;
    const prevLatest = h[h.length - 2].amount;
    // The new level must have held for the last two charges (within 1%).
    if (Math.abs(latest - prevLatest) > Math.max(0.01 * latest, 0.01)) continue;

    // Walk back to the first charge at the new level; everything before is the old level.
    let firstNew = h.length - 1;
    while (firstNew > 0 && Math.abs(h[firstNew - 1].amount - latest) <= Math.max(0.01 * latest, 0.01)) firstNew--;
    const before = h.slice(0, firstNew).map(x => x.amount);
    if (before.length < 2) continue; // need an established old price
    const oldPrice = median(before);
    const increase = latest - oldPrice;
    const increasePct = oldPrice > 0 ? (increase / oldPrice) * 100 : 0;
    if (increase < minIncrease || increasePct < minPct) continue;

    out.push({
      name: s.name,
      category: s.category,
      frequency: s.frequency,
      oldPrice: round2(oldPrice),
      newPrice: round2(latest),
      increase: round2(increase),
      increasePct: round2(increasePct),
      since: h[firstNew].date.toISOString(),
      yearlyImpact: round2(increase * PER_YEAR[s.frequency]),
      charges: h.slice(-8).map(x => ({ date: x.date.toISOString(), amount: round2(x.amount) })),
    });
  }
  return out.sort((a, b) => b.yearlyImpact - a.yearlyImpact);
}
