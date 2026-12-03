// Regression test for a real bug: a household with an overdrawn chequing
// account and no real estate or investments to offset it (e.g. the
// "Overwhelmed Graduate" and "Over-Leveraged" demo profiles) has a genuinely
// negative totalAssets. NetWorthSnapshot used to reject that with
// `min: 0` on totalAssets/totalLiabilities, so POST /api/net-worth/snapshot
// threw a Mongoose ValidationError that the global error handler turned into
// an opaque "Something went wrong on our side" 500 — see
// server/src/models/NetWorthSnapshot.ts and server/src/routes/netWorth.ts.
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { Account } from "../models/Account";
import { Debt } from "../models/Debt";
import { NetWorthSnapshot } from "../models/NetWorthSnapshot";
import { calcNetWorth } from "../routes/netWorth";

jest.setTimeout(120000);

describe("NetWorthSnapshot with a negative totalAssets", () => {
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
    await Debt.deleteMany({});
    await NetWorthSnapshot.deleteMany({});
  });

  it("saves a snapshot instead of throwing when cash accounts are overdrawn and nothing offsets them", async () => {
    // No real estate, no investments — mirrors the "Overwhelmed Graduate"
    // demo profile: an overdrawn chequing account against a student loan.
    await Account.create({ userId, name: "Chequing", type: "chequing", balance: -1500, currency: "CAD" });
    await Debt.create({
      userId, name: "Student Loan", type: "student-loan",
      principal: 20000, currentBalance: 17200, interestRate: 5.5,
      minimumPayment: 200, dueScheduleType: "monthly",
    });

    const accounts = await Account.find({ userId });
    const debts = await Debt.find({ userId });
    const { totalAssets, totalLiabilities, netWorth, breakdown } = calcNetWorth(accounts, debts, []);

    expect(totalAssets).toBeLessThan(0);

    // This is the actual regression check: creating the snapshot must not
    // throw, even though totalAssets is negative. Cast to `any` the same way
    // the real route does ((req.user as any)._id) — NetWorthSnapshot's
    // interface declares userId as a string, but Mongoose accepts an
    // ObjectId there in practice, same as every other model in this app.
    const snapshot = await NetWorthSnapshot.create({
      userId, totalAssets, totalLiabilities, netWorth, breakdown, snapshotDate: new Date(),
    } as any);

    expect(snapshot.totalAssets).toBe(totalAssets);
    expect(snapshot.netWorth).toBeLessThan(0);

    // And it round-trips back out of the database unchanged.
    const reloaded = await NetWorthSnapshot.findById(snapshot._id);
    expect(reloaded?.totalAssets).toBe(totalAssets);
  });

  it("still saves normally when every total is positive", async () => {
    await Account.create({ userId, name: "Chequing", type: "chequing", balance: 5000, currency: "CAD" });
    await Account.create({ userId, name: "TFSA", type: "tfsa", balance: 20000, currency: "CAD" });

    const accounts = await Account.find({ userId });
    const { totalAssets, totalLiabilities, netWorth, breakdown } = calcNetWorth(accounts, [], []);

    expect(totalAssets).toBe(25000);

    const snapshot = await NetWorthSnapshot.create({
      userId, totalAssets, totalLiabilities, netWorth, breakdown, snapshotDate: new Date(),
    } as any);
    expect(snapshot.netWorth).toBe(25000);
  });
});
