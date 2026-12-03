/**
 * Local demo mode: one demo account, filled from a demo profile, signed in
 * automatically on this computer; sign-up off; never allowed on a hosted server.
 */
import express from "express";
import session from "express-session";
import mongoose from "mongoose";
import request from "supertest";
import { startTestDb, type TestDb } from "./helpers/testDb";
import passport from "passport";
import "../passport";
import authRoutes from "../routes/auth";
import { User } from "../models/User";
import { Account } from "../models/Account";
import { Transaction } from "../models/Transaction";
import { DEMO_EMAIL } from "../utils/lockout";
import { assertLocalDemoAllowed, isLocalDemo, isLoopback, localDemoProfile, resetLocalDemoForTests } from "../utils/localDemo";

let db: TestDb;
let app: express.Express;
jest.setTimeout(180000);

beforeAll(async () => {
  db = await startTestDb();
  app = express();
  app.use(express.json());
  app.use(session({ secret: "test-secret", resave: false, saveUninitialized: false }));
  app.use(passport.initialize());
  app.use(passport.session());
  app.use("/api/auth", authRoutes);
  jest.spyOn(console, "log").mockImplementation(() => undefined);
}, 120000);

afterAll(async () => {
  delete process.env.LOCAL_DEMO;
  await mongoose.disconnect();
  await db.stop();
});

describe("when LOCAL_DEMO is off (the hosted web version)", () => {
  beforeAll(() => { delete process.env.LOCAL_DEMO; });

  it("offers sign-up and has no automatic sign-in", async () => {
    expect((await request(app).get("/api/auth/config")).body).toEqual({ localDemo: false, signUp: true });
    expect((await request(app).post("/api/auth/local-session")).status).toBe(404);
  });
});

describe("when LOCAL_DEMO is on (your computer)", () => {
  beforeAll(async () => {
    process.env.LOCAL_DEMO = "1";
    resetLocalDemoForTests();
    await User.deleteMany({});
  });

  it("turns sign-up off", async () => {
    expect((await request(app).get("/api/auth/config")).body).toEqual({ localDemo: true, signUp: false });
    const r = await request(app).post("/api/auth/register").send({ email: "x@example.com", password: "correct-horse-1", firstName: "A", lastName: "Bc" });
    expect(r.status).toBe(403);
    expect(await User.countDocuments({ email: "x@example.com" })).toBe(0);
  });

  it("signs this computer into the demo account, filled with demo data, once", async () => {
    const a = request.agent(app);
    const r = await a.post("/api/auth/local-session");
    expect(r.status).toBe(200);
    expect(r.body.user).toMatchObject({ email: DEMO_EMAIL, demoProfileIndex: 4, profileComplete: true });
    const me = await a.get("/api/auth/me");
    expect(me.body.user.email).toBe(DEMO_EMAIL);

    const user = await User.findOne({ email: DEMO_EMAIL });
    const accounts = await Account.countDocuments({ userId: String(user!._id) });
    const txns = await Transaction.countDocuments({ userId: String(user!._id) });
    expect(accounts).toBeGreaterThan(0);
    expect(txns).toBeGreaterThan(0);

    // A second sign-in reuses the account and its data.
    const again = await request.agent(app).post("/api/auth/local-session");
    expect(again.body.user.id).toBe(r.body.user.id);
    expect(await User.countDocuments({ email: DEMO_EMAIL })).toBe(1);
    expect(await Transaction.countDocuments({ userId: String(user!._id) })).toBe(txns);
  });

  it("cannot be signed into with a password", async () => {
    const r = await request(app).post("/api/auth/login").send({ email: DEMO_EMAIL, password: "Demo1234!" });
    expect(r.status).toBe(401);
  });
});

describe("guards", () => {
  it("refuses local demo mode on a production server, but allows the desktop app", () => {
    expect(() => assertLocalDemoAllowed({ LOCAL_DEMO: "1", NODE_ENV: "production" })).toThrow(/own computer/);
    expect(() => assertLocalDemoAllowed({ LOCAL_DEMO: "1", NODE_ENV: "production", DESKTOP_DB_PATH: "/x.db" })).not.toThrow();
    expect(() => assertLocalDemoAllowed({ NODE_ENV: "production" })).not.toThrow();
    expect(isLocalDemo({ LOCAL_DEMO: "0" })).toBe(false);
  });

  it("only treats loopback addresses as this computer", () => {
    const req = (remoteAddress: string) => ({ socket: { remoteAddress } }) as any;
    expect(isLoopback(req("127.0.0.1"))).toBe(true);
    expect(isLoopback(req("::1"))).toBe(true);
    expect(isLoopback(req("::ffff:127.0.0.1"))).toBe(true);
    expect(isLoopback(req("192.168.1.20"))).toBe(false);
  });

  it("keeps the starting profile in range", () => {
    expect(localDemoProfile({ LOCAL_DEMO_PROFILE: "7" })).toBe(7);
    expect(localDemoProfile({ LOCAL_DEMO_PROFILE: "99" })).toBe(4);
    expect(localDemoProfile({})).toBe(4);
  });
});
