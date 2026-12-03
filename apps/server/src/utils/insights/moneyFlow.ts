// Where the money goes: averages the last few complete months of transactions
// into a flow from income sources, through take-home income, into spending
// groups and their largest categories. The web page draws it as a Sankey diagram.
import { GROUP_LABELS, GROUP_ORDER, spendingGroup, isInternalTransferIncome, type SpendingGroup } from "./spendingGroups";

export interface FlowTxn {
  type: "income" | "expense" | "transfer";
  amount: number;
  category?: string | null;
  date: Date | string;
}

export interface FlowCategory { name: string; monthly: number; }
export interface FlowGroup { key: SpendingGroup; label: string; monthly: number; categories: FlowCategory[]; }

export interface MoneyFlow {
  months: number;
  periodStart: string; // YYYY-MM, first month averaged
  periodEnd: string;   // YYYY-MM, last month averaged
  incomeSources: FlowCategory[];
  totalIncome: number;   // monthly average, internal transfers excluded
  groups: FlowGroup[];   // ordered "must pay" first
  totalOutflow: number;  // monthly average of every group, savings included
  unallocated: number;   // income left in the account (> 0) after all outflow
  shortfall: number;     // outflow not covered by income (> 0): drawn from savings or credit
  savingsRate: number;   // savings group as % of income
}

const MAX_CATEGORIES_PER_GROUP = 4;
const round2 = (n: number) => Math.round(n * 100) / 100;
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** The `months` complete calendar months before `now` (the current month is still in progress). */
export function flowWindow(now: Date, months: number): { start: Date; end: Date; startKey: string; endKey: string } {
  const start = new Date(now.getFullYear(), now.getMonth() - months, 1);
  const end = new Date(now.getFullYear(), now.getMonth(), 1); // exclusive
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return { start, end, startKey: monthKey(start), endKey: monthKey(last) };
}

function topCategories(totals: Map<string, number>, months: number, groupLabel: string): FlowCategory[] {
  const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const shown = sorted.slice(0, MAX_CATEGORIES_PER_GROUP);
  const rest = sorted.slice(MAX_CATEGORIES_PER_GROUP).reduce((s, [, v]) => s + v, 0);
  const out = shown.map(([name, v]) => ({ name, monthly: round2(v / months) }));
  if (rest > 0) out.push({ name: `Other ${groupLabel.toLowerCase()}`, monthly: round2(rest / months) });
  return out;
}

export function buildMoneyFlow(txns: FlowTxn[], now: Date, months = 3): MoneyFlow {
  const { start, end, startKey, endKey } = flowWindow(now, months);
  const income = new Map<string, number>();
  const byGroup = new Map<SpendingGroup, Map<string, number>>();

  for (const t of txns) {
    const d = new Date(t.date);
    if (d < start || d >= end || !(t.amount > 0)) continue;
    const category = (t.category ?? "").trim() || "Uncategorized";
    if (t.type === "income") {
      if (isInternalTransferIncome(category)) continue;
      income.set(category, (income.get(category) ?? 0) + t.amount);
    } else if (t.type === "expense") {
      const g = spendingGroup(category);
      const cats = byGroup.get(g) ?? new Map<string, number>();
      cats.set(category, (cats.get(category) ?? 0) + t.amount);
      byGroup.set(g, cats);
    }
  }

  const incomeSources = [...income.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, v]) => ({ name, monthly: round2(v / months) }));
  const totalIncome = round2(incomeSources.reduce((s, c) => s + c.monthly, 0));

  const groups: FlowGroup[] = GROUP_ORDER
    .filter(g => byGroup.has(g))
    .map(g => {
      const cats = byGroup.get(g)!;
      const total = [...cats.values()].reduce((s, v) => s + v, 0);
      return { key: g, label: GROUP_LABELS[g], monthly: round2(total / months), categories: topCategories(cats, months, GROUP_LABELS[g]) };
    });
  const totalOutflow = round2(groups.reduce((s, g) => s + g.monthly, 0));
  const savings = groups.find(g => g.key === "savings")?.monthly ?? 0;

  return {
    months,
    periodStart: startKey,
    periodEnd: endKey,
    incomeSources,
    totalIncome,
    groups,
    totalOutflow,
    unallocated: round2(Math.max(0, totalIncome - totalOutflow)),
    shortfall: round2(Math.max(0, totalOutflow - totalIncome)),
    savingsRate: totalIncome > 0 ? round2((savings / totalIncome) * 100) : 0,
  };
}
