/**
 * HTTP-level tests: real Express routers, real Mongoose models, in-memory MongoDB.
 * Only the session is faked — an `x-test-user` header stands in for a logged-in
 * Passport user — so these exercise the actual route code, query scoping and
 * balance side-effects end to end.
 */
import express from "express";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import accountRoutes from "../routes/accounts";
import transactionRoutes from "../routes/transactions";
import { Account } from "../models/Account";
import { Transaction } from "../models/Transaction";

let mongod: MongoMemoryServer;
let app: express.Express;

const userA = new mongoose.Types.ObjectId().toString();
const userB = new mongoose.Types.ObjectId().toString();

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());

  app = express();
  app.use(express.json());
  // Stand-in for express-session + passport.session()
  app.use((req: any, _res, next) => {
    const id = req.header("x-test-user");
    req.isAuthenticated = () => !!id;
    if (id) req.user = { id };
    next();
  });
  app.use("/api/accounts", accountRoutes);
  app.use("/api/transactions", transactionRoutes);
  // Route handlers log caught errors; keep the test output readable.
  jest.spyOn(console, "error").mockImplementation(() => undefined);
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

afterEach(async () => {
  await Promise.all([Account.deleteMany({}), Transaction.deleteMany({})]);
});

const as = (user: string) => ({ "x-test-user": user });

async function makeAccount(user: string, type = "chequing", balance = 0) {
  const res = await request(app).post("/api/accounts").set(as(user)).send({ name: `${type} acct`, type, balance });
  expect(res.status).toBe(201);
  return res.body._id as string;
}

async function balanceOf(user: string, accountId: string) {
  const res = await request(app).get(`/api/accounts/${accountId}`).set(as(user));
  return res.body.balance as number;
}

describe("authentication gate", () => {
  it.each([
    ["GET", "/api/accounts"],
    ["POST", "/api/accounts"],
    ["GET", "/api/transactions"],
    ["POST", "/api/transactions"],
    ["DELETE", "/api/transactions"],
  ])("%s %s without a session is 401", async (method, url) => {
    const res = await (request(app) as any)[method.toLowerCase()](url).send({});
    expect(res.status).toBe(401);
  });
});

describe("accounts", () => {
  it("requires a name and a type", async () => {
    const res = await request(app).post("/api/accounts").set(as(userA)).send({ name: "no type" });
    expect(res.status).toBe(400);
  });

  it("rejects an account type outside the allowed set", async () => {
    const res = await request(app).post("/api/accounts").set(as(userA)).send({ name: "x", type: "crypto-yacht" });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await Account.countDocuments()).toBe(0);
  });

  it("defaults currency to CAD", async () => {
    const id = await makeAccount(userA);
    const res = await request(app).get(`/api/accounts/${id}`).set(as(userA));
    expect(res.body.currency).toBe("CAD");
  });
});

describe("transaction balance effects", () => {
  it("income raises and expense lowers an asset account", async () => {
    const acct = await makeAccount(userA, "chequing");
    await request(app).post("/api/transactions").set(as(userA)).send({ accountId: acct, type: "income", amount: 1000 });
    await request(app).post("/api/transactions").set(as(userA)).send({ accountId: acct, type: "expense", amount: 250 });
    expect(await balanceOf(userA, acct)).toBe(750);
  });

  it("an expense on a credit card increases what is owed; a payment reduces it", async () => {
    const card = await makeAccount(userA, "credit-card");
    await request(app).post("/api/transactions").set(as(userA)).send({ accountId: card, type: "expense", amount: 300 });
    expect(await balanceOf(userA, card)).toBe(300);
    await request(app).post("/api/transactions").set(as(userA)).send({ accountId: card, type: "income", amount: 100 });
    expect(await balanceOf(userA, card)).toBe(200);
  });

  it("a transfer row does not move the balance", async () => {
    const acct = await makeAccount(userA);
    await request(app).post("/api/transactions").set(as(userA)).send({ accountId: acct, type: "transfer", amount: 500 });
    expect(await balanceOf(userA, acct)).toBe(0);
  });

  it("rejects a transaction missing required fields", async () => {
    const acct = await makeAccount(userA);
    const res = await request(app).post("/api/transactions").set(as(userA)).send({ accountId: acct, type: "income" });
    expect(res.status).toBe(400);
  });

  it("deleting a transaction recalculates the balance from what remains", async () => {
    const acct = await makeAccount(userA);
    const keep = await request(app).post("/api/transactions").set(as(userA)).send({ accountId: acct, type: "income", amount: 400 });
    const drop = await request(app).post("/api/transactions").set(as(userA)).send({ accountId: acct, type: "income", amount: 100 });
    expect(await balanceOf(userA, acct)).toBe(500);

    const del = await request(app).delete(`/api/transactions/${drop.body._id}`).set(as(userA));
    expect(del.status).toBe(200);
    expect(await balanceOf(userA, acct)).toBe(400);
    expect((await request(app).get(`/api/transactions/${keep.body._id}`).set(as(userA))).status).toBe(200);
  });

  it("moving a transaction to another account rebalances both", async () => {
    const from = await makeAccount(userA, "chequing");
    const to = await makeAccount(userA, "savings");
    const txn = await request(app).post("/api/transactions").set(as(userA)).send({ accountId: from, type: "income", amount: 200 });
    expect(await balanceOf(userA, from)).toBe(200);

    const moved = await request(app)
      .put(`/api/transactions/${txn.body._id}`)
      .set(as(userA))
      .send({ accountId: to, type: "income", amount: 200 });
    expect(moved.status).toBe(200);
    expect(await balanceOf(userA, from)).toBe(0);
    expect(await balanceOf(userA, to)).toBe(200);
  });
});

describe("tenant isolation — one user can never touch another's data", () => {
  it("cannot read another user's account or transaction", async () => {
    const acct = await makeAccount(userA);
    const txn = await request(app).post("/api/transactions").set(as(userA)).send({ accountId: acct, type: "income", amount: 50 });

    expect((await request(app).get(`/api/accounts/${acct}`).set(as(userB))).status).toBe(404);
    expect((await request(app).get(`/api/transactions/${txn.body._id}`).set(as(userB))).status).toBe(404);
  });

  it("list endpoints only ever return the caller's rows", async () => {
    const a = await makeAccount(userA);
    await makeAccount(userB);
    await request(app).post("/api/transactions").set(as(userA)).send({ accountId: a, type: "income", amount: 1 });

    const accounts = await request(app).get("/api/accounts").set(as(userB));
    const txns = await request(app).get("/api/transactions").set(as(userB));
    expect(accounts.body).toHaveLength(1);
    expect(accounts.body[0].userId).toBe(userB);
    expect(txns.body).toEqual([]);
  });

  it("cannot post a transaction onto another user's account", async () => {
    const acct = await makeAccount(userA);
    const res = await request(app).post("/api/transactions").set(as(userB)).send({ accountId: acct, type: "income", amount: 999 });
    expect(res.status).toBe(404);
    expect(await Transaction.countDocuments()).toBe(0);
    expect(await balanceOf(userA, acct)).toBe(0);
  });

  it("cannot edit or delete another user's account or transaction", async () => {
    const acct = await makeAccount(userA);
    const txn = await request(app).post("/api/transactions").set(as(userA)).send({ accountId: acct, type: "income", amount: 70 });

    expect((await request(app).put(`/api/accounts/${acct}`).set(as(userB)).send({ name: "pwned", type: "savings" })).status).toBe(404);
    expect((await request(app).delete(`/api/accounts/${acct}`).set(as(userB))).status).toBe(404);
    expect((await request(app).put(`/api/transactions/${txn.body._id}`).set(as(userB)).send({ type: "expense", amount: 1 })).status).toBe(404);
    expect((await request(app).delete(`/api/transactions/${txn.body._id}`).set(as(userB))).status).toBe(404);

    const still = await Account.findById(acct);
    expect(still?.name).toBe("chequing acct");
    expect(await balanceOf(userA, acct)).toBe(70);
  });

  it("cannot move a transaction into another user's account", async () => {
    const mine = await makeAccount(userA);
    const theirs = await makeAccount(userB);
    const txn = await request(app).post("/api/transactions").set(as(userA)).send({ accountId: mine, type: "income", amount: 30 });

    const res = await request(app).put(`/api/transactions/${txn.body._id}`).set(as(userA)).send({ accountId: theirs, type: "income", amount: 30 });
    expect(res.status).toBe(404);
    expect(await balanceOf(userB, theirs)).toBe(0);
  });

  it("a bulk 'delete all' by one user leaves everyone else's data intact", async () => {
    const a = await makeAccount(userA);
    const b = await makeAccount(userB);
    await request(app).post("/api/transactions").set(as(userA)).send({ accountId: a, type: "income", amount: 10 });
    await request(app).post("/api/transactions").set(as(userB)).send({ accountId: b, type: "income", amount: 20 });

    const res = await request(app).delete("/api/transactions").set(as(userB)).send({});
    expect(res.body.deletedCount).toBe(1);

    const remaining = await Transaction.find({});
    expect(remaining).toHaveLength(1);
    expect(remaining[0].userId.toString()).toBe(userA);
    expect(await balanceOf(userA, a)).toBe(10);
  });

  it("bulk delete by ID cannot reach another user's transaction", async () => {
    const a = await makeAccount(userA);
    const txn = await request(app).post("/api/transactions").set(as(userA)).send({ accountId: a, type: "income", amount: 10 });

    const res = await request(app).delete("/api/transactions").set(as(userB)).send({ ids: [txn.body._id] });
    expect(res.body.deletedCount).toBe(0);
    expect(await Transaction.countDocuments()).toBe(1);
  });
});
