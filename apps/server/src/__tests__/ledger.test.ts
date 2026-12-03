/**
 * Transactions and the balances they move are written together (utils/ledger.ts).
 * Most tests run on a one-member replica set — what Atlas and the embedded
 * desktop database are — where every change is one MongoDB transaction. The
 * last block runs on a standalone server, where the ledger falls back to
 * atomic increments plus a repair on failure.
 */
import express from "express";
import mongoose from "mongoose";
import request from "supertest";
import { TEST_DB, startTestDb, type TestDb } from "./helpers/testDb";
import { startEmbeddedMongo } from "./helpers/embeddedMongo";
import accountRoutes from "../routes/accounts";
import transactionRoutes from "../routes/transactions";
import importRoutes from "../routes/import";
import recurringRoutes from "../routes/recurring";
import { Account } from "../models/Account";
import { Transaction } from "../models/Transaction";
import { RecurringTransaction } from "../models/RecurringTransaction";
import { getRecalculatedAccountBalance } from "../utils/accountBalances";
import { supportsTransactions, withLedger, LedgerError, reconcileAccount } from "../utils/ledger";
import { reconcileAllBalances } from "../jobs/reconcileBalances";

// Small journal files: the defaults pre-allocate ~300 MB per test database.
const SMALL_JOURNAL = ["--wiredTigerEngineConfigString=log=(file_max=10MB,prealloc=false)"];

const user = new mongoose.Types.ObjectId().toString();
const as = { "x-test-user": user };

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    const id = req.header("x-test-user");
    req.isAuthenticated = () => !!id;
    if (id) req.user = { id, _id: new mongoose.Types.ObjectId(id) };
    next();
  });
  app.use("/api/accounts", accountRoutes);
  app.use("/api/transactions", transactionRoutes);
  app.use("/api/import", importRoutes);
  app.use("/api/recurring", recurringRoutes);
  return app;
}

async function makeAccount(app: express.Express, type = "chequing") {
  const res = await request(app).post("/api/accounts").set(as).send({ name: `${type} acct`, type });
  expect(res.status).toBe(201);
  return res.body._id as string;
}

const cached = async (id: string) => (await Account.findById(id).lean())!.balance;
const derived = async (id: string) => {
  const acct = (await Account.findById(id).lean())!;
  return getRecalculatedAccountBalance(user, id, acct.type);
};
const post = (app: express.Express, body: object) => request(app).post("/api/transactions").set(as).send(body);

// Deterministic pseudo-random numbers for the drift test.
function rng(seed: number) {
  return () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };
}

// Multi-document transactions need a MongoDB replica set, so this part runs
// only with TEST_DB=mongo. SQLite (and a standalone MongoDB) take the path below.
(TEST_DB === "mongo" ? describe : describe.skip)("on a replica set (transactions)", () => {
  let server: any;
  let app: express.Express;

  beforeAll(async () => {
    const embedded = await startEmbeddedMongo({ args: SMALL_JOURNAL });
    server = embedded.server;
    await mongoose.connect(embedded.uri);
    // Collections must exist before a transaction writes to them.
    await Promise.all([Account.createCollection(), Transaction.createCollection(), RecurringTransaction.createCollection()]);
    await Transaction.syncIndexes();
    app = buildApp();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  }, 120000);

  afterAll(async () => {
    jest.restoreAllMocks();
    await mongoose.disconnect();
    await server.stop();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    await Promise.all([Account.deleteMany({}), Transaction.deleteMany({}), RecurringTransaction.deleteMany({})]);
  });

  it("uses transactions here", async () => {
    expect(await supportsTransactions()).toBe(true);
  });

  describe("concurrent writes", () => {
    it("40 transactions posted at once all land in the balance", async () => {
      const acct = await makeAccount(app);
      const amounts = Array.from({ length: 40 }, (_, i) => i + 1);
      const results = await Promise.all(amounts.map((amount) => post(app, { accountId: acct, type: "income", amount })));
      expect(results.every((r) => r.status === 201)).toBe(true);
      expect(await Transaction.countDocuments({ accountId: acct })).toBe(40);
      expect(await cached(acct)).toBe(820); // 1 + 2 + … + 40
    }, 60000);

    it("concurrent edits to different transactions on one account all count", async () => {
      const acct = await makeAccount(app);
      const ids = (await Promise.all(Array.from({ length: 15 }, () => post(app, { accountId: acct, type: "expense", amount: 10 }))))
        .map((r) => r.body._id);
      expect(await cached(acct)).toBe(-150);
      await Promise.all(ids.map((id) => request(app).put(`/api/transactions/${id}`).set(as).send({ amount: 20 })));
      expect(await cached(acct)).toBe(-300);
      expect(await cached(acct)).toBe(await derived(acct));
    }, 60000);
  });

  describe("a failure part-way leaves nothing behind", () => {
    it("creating: no transaction is saved when the balance update fails", async () => {
      const acct = await makeAccount(app);
      jest.spyOn(Account, "updateOne").mockImplementationOnce(() => { throw new Error("disk full"); });
      const res = await post(app, { accountId: acct, type: "income", amount: 100 });
      expect(res.status).toBe(500);
      expect(await Transaction.countDocuments({ accountId: acct })).toBe(0);
      expect(await cached(acct)).toBe(0);
    });

    it("editing: neither account moves when the transaction update fails", async () => {
      const a = await makeAccount(app);
      const b = await makeAccount(app);
      const { body: txn } = await post(app, { accountId: a, type: "income", amount: 100 });
      jest.spyOn(Transaction, "findOneAndUpdate").mockImplementationOnce(() => { throw new Error("write failed"); });
      const res = await request(app).put(`/api/transactions/${txn._id}`).set(as).send({ accountId: b, amount: 250 });
      expect(res.status).toBe(500);
      expect(await cached(a)).toBe(100);
      expect(await cached(b)).toBe(0);
      expect((await Transaction.findById(txn._id).lean())!.amount).toBe(100);
    });

    it("deleting: the transaction comes back when the recalculation fails", async () => {
      const acct = await makeAccount(app);
      const { body: txn } = await post(app, { accountId: acct, type: "income", amount: 75 });
      jest.spyOn(Account, "updateOne").mockImplementationOnce(() => { throw new Error("boom"); });
      expect((await request(app).delete(`/api/transactions/${txn._id}`).set(as)).status).toBe(500);
      expect(await Transaction.countDocuments({ _id: txn._id })).toBe(1);
      expect(await cached(acct)).toBe(75);
    });

    it("CSV import: no row is saved when the balance update fails, and all of them when it doesn't", async () => {
      const acct = await makeAccount(app);
      const csv = "DATE,DESCRIPTION,DEBIT,CREDIT\n01/05/2026,Paycheck Deposit,,2500.00\n01/06/2026,Grocery Store,67.89,\n";
      const upload = () => request(app).post("/api/import/upload").set(as)
        .field("accountId", acct).attach("file", Buffer.from(csv), "statement.csv");

      jest.spyOn(Account, "updateOne").mockImplementationOnce(() => { throw new Error("boom"); });
      expect((await upload()).status).toBe(500);
      expect(await Transaction.countDocuments({ accountId: acct })).toBe(0);

      const ok = await upload();
      expect(ok.status).toBe(200);
      expect(ok.body.imported).toBe(2);
      expect(ok.body.newBalance).toBeCloseTo(2432.11, 2);
      expect(await cached(acct)).toBeCloseTo(2432.11, 2);
    });

    it("PDF statement confirm: rows and balance are saved together (the balance used not to move)", async () => {
      const acct = await makeAccount(app);
      const res = await request(app).post("/api/import/statement/confirm").set(as).send({
        accountId: acct,
        transactions: [
          { postedDate: "2026-09-01", amount: 1200, descriptionClean: "Payroll", type: "income" },
          { postedDate: "2026-09-02", amount: 45.5, descriptionClean: "Pharmacy", type: "expense" },
        ],
      });
      expect(res.body.imported).toBe(2);
      expect(await cached(acct)).toBeCloseTo(1154.5, 2);
    });

    it("recurring: posting moves the balance and the due date together, or neither", async () => {
      const acct = await makeAccount(app);
      const due = new Date(2026, 9, 1);
      const rec = await RecurringTransaction.create({ userId: user, name: "Rent", amount: 1500, type: "expense", nextDueDate: due, accountId: acct });

      jest.spyOn(RecurringTransaction.prototype, "save").mockImplementationOnce(() => Promise.reject(new Error("boom")));
      expect((await request(app).post(`/api/recurring/${rec._id}/post`).set(as)).status).toBe(500);
      expect(await Transaction.countDocuments({ accountId: acct })).toBe(0);
      expect(await cached(acct)).toBe(0);
      expect((await RecurringTransaction.findById(rec._id).lean())!.nextDueDate).toEqual(due);

      const ok = await request(app).post(`/api/recurring/${rec._id}/post`).set(as);
      expect(ok.status).toBe(200);
      expect(await cached(acct)).toBe(-1500);
      expect((await RecurringTransaction.findById(rec._id).lean())!.nextDueDate.getTime()).toBeGreaterThan(due.getTime());
    });

    it("withLedger rolls back everything when the work throws", async () => {
      const acct = await makeAccount(app);
      await expect(withLedger(user, async (ledger) => {
        await ledger.post([{ accountId: acct, type: "income", amount: 10 }]);
        throw new LedgerError(409, "changed my mind");
      })).rejects.toThrow("changed my mind");
      expect(await Transaction.countDocuments({ accountId: acct })).toBe(0);
      expect(await cached(acct)).toBe(0);
    });
  });

  describe("bad input is refused before anything is written", () => {
    it.each([
      ["a non-numeric amount", { amount: "abc" }],
      ["a negative amount", { amount: -5 }],
      ["an unknown type", { type: "gift" }],
      ["a malformed account id", { accountId: "not-an-id" }],
      ["an invalid date", { date: "31/31/2026" }],
    ])("%s → 400", async (_label, override) => {
      const acct = await makeAccount(app);
      const res = await post(app, { accountId: acct, type: "income", amount: 10, ...override });
      expect(res.status).toBe(400);
      expect(await Transaction.countDocuments({})).toBe(0);
      expect(await cached(acct)).toBe(0);
    });

    it("an edit that leaves out the amount keeps it (it used to store NaN)", async () => {
      const acct = await makeAccount(app);
      const { body: txn } = await post(app, { accountId: acct, type: "expense", amount: 40 });
      const res = await request(app).put(`/api/transactions/${txn._id}`).set(as).send({ description: "Groceries" });
      expect(res.status).toBe(200);
      expect(res.body.amount).toBe(40);
      expect(await cached(acct)).toBe(-40);
    });

    it("an edit with a bad amount changes nothing", async () => {
      const acct = await makeAccount(app);
      const { body: txn } = await post(app, { accountId: acct, type: "expense", amount: 40 });
      expect((await request(app).put(`/api/transactions/${txn._id}`).set(as).send({ amount: "lots" })).status).toBe(400);
      expect(await cached(acct)).toBe(-40);
    });
  });

  describe("a repeated request is recorded once", () => {
    it("recurring: two posts of the same occurrence at once (a double click) record it once", async () => {
      const acct = await makeAccount(app);
      const due = "2026-10-01";
      const rec = await RecurringTransaction.create({ userId: user, name: "Gym", amount: 50, type: "expense", nextDueDate: new Date(due), accountId: acct });
      // The web client sends the occurrence it showed; without it, each call
      // posts whichever occurrence is next.
      const statuses = (await Promise.all([1, 2].map(() =>
        request(app).post(`/api/recurring/${rec._id}/post`).set(as).send({ dueDate: due })))).map((r) => r.status);
      expect(statuses.sort()).toEqual([200, 409]);
      expect(await Transaction.countDocuments({ accountId: acct })).toBe(1);
      expect(await cached(acct)).toBe(-50);
    });

    it("recurring: a retry for an occurrence already posted is refused rather than posting the next one", async () => {
      const acct = await makeAccount(app);
      const due = "2026-10-01";
      const rec = await RecurringTransaction.create({ userId: user, name: "Gym", amount: 50, type: "expense", nextDueDate: new Date(due), accountId: acct });
      const first = await request(app).post(`/api/recurring/${rec._id}/post`).set(as).send({ dueDate: due });
      expect(first.status).toBe(200);
      const retry = await request(app).post(`/api/recurring/${rec._id}/post`).set(as).send({ dueDate: due });
      expect(retry.status).toBe(409);
      expect(await Transaction.countDocuments({ accountId: acct })).toBe(1);
      expect(new Date((await RecurringTransaction.findById(rec._id).lean())!.nextDueDate).toISOString().slice(0, 10)).toBe(first.body.nextDueDate.slice(0, 10));
    });

    it("CSV: the same file submitted twice at once is imported once", async () => {
      const acct = await makeAccount(app);
      const csv = "DATE,DESCRIPTION,DEBIT,CREDIT\n01/05/2026,Paycheck Deposit,,2500.00\n01/06/2026,Grocery Store,67.89,\n";
      const upload = () => request(app).post("/api/import/upload").set(as)
        .field("accountId", acct).attach("file", Buffer.from(csv), "statement.csv");
      const statuses = (await Promise.all([upload(), upload()])).map((r) => r.status);
      expect(statuses.every((s) => s === 200 || s === 409)).toBe(true);
      expect(await Transaction.countDocuments({ accountId: acct })).toBe(2);
      expect(await cached(acct)).toBeCloseTo(2432.11, 2);
    });

    it("PDF statement confirm: the same preview confirmed twice at once is imported once", async () => {
      const acct = await makeAccount(app);
      const body = {
        accountId: acct,
        transactions: [
          { postedDate: "2026-09-01", amount: 1200, descriptionClean: "Payroll", type: "income" },
          { postedDate: "2026-09-02", amount: 45.5, descriptionClean: "Pharmacy", type: "expense" },
        ],
      };
      const confirm = () => request(app).post("/api/import/statement/confirm").set(as).send(body);
      const statuses = (await Promise.all([confirm(), confirm()])).map((r) => r.status);
      expect(statuses.every((s) => s === 200 || s === 409)).toBe(true);
      expect(await Transaction.countDocuments({ accountId: acct })).toBe(2);
      expect(await cached(acct)).toBeCloseTo(1154.5, 2);
    });

    it("a manual transaction has no key, so two identical ones are both kept", async () => {
      const acct = await makeAccount(app);
      await post(app, { accountId: acct, type: "expense", amount: 4.5, description: "Coffee" });
      await post(app, { accountId: acct, type: "expense", amount: 4.5, description: "Coffee" });
      expect(await Transaction.countDocuments({ accountId: acct })).toBe(2);
    });
  });

  describe("nightly balance check", () => {
    it("finds a balance that drifted, reports it and repairs it", async () => {
      const acct = await makeAccount(app);
      await post(app, { accountId: acct, type: "income", amount: 300 });
      const healthy = await makeAccount(app);
      await post(app, { accountId: healthy, type: "income", amount: 20 });
      await Account.updateOne({ _id: acct }, { $set: { balance: 999 } }); // e.g. a direct database edit

      const summary = await reconcileAllBalances();
      expect(summary.checked).toBe(2);
      expect(summary.repaired).toEqual([expect.objectContaining({ accountId: acct, before: 999, after: 300, drifted: true })]);
      expect(await cached(acct)).toBe(300);
      expect(await cached(healthy)).toBe(20);
    });

    it("doesn't call rounding noise drift", async () => {
      const acct = await makeAccount(app);
      for (const amount of [0.1, 0.2]) await post(app, { accountId: acct, type: "income", amount });
      await Account.updateOne({ _id: acct }, { $set: { balance: 0.30000000000001 } });
      expect((await reconcileAllBalances()).repaired).toEqual([]);
    });

    it("a repair running alongside ledger writes doesn't overwrite any of them", async () => {
      const acct = await makeAccount(app);
      await Account.updateOne({ _id: acct }, { $set: { balance: 12345 } });
      await Promise.all([
        ...Array.from({ length: 20 }, () => post(app, { accountId: acct, type: "income", amount: 10 })),
        ...Array.from({ length: 5 }, () => reconcileAccount(user, acct)),
      ]);
      await reconcileAccount(user, acct);
      expect(await cached(acct)).toBe(200);
      expect(await cached(acct)).toBe(await derived(acct));
    }, 60000);
  });

  it("random creates, edits and deletes (some at once) never let a balance drift", async () => {
    const chq = await makeAccount(app, "chequing");
    const card = await makeAccount(app, "credit-card");
    const accounts = [chq, card];
    const rand = rng(7);
    const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
    const live: string[] = [];

    for (let round = 0; round < 8; round++) {
      const ops = Array.from({ length: 8 }, () => {
        const r = rand();
        const amount = Math.round(rand() * 50000) / 100;
        const type = rand() < 0.5 ? "income" : "expense";
        if (r < 0.5 || live.length < 3) {
          return post(app, { accountId: pick(accounts), type, amount }).then((res) => { live.push(res.body._id); });
        }
        if (r < 0.8) {
          return request(app).put(`/api/transactions/${pick(live)}`).set(as).send({ amount, type, accountId: pick(accounts) });
        }
        const id = live.splice(Math.floor(rand() * live.length), 1)[0];
        return request(app).delete(`/api/transactions/${id}`).set(as);
      });
      await Promise.all(ops);
      for (const acct of accounts) expect(await cached(acct)).toBeCloseTo(await derived(acct), 6);
    }
  }, 120000);
});

describe("without transactions (SQLite, or a standalone MongoDB)", () => {
  let server: TestDb;
  let app: express.Express;

  beforeAll(async () => {
    server = await startTestDb({ args: SMALL_JOURNAL });
    app = buildApp();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  }, 120000);

  afterAll(async () => {
    jest.restoreAllMocks();
    await mongoose.disconnect();
    await server.stop();
  });

  afterEach(async () => {
    await Promise.all([Account.deleteMany({}), Transaction.deleteMany({})]);
  });

  it("knows it can't use transactions", async () => {
    expect(await supportsTransactions()).toBe(false);
  });

  it("concurrent posts still all count: the balance moves by an atomic increment", async () => {
    const acct = await makeAccount(app);
    await Promise.all(Array.from({ length: 30 }, () => post(app, { accountId: acct, type: "expense", amount: 5 })));
    expect(await cached(acct)).toBe(-150);
  });

  it("when the balance update fails, the balance is repaired to match what was saved", async () => {
    const acct = await makeAccount(app);
    jest.spyOn(Account, "updateOne").mockImplementationOnce(() => { throw new Error("boom"); });
    expect((await post(app, { accountId: acct, type: "income", amount: 100 })).status).toBe(500);
    // Without a transaction the row stays; the repair makes the balance agree with it.
    expect(await Transaction.countDocuments({ accountId: acct })).toBe(1);
    expect(await cached(acct)).toBe(100);
  });
});
