/**
 * HTTP tests for /api/insights: authentication, tenant isolation on the one
 * endpoint that writes (accepting a category suggestion), and the fallbacks.
 * Real sessions and Passport, in-memory Mongo; the ML service is mocked as
 * unreachable so the rules fallback is exercised.
 */
import express from "express";
import session from "express-session";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import passport from "passport";
import "../passport";
import authRoutes from "../routes/auth";
import insightsRoutes from "../routes/insights";
import { User } from "../models/User";
import { Account } from "../models/Account";
import { Transaction } from "../models/Transaction";

jest.mock("../routes/ml", () => ({
  buildMonthlySpending: jest.fn(async () => []),
  proxyML: jest.fn(async () => { const e: any = new Error("unreachable"); e.isNetworkError = true; throw e; }),
}));

let mongod: MongoMemoryServer;
let app: express.Express;
jest.setTimeout(30000);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  app = express();
  app.use(express.json());
  app.use(session({ secret: "test-secret", resave: false, saveUninitialized: false }));
  app.use(passport.initialize());
  app.use(passport.session());
  app.use("/api/auth", authRoutes);
  app.use("/api/insights", insightsRoutes);
  app.use((err: any, _req: any, res: any, _next: any) => res.status(500).json({ message: String(err) }));
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  jest.spyOn(console, "log").mockImplementation(() => undefined);
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Account.deleteMany({}), Transaction.deleteMany({})]);
});

async function signedIn(email: string) {
  const a = request.agent(app);
  const res = await a.post("/api/auth/register").send({ email, password: "correct-horse-1", firstName: "Test", lastName: "Person" });
  expect(res.status).toBe(200);
  const user = await User.findOne({ email });
  return { a, userId: user!._id };
}

async function seedTxn(userId: any, fields: Partial<{ description: string; category: string; amount: number }> = {}) {
  const acct = await Account.create({ userId, name: "Chequing", type: "chequing", balance: 1000 });
  const t = await Transaction.create({
    userId, accountId: acct._id, type: "expense", amount: 42, date: new Date(),
    description: "REAL CDN SUPERSTORE", category: "Uncategorized", ...fields,
  });
  return { acct, t };
}

describe("authentication", () => {
  it.each(["/money-flow", "/cash-flow-forecast", "/category-suggestions", "/debt-race", "/net-worth-bridge"])(
    "GET %s needs a session", async (path) => {
      expect((await request(app).get(`/api/insights${path}`)).status).toBe(401);
    });
});

describe("POST /category-suggestions/accept", () => {
  it("changes only the category, leaving amount and balance alone", async () => {
    const { a, userId } = await signedIn("owner@example.com");
    const { acct, t } = await seedTxn(userId);
    const res = await a.post("/api/insights/category-suggestions/accept").send({ id: String(t._id), category: "Groceries" });
    expect(res.status).toBe(200);
    const after = await Transaction.findById(t._id);
    expect(after!.category).toBe("Groceries");
    expect(after!.amount).toBe(42);
    expect((await Account.findById(acct._id))!.balance).toBe(1000);
  });

  it("cannot touch another user's transaction", async () => {
    const owner = await signedIn("owner@example.com");
    const { t } = await seedTxn(owner.userId);
    const intruder = await signedIn("intruder@example.com");
    const res = await intruder.a.post("/api/insights/category-suggestions/accept").send({ id: String(t._id), category: "Hacked" });
    expect(res.status).toBe(404);
    expect((await Transaction.findById(t._id))!.category).toBe("Uncategorized");
  });

  it("rejects a missing category", async () => {
    const { a, userId } = await signedIn("owner@example.com");
    const { t } = await seedTxn(userId);
    expect((await a.post("/api/insights/category-suggestions/accept").send({ id: String(t._id) })).status).toBe(400);
  });
});

describe("GET /category-suggestions", () => {
  it("falls back to keyword rules when the ML service is unreachable", async () => {
    const { a, userId } = await signedIn("owner@example.com");
    await seedTxn(userId, { description: "ACME PAYROLL DIRECT DEPOSIT", category: "" });
    const res = await a.get("/api/insights/category-suggestions");
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe("rules");
    expect(res.body.fallbackReason).toMatch(/isn't reachable/);
    expect(res.body.suggestions[0]).toMatchObject({ suggested: "Full-Time Income", reasons: ["keyword rule"] });
  });

  it("only ever returns the signed-in user's transactions", async () => {
    const owner = await signedIn("owner@example.com");
    await seedTxn(owner.userId, { description: "ACME PAYROLL", category: "" });
    const other = await signedIn("other@example.com");
    const res = await other.a.get("/api/insights/category-suggestions");
    expect(res.body.suggestions).toEqual([]);
  });
});

describe("other endpoints with no data", () => {
  it("money flow returns an empty flow", async () => {
    const { a } = await signedIn("new@example.com");
    const res = await a.get("/api/insights/money-flow?months=3");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ totalIncome: 0, totalOutflow: 0, groups: [] });
  });

  it("forecast, bridge and race explain what's missing instead of failing", async () => {
    const { a } = await signedIn("new@example.com");
    for (const path of ["/cash-flow-forecast", "/net-worth-bridge", "/debt-race"]) {
      const res = await a.get(`/api/insights${path}`);
      expect(res.status).toBe(200);
      expect(typeof res.body.message).toBe("string");
    }
  });

  it("validates the province on the tax staircase", async () => {
    const { a } = await signedIn("new@example.com");
    expect((await a.get("/api/insights/tax-staircase?province=ZZ")).status).toBe(400);
    expect((await a.get("/api/insights/tax-staircase?province=bc&income=140000")).body.selected.statutoryMarginal.combined).toBe(40.7);
  });
});
