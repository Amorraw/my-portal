import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import {
  getBalanceDelta,
  LIABILITY_TYPES,
  getRecalculatedAccountBalance,
  recalculateAccountBalance,
  recalculateAllAccountBalances,
} from "../utils/accountBalances";
import { Account, IAccount } from "../models/Account";
import { Transaction } from "../models/Transaction";
import { calcNetWorth } from "../routes/netWorth";

jest.setTimeout(120000);

// ── getBalanceDelta (pure) ────────────────────────────────────────────────────

describe("getBalanceDelta", () => {
  it("adds income and subtracts expenses on an asset account", () => {
    expect(getBalanceDelta("chequing", "income", 1000)).toBe(1000);
    expect(getBalanceDelta("chequing", "expense", 400)).toBe(-400);
  });

  it("inverts the sign on a liability, so paying a card reduces what is owed", () => {
    expect(getBalanceDelta("credit-card", "expense", 400)).toBe(400);
    expect(getBalanceDelta("credit-card", "income", 400)).toBe(-400);
  });

  it("ignores transfers, because both legs are recorded separately", () => {
    // Counting a transfer would move one side of it without the other.
    expect(getBalanceDelta("chequing", "transfer", 500)).toBe(0);
    expect(getBalanceDelta("credit-card", "transfer", 500)).toBe(0);
  });

  it("treats registered accounts as assets, not liabilities", () => {
    for (const t of ["tfsa", "rrsp", "gic", "investment", "savings"]) {
      expect(LIABILITY_TYPES.has(t)).toBe(false);
      expect(getBalanceDelta(t, "income", 100)).toBe(100);
    }
  });
});

// ── Derivation and persistence (against a real database) ──────────────────────

describe("account balance derivation", () => {
  let mongo: MongoMemoryServer;
  const userId = new mongoose.Types.ObjectId();

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });

  beforeEach(async () => {
    await Account.deleteMany({});
    await Transaction.deleteMany({});
  });

  const makeAccount = (name: string, type: IAccount["type"], balance = 0) =>
    Account.create({ userId, name, type, balance, currency: "CAD" });

  const makeTxn = (
    accountId: mongoose.Types.ObjectId,
    type: "income" | "expense" | "transfer",
    amount: number,
    extra: Record<string, unknown> = {}
  ) => Transaction.create({ userId, accountId, type, amount, date: new Date(), ...extra });

  it("derives a chequing balance from its transactions", async () => {
    const acct: any = await makeAccount("Chequing", "chequing");
    await makeTxn(acct._id, "income", 3000);
    await makeTxn(acct._id, "expense", 1200);

    const derived = await getRecalculatedAccountBalance(
      userId.toString(),
      acct._id.toString(),
      "chequing"
    );
    expect(derived).toBe(1800);
  });

  it("returns 0 for an account with no transactions", async () => {
    const acct: any = await makeAccount("Empty", "savings", 999);
    const derived = await getRecalculatedAccountBalance(
      userId.toString(),
      acct._id.toString(),
      "savings"
    );
    expect(derived).toBe(0);
  });

  it("prefers the latest statement balance on a liability over the derived sum", async () => {
    // The issuer's own figure wins: the transaction history may not reach back
    // far enough to reconstruct the balance.
    const card: any = await makeAccount("Visa", "credit-card");
    await makeTxn(card._id, "expense", 100);
    await makeTxn(card._id, "expense", 250, { statementBalance: 1430.55, date: new Date("2026-01-01") });
    await makeTxn(card._id, "expense", 75, { statementBalance: 1712.4, date: new Date("2026-02-01") });

    const derived = await getRecalculatedAccountBalance(
      userId.toString(),
      card._id.toString(),
      "credit-card"
    );
    expect(derived).toBe(1712.4);
  });

  it("never reports a negative statement balance as owed", async () => {
    const card: any = await makeAccount("Visa", "credit-card");
    await makeTxn(card._id, "expense", 10, { statementBalance: -50 });
    const derived = await getRecalculatedAccountBalance(
      userId.toString(),
      card._id.toString(),
      "credit-card"
    );
    expect(derived).toBe(0);
  });

  it("persists the corrected balance", async () => {
    const acct: any = await makeAccount("Chequing", "chequing", 0);
    await makeTxn(acct._id, "income", 500);

    const result = await recalculateAccountBalance(userId.toString(), acct._id.toString());
    expect(result).toBe(500);
    const reloaded: any = await Account.findById(acct._id);
    expect(reloaded.balance).toBe(500);
  });

  it("is idempotent — a second pass changes nothing", async () => {
    const acct: any = await makeAccount("Chequing", "chequing", 0);
    await makeTxn(acct._id, "income", 500);
    await recalculateAccountBalance(userId.toString(), acct._id.toString());
    const first: any = await Account.findById(acct._id);
    await recalculateAccountBalance(userId.toString(), acct._id.toString());
    const second: any = await Account.findById(acct._id);
    expect(second.balance).toBe(first.balance);
  });

  it("returns null for an account that does not exist", async () => {
    const result = await recalculateAccountBalance(
      userId.toString(),
      new mongoose.Types.ObjectId().toString()
    );
    expect(result).toBeNull();
  });

  it("does not touch another user's accounts", async () => {
    const otherUser = new mongoose.Types.ObjectId();
    const mine: any = await makeAccount("Mine", "chequing");
    const theirs: any = await Account.create({
      userId: otherUser, name: "Theirs", type: "chequing", balance: 0, currency: "CAD",
    });
    await makeTxn(mine._id, "income", 1000);
    await Transaction.create({
      userId: otherUser, accountId: theirs._id, type: "income", amount: 7777, date: new Date(),
    });

    await recalculateAllAccountBalances(userId.toString());

    expect((await Account.findById(mine._id) as any).balance).toBe(1000);
    expect((await Account.findById(theirs._id) as any).balance).toBe(0);
  });
});

// ── Regression: the live bug ──────────────────────────────────────────────────
//
// The demo seeder inserts accounts with balance: 0 and relied on GET /api/accounts
// to repair them as a side effect of listing. calcNetWorth reads the cached
// Account.balance, so until that repair happened the API answered with account
// assets missing entirely. Observed on the deployed app: Total Net Worth
// +$89,870.91 against a true +$217,232.27 — short by the whole $127,361.36 of
// account assets.

describe("regression: net worth right after seeding", () => {
  let mongo: MongoMemoryServer;
  const userId = new mongoose.Types.ObjectId();

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });

  it("is short before the balances are persisted, and correct after", async () => {
    await Account.deleteMany({});
    await Transaction.deleteMany({});

    // What the seeder leaves behind: real transactions, cached balances of 0.
    const chequing: any = await Account.create({
      userId, name: "Momentum Chequing", type: "chequing", balance: 0, currency: "CAD",
    });
    const tfsa: any = await Account.create({
      userId, name: "iTrade TFSA", type: "tfsa", balance: 0, currency: "CAD",
    });
    await Transaction.create({ userId, accountId: chequing._id, type: "income", amount: 20003.23, date: new Date() });
    await Transaction.create({ userId, accountId: tfsa._id, type: "income", amount: 32100, date: new Date() });

    const properties = [{ currentEstimatedValue: 407531 }];
    const accountAssets = 20003.23 + 32100;

    // Before: the cache says 0, so net worth is short by exactly the account assets.
    const before = calcNetWorth(await Account.find({ userId }), [], properties);
    expect(before.netWorth).toBe(407531);

    const count = await recalculateAllAccountBalances(userId.toString());
    expect(count).toBe(2);

    // After: the cache matches the transactions and net worth includes them.
    const after = calcNetWorth(await Account.find({ userId }), [], properties);
    expect(after.netWorth).toBeCloseTo(407531 + accountAssets, 2);
    expect(after.netWorth - before.netWorth).toBeCloseTo(accountAssets, 2);
  });
});
