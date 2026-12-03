/**
 * Account balance derivation — the single source of truth.
 *
 * `Account.balance` is a CACHE. The real balance is whatever the account's
 * transactions add up to, so every write path that touches transactions has to
 * bring the cached field back in line.
 *
 * This logic used to be copy-pasted into accounts.ts and transactions.ts, and
 * the seeder skipped it entirely: it created accounts with `balance: 0` and left
 * a comment saying they "only get corrected on the next GET /accounts". That
 * read-repair is what produced the bug this module exists to fix — see
 * `recalculateAllAccountBalances` below.
 */

import type { ClientSession } from "mongoose";
import { Account } from "../models/Account";
import { Transaction } from "../models/Transaction";

/**
 * Account types where a positive stored balance means money OWED, not money held.
 */
export const LIABILITY_TYPES = new Set([
  "credit-card",
  "line-of-credit",
  "student-loan",
  "mortgage",
  "auto-loan",
  "personal-loan",
]);

/**
 * How one transaction moves an account's balance.
 *
 * Transfers are 0 because both legs of a transfer are recorded separately; a
 * single transfer row would otherwise move one account without the other.
 * On a liability the sign inverts: paying a credit card (an expense) reduces
 * what you owe.
 */
export function getBalanceDelta(
  accountType: string,
  transactionType: "income" | "expense" | "transfer",
  amount: number
): number {
  if (transactionType === "transfer") return 0;
  const baseDelta = transactionType === "income" ? amount : -amount;
  return LIABILITY_TYPES.has(accountType) ? -baseDelta : baseDelta;
}

/**
 * The balance an account SHOULD have, derived from its transactions.
 *
 * For a liability, a statement balance (when one exists) wins over the derived
 * sum: it is the issuer's own figure, and the transaction history may not reach
 * far enough back to reconstruct it.
 */
export async function getRecalculatedAccountBalance(
  userId: string,
  accountId: string,
  accountType: string,
  session: ClientSession | null = null
): Promise<number> {
  const txns = await Transaction.find({ userId, accountId }).session(session);
  if (txns.length === 0) return 0;

  if (LIABILITY_TYPES.has(accountType)) {
    const latestStatementTxn = await Transaction.findOne({
      userId,
      accountId,
      statementBalance: { $ne: null },
    }).sort({ date: -1, createdAt: -1, _id: -1 }).session(session);

    if (latestStatementTxn && typeof (latestStatementTxn as any).statementBalance === "number") {
      return Math.max(0, (latestStatementTxn as any).statementBalance as number);
    }
  }

  return txns.reduce(
    (sum, txn) => sum + getBalanceDelta(accountType, txn.type as any, txn.amount),
    0
  );
}

/**
 * Recalculate one account and persist it if the cached value has drifted.
 * Returns the balance now stored, or null when the account doesn't exist.
 */
export async function recalculateAccountBalance(
  userId: string,
  accountId: string
): Promise<number | null> {
  const account = await Account.findOne({ _id: accountId, userId });
  if (!account) return null;

  const recalculated = await getRecalculatedAccountBalance(
    userId,
    accountId,
    account.type
  );

  if (account.balance !== recalculated) {
    account.balance = recalculated;
    await account.save();
  }
  return recalculated;
}

/**
 * Recalculate every account a user owns.
 *
 * Call this at the END of any bulk write that creates or replaces transactions
 * without maintaining balances as it goes — demo seeding, regeneration, and
 * snapshot restore all do exactly that.
 *
 * Why it matters: net worth (`n()` in routes/netWorth.ts) and the financial
 * snapshot read the CACHED `Account.balance`, while the Accounts page reads
 * GET /api/accounts, which repairs the cache as a side effect of listing. Right
 * after a demo seed the cache was still 0, so whichever request landed first
 * decided what the user saw: net worth came back short by the entire
 * account-assets total (observed live: +$89,870.91 against a true
 * +$217,232.27, a $127,361.36 gap), and only a reload — which re-fetched net
 * worth after GET /accounts had quietly repaired the cache — made it agree.
 *
 * Fixing it here rather than in the client is deliberate: no amount of
 * client-side re-fetching helps when the server's own answer is wrong at the
 * moment it is asked, and every other consumer (alerts, the scheduler, ML
 * exports) reads the same cache without going through the Accounts page.
 *
 * Accounts are processed in parallel; they don't touch each other's rows.
 */
export async function recalculateAllAccountBalances(userId: string): Promise<number> {
  const accounts = await Account.find({ userId });

  await Promise.all(
    accounts.map(async (account) => {
      const recalculated = await getRecalculatedAccountBalance(
        userId,
        account._id.toString(),
        account.type
      );
      if (account.balance !== recalculated) {
        account.balance = recalculated;
        await account.save();
      }
    })
  );

  return accounts.length;
}
