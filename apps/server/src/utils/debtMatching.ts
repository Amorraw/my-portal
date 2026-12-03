// Shared fuzzy name-match used to tell whether a liability Account is already
// tracked as a Debt document, so callers don't double-count the same real-world
// debt once via Account.balance and again via Debt.currentBalance.

export function matchesTrackedDebt(accountName: string, debtNames: Set<string>): boolean {
  const aName = accountName.toLowerCase().trim();
  for (const n of debtNames) {
    if (n === aName || n.includes(aName) || aName.includes(n)) return true;
  }
  return false;
}

export function debtNameSet(debts: { name: string }[]): Set<string> {
  return new Set(debts.map((d) => d.name.toLowerCase().trim()));
}

/**
 * The liability-account type that produced this Debt, found by the same
 * fuzzy name match as matchesTrackedDebt — or null if no account matches
 * (a debt entered by hand, with nothing behind it).
 *
 * Exists because the Debt model's `type` enum has no "line-of-credit" value:
 * DEBT_DEFAULTS (routes/debts.ts) maps a line-of-credit account to
 * `debtType: "other"` when it's auto-imported, so once tracked, a LOC is
 * indistinguishable from any other miscellaneous debt by `type` alone. This
 * recovers the real category from the account it came from, so net worth's
 * breakdown (routes/netWorth.ts) can still show it as a line of credit
 * instead of silently folding it into "Other Liabilities".
 */
export function originatingAccountType(
  debtName: string,
  accounts: { name: string; type: string }[]
): string | null {
  const dName = debtName.toLowerCase().trim();
  for (const a of accounts) {
    const aName = a.name.toLowerCase().trim();
    if (aName === dName || aName.includes(dName) || dName.includes(aName)) return a.type;
  }
  return null;
}
