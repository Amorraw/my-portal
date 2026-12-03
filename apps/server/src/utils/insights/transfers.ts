// Credit-card (and line-of-credit) payments are transfers, not spending, when
// the purchases on that card are already recorded as expenses: counting both
// the $596 of groceries bought on the Visa and the $500 payment to the Visa
// counts the same money twice. Loan and mortgage payments are different: the
// borrowed money was never recorded as spending, so the payment is the outflow.
//
// A payment is recognised by its two sides: an expense on one account and an
// income of the same amount within 3 days on a revolving account that also has
// purchases of its own.

export const REVOLVING_TYPES = new Set(["credit-card", "line-of-credit"]);

export interface AccountTxn {
  _id?: any;
  type: string;
  amount: number;
  date: Date | string;
  accountId?: any;
  category?: string | null;
}

const MATCH_DAYS = 3;
const DAY = 86_400_000;

/** Ids of expenses that pay off revolving accounts whose purchases are already counted. */
export function revolvingPaymentIds(txns: AccountTxn[], accountTypeById: Map<string, string>): Set<string> {
  const typeOf = (t: AccountTxn) => accountTypeById.get(String(t.accountId)) ?? "";
  const withPurchases = new Set(
    txns.filter(t => t.type === "expense" && REVOLVING_TYPES.has(typeOf(t))).map(t => String(t.accountId)),
  );
  const received = txns.filter(t => t.type === "income" && withPurchases.has(String(t.accountId)));
  const candidates = txns.filter(t => t.type === "expense" && !REVOLVING_TYPES.has(typeOf(t)));

  const used = new Set<string>();
  const ids = new Set<string>();
  for (const r of received) {
    const rd = +new Date(r.date);
    const match = candidates.find(c =>
      !used.has(String(c._id)) &&
      Math.abs(c.amount - r.amount) < 0.01 &&
      Math.abs(+new Date(c.date) - rd) <= MATCH_DAYS * DAY,
    );
    if (match) { used.add(String(match._id)); ids.add(String(match._id)); }
  }
  return ids;
}

/** The transactions without card/LOC payments whose purchases are already counted. */
export function dropRevolvingPayments<T extends AccountTxn>(txns: T[], accountTypeById: Map<string, string>): T[] {
  const ids = revolvingPaymentIds(txns, accountTypeById);
  return ids.size ? txns.filter(t => !ids.has(String(t._id))) : txns;
}
