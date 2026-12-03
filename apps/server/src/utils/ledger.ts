/**
 * The ledger: the one place that writes transactions together with the
 * account balances they move.
 *
 * `Account.balance` is a cache of what an account's transactions add up to
 * (see accountBalances.ts). Every route used to keep that cache in step on its
 * own, as separate writes: save the transaction, then read the account, add
 * the change in JavaScript and save it back. A failure between the two left
 * the balance wrong, and two requests at once could each read the same
 * balance and overwrite the other's change. Some paths (PDF import, posting a
 * recurring item) never updated the balance at all.
 *
 * Here every change runs inside one MongoDB transaction, so the rows and the
 * balances are committed together or not at all, and balances move with an
 * atomic `$inc`. Concurrent changes to the same account conflict inside the
 * database and are retried by `withTransaction`, never lost.
 *
 * Transactions need a replica set. Atlas is one, and the embedded Mongo
 * (desktop app, dev fallback) is started as a one-member set (db.ts). On a
 * standalone server, such as a plain local mongod, the same writes run
 * without a transaction; `$inc` still prevents lost updates, and if anything
 * fails partway the affected balances are recalculated from the transactions.
 *
 * Usage:
 *   const [txn] = await withLedger(userId, (ledger) => ledger.post([input]));
 *
 * A write that may be retried (an import, a recurring post) gives each row an
 * `idempotencyKey`. The key is unique per user, so a repeat of the same write
 * is refused with a 409 instead of being recorded twice.
 */
import mongoose, { ClientSession } from "mongoose";
import { Account } from "../models/Account";
import { Transaction } from "../models/Transaction";
import {
  LIABILITY_TYPES,
  getBalanceDelta,
  getRecalculatedAccountBalance,
  recalculateAccountBalance,
} from "./accountBalances";

/** An error with the HTTP status a route should answer with. */
export class LedgerError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "LedgerError";
  }
}

export interface TxnInput {
  accountId: unknown;
  type: unknown;
  amount: unknown;
  category?: unknown;
  description?: unknown;
  date?: unknown;
  source?: unknown;
  statementBalance?: unknown;
  plaidTransactionId?: unknown;
  plaidAccountId?: unknown;
  idempotencyKey?: unknown;
}

interface ValidTxn {
  accountId: string;
  type: "income" | "expense" | "transfer";
  amount: number;
  category?: string;
  description?: string;
  date?: Date;
  source?: string;
  statementBalance?: number | null;
  plaidTransactionId?: string;
  plaidAccountId?: string;
  idempotencyKey?: string;
}

const TXN_TYPES = new Set(["income", "expense", "transfer"]);

/**
 * Checks and normalises one transaction before anything is written. An amount
 * that isn't a finite, non-negative number used to reach `$inc` as NaN and
 * leave the account's balance as NaN for good.
 */
export function validateTxn(input: TxnInput): ValidTxn {
  const accountId = String(input.accountId ?? "");
  if (!mongoose.isValidObjectId(accountId)) throw new LedgerError(400, "A valid account ID is required");
  if (!TXN_TYPES.has(String(input.type))) throw new LedgerError(400, "Type must be income, expense or transfer");
  const amount = typeof input.amount === "string" && input.amount.trim() === "" ? NaN : Number(input.amount);
  if (!Number.isFinite(amount) || amount < 0) throw new LedgerError(400, "Amount must be a number of zero or more");

  const out: ValidTxn = { accountId, type: input.type as ValidTxn["type"], amount };
  if (input.date !== undefined && input.date !== null && input.date !== "") {
    const date = new Date(input.date as any);
    if (Number.isNaN(date.getTime())) throw new LedgerError(400, "Date is not valid");
    out.date = date;
  }
  if (input.category !== undefined) out.category = input.category == null ? undefined : String(input.category);
  if (input.description !== undefined) out.description = input.description == null ? undefined : String(input.description);
  if (input.source !== undefined) out.source = String(input.source);
  if (input.plaidTransactionId != null) out.plaidTransactionId = String(input.plaidTransactionId);
  if (input.plaidAccountId != null) out.plaidAccountId = String(input.plaidAccountId);
  if (input.idempotencyKey != null) out.idempotencyKey = String(input.idempotencyKey);
  if (input.statementBalance !== undefined) {
    const sb = input.statementBalance === null ? null : Number(input.statementBalance);
    if (sb !== null && !Number.isFinite(sb)) throw new LedgerError(400, "Statement balance is not valid");
    out.statementBalance = sb;
  }
  return out;
}

// Whether the connected server can run multi-document transactions, asked
// once per client (tests and the desktop app can reconnect to another server).
const transactionSupport = new WeakMap<object, Promise<boolean>>();

export function supportsTransactions(): Promise<boolean> {
  const client = mongoose.connection.getClient();
  let known = transactionSupport.get(client);
  if (!known) {
    known = mongoose.connection.db!.admin().command({ hello: 1 })
      .then((hello) => Boolean(hello.setName) || hello.msg === "isdbgrid")
      .catch(() => false);
    transactionSupport.set(client, known);
  }
  return known;
}

/** A unique-index violation on `field`. */
function isDuplicateKey(err: any, field: string): boolean {
  // insertMany reports per-row failures in writeErrors.
  const errors = [err, ...(err?.writeErrors ?? []).map((w: any) => w.err ?? w)];
  return errors.some((e) => e?.code === 11000
    && (field in (e.keyPattern ?? {}) || String(e.errmsg ?? e.message ?? "").includes(field)));
}

/** Accounts touched by a change, and how their cached balance should follow. */
export class Ledger {
  private accounts = new Map<string, { type: string } | null>();
  private deltas = new Map<string, number>();
  private recalc = new Set<string>();

  constructor(readonly userId: string, readonly session: ClientSession | null) {}

  /** Mongoose options carrying this ledger's session, for extra writes in the same transaction. */
  get opts() {
    return this.session ? { session: this.session } : {};
  }

  /** Every account whose balance this change moves. */
  get touched(): string[] {
    return [...new Set([...this.deltas.keys(), ...this.recalc])];
  }

  /** The user's account, or null when it doesn't exist or isn't theirs. */
  private async accountOrNull(accountId: string) {
    if (!this.accounts.has(accountId)) {
      const acct = mongoose.isValidObjectId(accountId)
        ? await Account.findOne({ _id: accountId, userId: this.userId }, { type: 1 }).session(this.session).lean()
        : null;
      this.accounts.set(accountId, acct ? { type: acct.type } : null);
    }
    return this.accounts.get(accountId)!;
  }

  private async account(accountId: string, notFound = "Account not found") {
    const acct = await this.accountOrNull(accountId);
    if (!acct) throw new LedgerError(404, notFound);
    return acct;
  }

  private move(accountId: string, delta: number) {
    this.deltas.set(accountId, (this.deltas.get(accountId) ?? 0) + delta);
  }

  /** Records new transactions on the user's accounts. */
  async post(inputs: TxnInput[]) {
    const rows = inputs.map(validateTxn);
    for (const row of rows) {
      const acct = await this.account(row.accountId);
      this.move(row.accountId, getBalanceDelta(acct.type, row.type, row.amount));
    }
    if (rows.length === 0) return [];
    try {
      return await Transaction.insertMany(rows.map((row) => ({ ...row, userId: this.userId })), this.opts);
    } catch (err: any) {
      if (isDuplicateKey(err, "idempotencyKey")) throw new LedgerError(409, "Already recorded");
      throw err;
    }
  }

  /**
   * Changes one transaction. Fields left undefined keep their current value,
   * and the balance moves by the difference, on both accounts if it moved.
   */
  async update(id: string, patch: Partial<TxnInput>) {
    if (!mongoose.isValidObjectId(id)) throw new LedgerError(404, "Transaction not found");
    const old = await Transaction.findOne({ _id: id, userId: this.userId }).session(this.session);
    if (!old) throw new LedgerError(404, "Transaction not found");

    const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    const next = validateTxn({
      accountId: old.accountId.toString(), type: old.type, amount: old.amount,
      ...defined,
    });
    const oldAccountId = old.accountId.toString();
    const newAccount = await this.account(next.accountId, next.accountId === oldAccountId ? "Account not found" : "New account not found");

    const oldAccount = await this.accountOrNull(oldAccountId);
    if (oldAccount) this.move(oldAccountId, -getBalanceDelta(oldAccount.type, old.type, old.amount));
    this.move(next.accountId, getBalanceDelta(newAccount.type, next.type, next.amount));

    const { accountId, ...fields } = next;
    return Transaction.findOneAndUpdate(
      { _id: id, userId: this.userId },
      { $set: { ...fields, accountId: new mongoose.Types.ObjectId(accountId) } },
      { returnDocument: "after", runValidators: true, ...this.opts },
    );
  }

  /**
   * Deletes the user's transactions matching `filter`. The affected accounts
   * are recalculated from what remains rather than adjusted, so deleting also
   * repairs a balance that had drifted. `alsoRecalculate` adds accounts to
   * recalculate even if nothing was deleted from them.
   */
  async remove(filter: Record<string, unknown>, alsoRecalculate: string[] = []) {
    const victims = await Transaction.find({ ...filter, userId: this.userId }, { accountId: 1 }).session(this.session).lean();
    for (const v of victims) this.recalc.add(v.accountId.toString());
    for (const id of alsoRecalculate) this.recalc.add(id);
    if (victims.length === 0) return 0;
    const result = await Transaction.deleteMany({ _id: { $in: victims.map((v) => v._id) }, userId: this.userId }, this.opts);
    return result.deletedCount ?? 0;
  }

  /** Brings every touched account's cached balance in line. Called by withLedger. */
  async flush() {
    for (const accountId of this.touched) {
      const acct = await this.accountOrNull(accountId);
      if (!acct) continue;
      // A card or loan with an imported statement balance takes that figure,
      // not the sum of its rows (accountBalances.ts), so it's recalculated.
      const anchored = LIABILITY_TYPES.has(acct.type)
        && await Transaction.exists({ userId: this.userId, accountId, statementBalance: { $ne: null } }).session(this.session);
      if (this.recalc.has(accountId) || anchored) {
        const balance = await getRecalculatedAccountBalance(this.userId, accountId, acct.type, this.session);
        await Account.updateOne({ _id: accountId, userId: this.userId }, { $set: { balance } }, this.opts);
      } else {
        const delta = this.deltas.get(accountId) ?? 0;
        if (delta !== 0) await Account.updateOne({ _id: accountId, userId: this.userId }, { $inc: { balance: delta } }, this.opts);
      }
    }
  }
}

/**
 * Runs `work` against a fresh Ledger and commits its transactions and the
 * balance changes together. `work` may run more than once: `withTransaction`
 * retries on a write conflict (two changes to one account at once), so it
 * must do all its reads and writes through the ledger's session.
 */
export async function withLedger<T>(userId: string, work: (ledger: Ledger) => Promise<T>): Promise<T> {
  let lastLedger: Ledger | null = null;
  const run = async (session: ClientSession | null) => {
    const ledger = new Ledger(userId, session);
    lastLedger = ledger;
    const result = await work(ledger);
    await ledger.flush();
    return result;
  };

  if (await supportsTransactions()) {
    const session = await mongoose.startSession();
    try {
      let result!: T;
      await session.withTransaction(async () => { result = await run(session); });
      return result;
    } finally {
      await session.endSession();
    }
  }

  try {
    return await run(null);
  } catch (err) {
    // No transaction to roll back: whatever was written stays, so make the
    // affected balances agree with it before reporting the failure.
    for (const accountId of (lastLedger as Ledger | null)?.touched ?? []) {
      await recalculateAccountBalance(userId, accountId).catch((e) => console.error("Ledger repair failed:", e));
    }
    throw err;
  }
}

// Differences below this are floating-point noise from summing cents, not drift.
const DRIFT_TOLERANCE = 0.005;

export interface Reconciled {
  accountId: string;
  before: number;
  after: number;
  /** True when the cached balance was off by more than rounding and was repaired. */
  drifted: boolean;
}

/**
 * Makes one account's cached balance equal what its transactions add up to.
 *
 * Reading the transactions and writing the balance as two steps would race a
 * ledger write landing in between, overwriting its change. On a replica set
 * both steps run in one transaction: a concurrent ledger write conflicts and
 * the check reruns. On a standalone server the write only applies if the
 * cached balance is still the one that was read.
 */
export async function reconcileAccount(userId: string, accountId: string): Promise<Reconciled | null> {
  const check = async (session: ClientSession | null): Promise<Reconciled | null> => {
    const acct = await Account.findOne({ _id: accountId, userId }, { type: 1, balance: 1 }).session(session).lean();
    if (!acct) return null;
    const before = acct.balance ?? 0;
    const after = await getRecalculatedAccountBalance(userId, accountId, acct.type, session);
    if (before !== after) {
      await Account.updateOne(
        { _id: accountId, userId, ...(session ? {} : { balance: acct.balance }) },
        { $set: { balance: after } },
        session ? { session } : {},
      );
    }
    return { accountId, before, after, drifted: Math.abs(before - after) > DRIFT_TOLERANCE };
  };

  if (!(await supportsTransactions())) return check(null);
  const session = await mongoose.startSession();
  try {
    let result: Reconciled | null = null;
    await session.withTransaction(async () => { result = await check(session); });
    return result;
  } finally {
    await session.endSession();
  }
}

/** Sends a LedgerError's status and message; anything else is a 500. */
export function sendLedgerError(res: any, err: unknown, logLabel: string) {
  if (err instanceof LedgerError) return res.status(err.status).json({ message: err.message });
  console.error(`${logLabel}:`, err);
  return res.status(500).json({ message: "Server error", error: (err as any)?.message });
}
