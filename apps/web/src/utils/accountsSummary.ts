// Summary cards for the Accounts page "Bank & Everyday" tab.
//
// Kept as a pure function so the *scope* of each figure is stated in one place
// and can be asserted in tests. Two distinct questions are answered here, and
// conflating them is what made this bar misleading:
//
//   1. "What do my accounts add up to?"  — account balances and tracked debts
//      only. Real estate is not an account, so it is absent. This is the
//      ACCOUNTS BALANCE, and it is deliberately NOT net worth.
//   2. "What am I actually worth?"       — assets including property, minus
//      liabilities. That figure is owned by the server's calcNetWorth() and is
//      read here straight off /net-worth/current via FinancialDataContext.
//
// Figure 2 is never recomputed on the client. Re-deriving it here would give
// the Accounts page its own net-worth implementation, free to drift from the
// Net Worth page's — which is precisely the class of bug this bar already had.

import { fmtMoney, formatSignedBalance } from "./formatters";
import type { BankTotals } from "./bankTotals";

export interface SummaryCard {
  label: string;
  value: string;
  /** Semantic tone; the component maps it to a colour. */
  tone: "asset" | "liability" | "neutral" | "positive" | "negative";
  /** Scope note surfaced as a tooltip, so a figure can't be read out of context. */
  hint?: string;
}

/** Shape this needs from NetWorthCurrent — narrowed so tests don't build the whole object. */
export interface NetWorthSummary {
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
  breakdown?: { assets?: { realEstate?: number } };
}

const money = (n: number) => fmtMoney(Math.abs(isFinite(n) ? n : 0));

function signed(n: number): { value: string; tone: "positive" | "negative" | "neutral" } {
  const { display, isNegative, isZero } = formatSignedBalance(n, false, "cents");
  return { value: display, tone: isZero ? "neutral" : isNegative ? "negative" : "positive" };
}

export function buildAccountsSummaryCards(
  totals: BankTotals,
  accountCount: number,
  netWorth: NetWorthSummary | null,
): SummaryCard[] {
  const balance = signed(totals.net);
  const realEstate = netWorth?.breakdown?.assets?.realEstate ?? 0;

  const cards: SummaryCard[] = [
    {
      label: "Account Assets",
      value: money(totals.assets),
      tone: "asset",
      hint: "Chequing, savings and registered account balances. Property is not an account — see Total Net Worth.",
    },
    {
      label: "Total Liabilities",
      value: money(totals.liabilities),
      tone: "liability",
      hint: "Credit cards, loans and mortgage balances. A liability account tracked as a debt is counted once.",
    },
    {
      label: "Accounts Balance",
      value: balance.value,
      tone: balance.tone,
      hint: "Account assets minus liabilities. Excludes property, so this is not your net worth.",
    },
  ];

  // Only offer the net-worth comparison once the server figure has loaded;
  // a placeholder here would read as "$0 net worth", which is worse than absent.
  if (netWorth) {
    const nw = signed(netWorth.netWorth);
    cards.push({
      label: "Total Net Worth",
      value: nw.value,
      tone: nw.tone,
      hint:
        realEstate > 0
          ? `Includes ${money(realEstate)} of property. Matches the Net Worth page.`
          : "Everything you own minus everything you owe. Matches the Net Worth page.",
    });
  }

  cards.push({ label: "Accounts", value: String(accountCount), tone: "neutral" });
  return cards;
}
