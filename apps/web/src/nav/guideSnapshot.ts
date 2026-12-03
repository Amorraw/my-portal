/**
 * Live figures shown on a section landing page's cards.
 *
 * Pure and null-safe on purpose: the landing page already has the shared
 * financial data in context, so a card can show the user's own numbers without
 * any extra requests. A page with nothing meaningful to show (or no data yet)
 * returns an empty list and the card simply shows its static snapshot.
 */
import type { Debt, FinancialSnapshot, Goal, NetWorthCurrent } from "../types";

export interface SnapshotInputs {
  snapshot: FinancialSnapshot | null;
  netWorth: NetWorthCurrent | null;
  debts: Debt[];
  goals: Goal[];
}

export interface SnapshotStat {
  label: string;
  value: string;
  /** "bad" tints a negative figure; omitted means neutral. */
  tone?: "bad";
}

const money = (n: number): string =>
  new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 })
    .format(isFinite(n) ? n : 0);

const percent = (n: number): string => `${(isFinite(n) ? n : 0).toFixed(1)}%`;

const signed = (label: string, n: number): SnapshotStat => ({
  label,
  value: money(n),
  tone: n < 0 ? "bad" : undefined,
});

export function liveStats(to: string, d: SnapshotInputs): SnapshotStat[] {
  const { snapshot, netWorth, debts, goals } = d;

  switch (to) {
    case "/":
      return snapshot
        ? [
            signed("Net worth", snapshot.netWorth),
            signed("Cash flow this month", snapshot.monthlyCashFlow),
            { label: "Savings rate", value: percent(snapshot.savingsRate) },
          ]
        : [];

    case "/net-worth":
      return netWorth
        ? [
            { label: "Assets", value: money(netWorth.totalAssets) },
            { label: "Liabilities", value: money(netWorth.totalLiabilities) },
            signed("Net worth", netWorth.netWorth),
          ]
        : [];

    case "/accounts": {
      if (!netWorth) return [];
      const a = netWorth.breakdown.assets;
      const l = netWorth.breakdown.liabilities;
      return [
        { label: "Cash", value: money(a.cash) },
        { label: "Credit cards owed", value: money(l.creditCard) },
      ];
    }

    case "/transactions":
    case "/budgets":
    case "/spending-heatmap":
      return snapshot
        ? [
            { label: "Income this month", value: money(snapshot.monthlyIncome) },
            { label: "Spending this month", value: money(snapshot.monthlyExpenses) },
          ]
        : [];

    case "/debts": {
      if (debts.length === 0) return [];
      const total = debts.reduce((s, x) => s + x.currentBalance, 0);
      const highest = [...debts].sort((a, b) => b.interestRate - a.interestRate)[0];
      return [
        { label: "Total owed", value: money(total) },
        { label: "Debts tracked", value: String(debts.length) },
        { label: "Highest rate", value: `${highest.name} at ${percent(highest.interestRate)}` },
      ];
    }

    case "/debt-optimization": {
      const open = debts.filter(x => x.currentBalance > 0);
      if (open.length === 0) return [];
      const byRate = [...open].sort((a, b) => b.interestRate - a.interestRate)[0];
      const byBalance = [...open].sort((a, b) => a.currentBalance - b.currentBalance)[0];
      return [
        { label: "Avalanche starts with", value: byRate.name },
        { label: "Snowball starts with", value: byBalance.name },
      ];
    }

    case "/goals": {
      if (goals.length === 0) return [];
      const avg = goals.reduce((s, g) => s + (g.progressPercentage || 0), 0) / goals.length;
      return [
        { label: "Goals", value: String(goals.length) },
        { label: "Average progress", value: percent(avg) },
      ];
    }

    case "/path-forward":
      return snapshot
        ? [
            { label: "Emergency fund", value: `${(isFinite(snapshot.emergencyFundMonths) ? snapshot.emergencyFundMonths : 0).toFixed(1)} months` },
            signed("Cash flow this month", snapshot.monthlyCashFlow),
          ]
        : [];

    case "/investment-recommendations":
    case "/etf-portfolios":
    case "/portfolio-rebalancing":
    case "/investment-performance":
      return netWorth
        ? [{ label: "Investments", value: money(netWorth.breakdown.assets.investments) }]
        : [];

    case "/properties":
      return netWorth
        ? [
            { label: "Real estate", value: money(netWorth.breakdown.assets.realEstate) },
            { label: "Mortgages", value: money(netWorth.breakdown.liabilities.mortgages) },
          ]
        : [];

    case "/financial-planning":
      return snapshot
        ? [
            { label: "Savings rate", value: percent(snapshot.savingsRate) },
            signed("Net worth", snapshot.netWorth),
          ]
        : [];

    default:
      return [];
  }
}
