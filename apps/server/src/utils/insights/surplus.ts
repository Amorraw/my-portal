// Monthly surplus history: income (not counting money moved in from your own
// accounts) minus spending (not counting money moved out to savings). Debt
// payments count as spending, since they're obligations. Used to judge how
// reliably a planned goal contribution can actually be made.
import { spendingGroup, isInternalTransferIncome } from "./spendingGroups";

export interface SurplusTxn { type: string; amount: number; category?: string | null; date: Date | string; }

/** One surplus per calendar month from `from`, for `months` months (months with no data are skipped). */
export function monthlySurpluses(txns: SurplusTxn[], from: Date, months: number): number[] {
  const key = (d: Date) => d.getFullYear() * 12 + d.getMonth();
  const start = key(from);
  const income = new Array(months).fill(0), spend = new Array(months).fill(0), seen = new Array(months).fill(false);
  for (const t of txns) {
    const i = key(new Date(t.date)) - start;
    if (i < 0 || i >= months || !(t.amount > 0)) continue;
    if (t.type === "income" && !isInternalTransferIncome(t.category)) { income[i] += t.amount; seen[i] = true; }
    if (t.type === "expense" && spendingGroup(t.category) !== "savings") { spend[i] += t.amount; seen[i] = true; }
  }
  return income.map((v, i) => Math.round((v - spend[i]) * 100) / 100).filter((_, i) => seen[i]);
}
