// Totals for the Accounts page "Bank & Everyday" tab.
//
// Extracted as a pure function so the de-duplication rule is unit-testable and
// so it can be compared against the server's calcNetWorth() in one place.

import { LIABILITY_TYPES } from "./constants";
import { debtNameSet, matchesTrackedDebt } from "./debtMatching";

export interface BankTotalsAccount {
  name: string;
  type: string;
  balance: number;
}

export interface BankTotalsDebt {
  name: string;
  currentBalance: number;
}

export interface BankTotals {
  assets: number;
  liabilities: number;
  net: number;
}

/**
 * Sum bank-tab assets and liabilities.
 *
 * Liability balances are stored as positive magnitudes owed (verified against
 * the API: a $14,504.69 credit-card balance is stored as +14504.69), so they
 * are added, not subtracted, and `net = assets - liabilities`.
 *
 * A liability account whose name matches a tracked Debt is counted only once —
 * via the Debt entry — mirroring the server's calcNetWorth(). Summing both is
 * what made this page report double the real liability figure.
 */
export function computeBankTotals(
  accounts: BankTotalsAccount[],
  debts: BankTotalsDebt[],
): BankTotals {
  const trackedNames = debtNameSet(debts);

  let assets = 0;
  let liabilities = 0;

  for (const acct of accounts) {
    const balance = isFinite(acct.balance) ? acct.balance : 0;
    if (!LIABILITY_TYPES.has(acct.type)) {
      assets += balance;
      continue;
    }
    // Already represented by a Debt entry below — don't count it twice.
    if (matchesTrackedDebt(acct.name, trackedNames)) continue;
    liabilities += Math.abs(balance);
  }

  for (const debt of debts) {
    liabilities += isFinite(debt.currentBalance) ? Math.abs(debt.currentBalance) : 0;
  }

  return { assets, liabilities, net: assets - liabilities };
}
