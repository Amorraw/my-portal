/**
 * Registration and the profile page: mandatory names, mandatory province, and the
 * `profileComplete` / `missing` flags the browser uses to force a new or incomplete
 * account onto Profile & Settings. Real sessions and the real Passport strategy.
 */
import express from "express";
import session from "express-session";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import passport from "passport";
import "../passport";
import authRoutes from "../routes/auth";
import { User } from "../models/User";

let mongod: MongoMemoryServer;
let app: express.Express;

const PW = "correct-horse-1";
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
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  jest.spyOn(console, "log").mockImplementation(() => undefined);
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => { await User.deleteMany({}); });

const agent = () => request.agent(app);
const reg = (a: ReturnType<typeof agent>, body: Record<string, unknown>) =>
  a.post("/api/auth/register").send({ email: "new@example.com", password: PW, firstName: "Ada", lastName: "Lovelace", ...body });
const login = (a: ReturnType<typeof agent>, email: string, password = PW) => a.post("/api/auth/login").send({ email, password });

describe("registration requires a name", () => {
  it("saves the first and last name (the server used to drop them) and tidies whitespace", async () => {
    const a = agent();
    const res = await reg(a, { firstName: "  Anne ", lastName: " Marie   Curie " });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ firstName: "Anne", lastName: "Marie Curie" });
    const saved = (await User.findOne({ email: "new@example.com" }))!;
    expect(saved.firstName).toBe("Anne");
    expect(saved.lastName).toBe("Marie Curie");
  });

  it("accepts a 1-character first name and a 2-character last name", async () => {
    expect((await reg(agent(), { firstName: "A", lastName: "Li" })).status).toBe(200);
  });

  it("refuses a missing or blank first name, and a last name under 2 characters", async () => {
    for (const [body, msg] of [
      [{ firstName: "" }, /First name is required/],
      [{ firstName: "   " }, /First name is required/],
      [{ firstName: undefined }, /First name is required/],
      [{ lastName: "L" }, /at least 2 characters/],
      [{ lastName: " L " }, /at least 2 characters/],
      [{ lastName: undefined }, /at least 2 characters/],
    ] as Array<[Record<string, unknown>, RegExp]>) {
      const res = await reg(agent(), body);
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(msg);
    }
    expect(await User.countDocuments()).toBe(0);
  });

  it("does not accept non-text names", async () => {
    expect((await reg(agent(), { firstName: { $gt: "" } })).status).toBe(400);
    expect((await reg(agent(), { lastName: ["Lovelace"] })).status).toBe(400);
  });

  it("leaves province UNSET, so a brand-new account must pick one", async () => {
    const res = await reg(agent(), {});
    expect(res.body.user.profileComplete).toBe(false);
    expect(res.body.user.missing).toEqual(["province"]);
    expect((await User.findOne({ email: "new@example.com" }))!.province).toBeUndefined();
  });
});

describe("profile completeness flags (register, login and /me agree)", () => {
  it("a new account is signed in, incomplete, and stays so across login and /me", async () => {
    const a = agent();
    await reg(a, {});
    const me = await a.get("/api/auth/me");
    expect(me.body.user).toMatchObject({ profileComplete: false, missing: ["province"], role: "user" });

    const b = agent();
    const lg = await login(b, "new@example.com");
    expect(lg.body.user).toMatchObject({ profileComplete: false, missing: ["province"] });
  });

  it("a legacy account with no names (created before this rule) is flagged for names too", async () => {
    // Older accounts have province "ON" stored from when it defaulted, but no names.
    const bcrypt = await import("bcryptjs");
    await User.create({ email: "legacy@example.com", passwordHash: await bcrypt.hash(PW, 4), province: "ON" });
    const res = await login(agent(), "legacy@example.com");
    expect(res.status).toBe(200);
    expect(res.body.user.missing).toEqual(["firstName", "lastName"]);
    expect(res.body.user.profileComplete).toBe(false);
  });

  it("a legacy account whose last name is a single character is flagged", async () => {
    const bcrypt = await import("bcryptjs");
    await User.create({ email: "short@example.com", passwordHash: await bcrypt.hash(PW, 4), firstName: "Al", lastName: "B", province: "ON" });
    expect((await login(agent(), "short@example.com")).body.user.missing).toEqual(["lastName"]);
  });

  it("a complete legacy account is not flagged", async () => {
    const bcrypt = await import("bcryptjs");
    await User.create({ email: "ok@example.com", passwordHash: await bcrypt.hash(PW, 4), firstName: "Al", lastName: "Bo", province: "QC" });
    expect((await login(agent(), "ok@example.com")).body.user).toMatchObject({ profileComplete: true, missing: [] });
  });

  it("the shared demo login is never flagged, even without a name or province", async () => {
    const bcrypt = await import("bcryptjs");
    await User.create({ email: "user_test@demo.com", passwordHash: await bcrypt.hash(PW, 4) });
    const res = await login(agent(), "user_test@demo.com");
    expect(res.body.user).toMatchObject({ profileComplete: true, missing: [] });
  });
});

describe("PUT /api/auth/profile", () => {
  const save = (a: ReturnType<typeof agent>, body: Record<string, unknown>) => a.put("/api/auth/profile").send(body);

  it("requires a session", async () => {
    expect((await save(agent(), { province: "BC" })).status).toBe(401);
  });

  it("choosing a province completes a new account's profile", async () => {
    const a = agent();
    await reg(a, {});
    const res = await save(a, { firstName: "Ada", lastName: "Lovelace", province: "BC" });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ province: "BC", profileComplete: true, missing: [] });
    expect((await a.get("/api/auth/me")).body.user.profileComplete).toBe(true);
  });

  it("refuses a bad province, a blank or short name, and non-text values", async () => {
    const a = agent();
    await reg(a, {});
    for (const [body, msg] of [
      [{ province: "" }, /Province is required/],
      [{ province: "XX" }, /Invalid province/],
      [{ province: "on" }, /Invalid province/],
      [{ firstName: "" }, /First name is required/],
      [{ firstName: "   " }, /First name is required/],
      [{ lastName: "L" }, /at least 2 characters/],
      [{ lastName: { $ne: "" } }, /at least 2 characters/],
    ] as Array<[Record<string, unknown>, RegExp]>) {
      const res = await save(a, body);
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(msg);
    }
    const stored = (await User.findOne({ email: "new@example.com" }))!;
    expect(stored.firstName).toBe("Ada");     // unchanged by the refused saves
    expect(stored.lastName).toBe("Lovelace");
    expect(stored.province).toBeUndefined();
  });

  it("a legacy account fixes its missing names by saving them", async () => {
    const bcrypt = await import("bcryptjs");
    await User.create({ email: "legacy@example.com", passwordHash: await bcrypt.hash(PW, 4), province: "ON" });
    const a = agent();
    await login(a, "legacy@example.com");
    const res = await save(a, { firstName: "Grace", lastName: "Hopper", province: "ON" });
    expect(res.body.user).toMatchObject({ firstName: "Grace", lastName: "Hopper", profileComplete: true });
  });

  it("returns the FULL user: an admin who saves their profile keeps their role (it used to be dropped)", async () => {
    const a = agent();
    await reg(a, { email: "boss@example.com" });
    await User.updateOne({ email: "boss@example.com" }, { role: "admin" });
    const res = await save(a, { firstName: "Boss", lastName: "Person", province: "AB" });
    expect(res.body.user.role).toBe("admin");
    expect(res.body.user).toMatchObject({ id: expect.any(String), email: "boss@example.com", demoProfileIndex: null });
  });

  it("a partial update leaves the other fields alone", async () => {
    const a = agent();
    await reg(a, {});
    await save(a, { province: "NS" });
    const stored = (await User.findOne({ email: "new@example.com" }))!;
    expect(stored).toMatchObject({ firstName: "Ada", lastName: "Lovelace", province: "NS" });
  });
});
