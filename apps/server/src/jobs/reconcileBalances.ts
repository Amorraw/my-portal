// Nightly balance check: every account's cached balance against what its
// transactions add up to. The ledger keeps them equal on every write; this
// catches anything that slipped past it (a standalone database where a write
// failed part-way, a direct database edit, a bug), logs it, and repairs it.
import { Account } from "../models/Account";
import { reconcileAccount, Reconciled } from "../utils/ledger";

export interface ReconcileSummary {
  checked: number;
  repaired: Reconciled[];
  failed: number;
}

export async function reconcileAllBalances(): Promise<ReconcileSummary> {
  const accounts = await Account.find({}, { _id: 1, userId: 1 }).lean();
  const summary: ReconcileSummary = { checked: 0, repaired: [], failed: 0 };

  for (const acct of accounts) {
    try {
      const result = await reconcileAccount(String(acct.userId), String(acct._id));
      if (!result) continue;
      summary.checked++;
      if (result.drifted) {
        summary.repaired.push(result);
        console.warn(
          `[balance check] account ${result.accountId} (user ${acct.userId}): cached ${result.before.toFixed(2)}, ` +
          `transactions say ${result.after.toFixed(2)} — repaired`,
        );
      }
    } catch (err) {
      summary.failed++;
      console.error(`[balance check] account ${acct._id} could not be checked:`, err);
    }
  }

  console.log(`[balance check] ${summary.checked} accounts checked, ${summary.repaired.length} repaired, ${summary.failed} failed`);
  return summary;
}
