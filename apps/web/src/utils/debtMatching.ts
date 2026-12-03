// Client-side mirror of server/src/utils/debtMatching.ts.
//
// Demo seeding — and the "Import from Accounts" flow on the Debts page —
// creates a Debt document for every liability Account. Any total that sums
// liability Account.balance AND Debt.currentBalance must therefore exclude the
// accounts already tracked as debts, or the same real-world debt is counted
// twice.
//
// Keep the matching semantics identical to the server copy: if the two drift,
// the Accounts page and the Net Worth page will disagree again.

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
