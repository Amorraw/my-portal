/**
 * End-to-end HTTP tests for account controls: lockout, disable/enable, unlock,
 * admin reset links, change-password and password history.
 *
 * Unlike the other route tests these use REAL sessions (express-session +
 * Passport) and the REAL local strategy, because the behaviour under test —
 * a disabled user's live session dying, a locked account refusing the right
 * password — lives in that machinery. Only the per-IP rate limiter is off (it
 * skips itself under Jest); the per-account lockout is fully active.
 */
import express from "express";
import session from "express-session";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import passport from "passport";
import "../passport"; // registers the local strategy + (de)serializers
import authRoutes from "../routes/auth";
import adminRoutes from "../routes/admin";
import { User } from "../models/User";
import { ContactMessage } from "../models/ContactMessage";

let mongod: MongoMemoryServer;
let app: express.Express;

const PW = "correct-horse-1";

// Each password change does several bcrypt operations (deliberately slow), so the
// multi-step history test needs more than Jest's default 5 seconds.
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
  app.use("/api/admin", adminRoutes);
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  jest.spyOn(console, "log").mockImplementation(() => undefined);
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), ContactMessage.deleteMany({})]);
});

const agent = () => request.agent(app);

async function register(email: string, password = PW) {
  const a = agent();
  // Names are mandatory at registration (first >= 1 character, last >= 2).
  const res = await a.post("/api/auth/register").send({ email, password, firstName: "Test", lastName: "Person" });
  expect(res.status).toBe(200);
  return a;
}
const login = (a: ReturnType<typeof agent>, email: string, password: string) =>
  a.post("/api/auth/login").send({ email, password });

/** A registered account promoted to admin, with a live admin session. */
async function makeAdmin(email = "admin@example.com") {
  const a = await register(email);
  await User.updateOne({ email }, { role: "admin" });
  return a;
}
const idOf = async (email: string) => String((await User.findOne({ email }))!._id);

describe("lockout after repeated wrong passwords", () => {
  it("locks on the 5th wrong password and then refuses even the right one", async () => {
    await register("victim@example.com");
    const a = agent();

    for (let i = 1; i <= 4; i++) {
      const res = await login(a, "victim@example.com", "wrong-password");
      expect(res.status).toBe(401);
      expect(res.body.message).toBe("Invalid email or password");
      expect(res.body.code).toBeUndefined();
    }
    const fifth = await login(a, "victim@example.com", "wrong-password");
    expect(fifth.status).toBe(401);
    expect(fifth.body.code).toBe("ACCOUNT_LOCKED");
    expect(fifth.body.message).toMatch(/15 minutes/);

    const right = await login(a, "victim@example.com", PW);
    expect(right.status).toBe(401);
    expect(right.body.code).toBe("ACCOUNT_LOCKED");
  });

  it("a successful login resets the counter", async () => {
    await register("counter@example.com");
    const a = agent();
    for (let i = 0; i < 3; i++) await login(a, "counter@example.com", "nope-nope-1");
    expect((await login(a, "counter@example.com", PW)).status).toBe(200);
    await a.post("/api/auth/logout");

    // 4 more misses would have locked it had the count carried over (3 + 4 >= 5)
    for (let i = 0; i < 4; i++) {
      const res = await login(a, "counter@example.com", "nope-nope-1");
      expect(res.body.code).toBeUndefined();
    }
    expect((await login(a, "counter@example.com", PW)).status).toBe(200);
  });

  it("the lock expires on its own, and success records the login", async () => {
    await register("expiring@example.com");
    const a = agent();
    for (let i = 0; i < 5; i++) await login(a, "expiring@example.com", "nope-nope-1");
    expect((await login(a, "expiring@example.com", PW)).status).toBe(401);

    await User.updateOne({ email: "expiring@example.com" }, { lockedUntil: new Date(Date.now() - 1000) });
    const ok = await login(a, "expiring@example.com", PW);
    expect(ok.status).toBe(200);

    const u = (await User.findOne({ email: "expiring@example.com" }))!;
    expect(u.failedLoginCount).toBe(0);
    expect(u.lockedUntil).toBeUndefined();
    expect(u.lastLoginAt).toBeInstanceOf(Date);
  });

  it("an unknown email gets the same generic error every time (nothing to lock)", async () => {
    const a = agent();
    for (let i = 0; i < 8; i++) {
      const res = await login(a, "nobody@example.com", "whatever-1");
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ message: "Invalid email or password" });
    }
  });

  it("the public demo account is never locked", async () => {
    await register("user_test@demo.com");
    const a = agent();
    for (let i = 0; i < 8; i++) await login(a, "user_test@demo.com", "wrong-password");
    const res = await login(a, "user_test@demo.com", PW);
    expect(res.status).toBe(200);
  });

  it("an admin can unlock a locked account", async () => {
    await register("locked@example.com");
    const a = agent();
    for (let i = 0; i < 5; i++) await login(a, "locked@example.com", "nope-nope-1");
    const admin = await makeAdmin();

    const list = await admin.get("/api/admin/users?q=locked@");
    expect(list.body.users[0].status).toBe("locked");

    const res = await admin.post(`/api/admin/users/${await idOf("locked@example.com")}/unlock`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("active");
    expect((await login(a, "locked@example.com", PW)).status).toBe(200);
  });
});

describe("disable / enable", () => {
  it("ends a live session at once, blocks login, and enabling restores access", async () => {
    const user = await register("member@example.com");
    expect((await user.get("/api/auth/me")).status).toBe(200);

    const admin = await makeAdmin();
    const id = await idOf("member@example.com");
    const off = await admin.patch(`/api/admin/users/${id}/status`).send({ disabled: true });
    expect(off.status).toBe(200);
    expect(off.body.status).toBe("disabled");

    // the session that was already open is now dead
    expect((await user.get("/api/auth/me")).status).toBe(401);

    // a wrong password reveals nothing; only the right one learns it is disabled
    const probe = agent();
    expect((await login(probe, "member@example.com", "wrong-password")).body).toEqual({ message: "Invalid email or password" });
    const right = await login(probe, "member@example.com", PW);
    expect(right.status).toBe(401);
    expect(right.body.code).toBe("ACCOUNT_DISABLED");

    const on = await admin.patch(`/api/admin/users/${id}/status`).send({ disabled: false });
    expect(on.body.status).toBe("active");
    expect((await login(probe, "member@example.com", PW)).status).toBe(200);
  });

  it("rejects bad requests and self-targeting", async () => {
    const admin = await makeAdmin();
    await register("other@example.com");
    const myId = await idOf("admin@example.com");
    const otherId = await idOf("other@example.com");

    expect((await admin.patch(`/api/admin/users/${myId}/status`).send({ disabled: true })).status).toBe(400);
    expect((await admin.patch(`/api/admin/users/${myId}/role`).send({ role: "user" })).status).toBe(400);
    expect((await admin.patch(`/api/admin/users/${otherId}/status`).send({ disabled: "yes" })).status).toBe(400);
    expect((await admin.patch("/api/admin/users/not-an-id/status").send({ disabled: true })).status).toBe(404);
    expect((await admin.patch(`/api/admin/users/${new mongoose.Types.ObjectId()}/status`).send({ disabled: true })).status).toBe(404);
  });

  it("is admin-only", async () => {
    const regular = await register("regular@example.com");
    const otherId = await idOf("regular@example.com");
    expect((await regular.patch(`/api/admin/users/${otherId}/status`).send({ disabled: true })).status).toBe(403);
    expect((await regular.post(`/api/admin/users/${otherId}/unlock`)).status).toBe(403);
    expect((await regular.post(`/api/admin/users/${otherId}/reset-link`)).status).toBe(403);
    expect((await agent().post(`/api/admin/users/${otherId}/reset-link`)).status).toBe(401);
  });
});

describe("admin reset link", () => {
  it("creates a one-time link that resets the password, clears a lockout and enforces history", async () => {
    await register("forgetful@example.com");
    const a = agent();
    for (let i = 0; i < 5; i++) await login(a, "forgetful@example.com", "nope-nope-1");
    expect((await login(a, "forgetful@example.com", PW)).body.code).toBe("ACCOUNT_LOCKED");

    const admin = await makeAdmin();
    const res = await admin.post(`/api/admin/users/${await idOf("forgetful@example.com")}/reset-link`);
    expect(res.status).toBe(200);
    const token = new URL(res.body.link).searchParams.get("token")!;
    expect(new URL(res.body.link).pathname).toBe("/reset-password");
    expect(token).toHaveLength(64);
    expect(new Date(res.body.expiresAt).getTime()).toBeGreaterThan(Date.now() + 23 * 3600 * 1000);

    // only a hash is stored
    const stored = (await User.findOne({ email: "forgetful@example.com" }))!;
    expect(stored.resetTokenHash).toBeDefined();
    expect(stored.resetTokenHash).not.toBe(token);

    // the current password is refused (history), and the token survives that
    const same = await request(app).post("/api/auth/reset-password").send({ token, password: PW });
    expect(same.status).toBe(400);
    expect(same.body.message).toMatch(/last 5 passwords/);

    const changed = await request(app).post("/api/auth/reset-password").send({ token, password: "brand-new-pass-2" });
    expect(changed.status).toBe(200);

    // single use
    const again = await request(app).post("/api/auth/reset-password").send({ token, password: "another-pass-3" });
    expect(again.status).toBe(400);

    // lock cleared, new password works, old one does not
    const fresh = agent();
    expect((await login(fresh, "forgetful@example.com", "brand-new-pass-2")).status).toBe(200);
    expect((await login(agent(), "forgetful@example.com", PW)).status).toBe(401);
  });

  it("404s for an unknown or malformed id", async () => {
    const admin = await makeAdmin();
    expect((await admin.post(`/api/admin/users/${new mongoose.Types.ObjectId()}/reset-link`)).status).toBe(404);
    expect((await admin.post("/api/admin/users/nope/reset-link")).status).toBe(404);
  });

  it("uses APP_URL for the link when it is configured", async () => {
    const before = process.env.APP_URL;
    process.env.APP_URL = "https://example.test/";
    try {
      await register("linky@example.com");
      const admin = await makeAdmin();
      const res = await admin.post(`/api/admin/users/${await idOf("linky@example.com")}/reset-link`);
      expect(res.body.link.startsWith("https://example.test/reset-password?token=")).toBe(true);
    } finally {
      if (before === undefined) delete process.env.APP_URL; else process.env.APP_URL = before;
    }
  });
});

describe("change password (signed in)", () => {
  const change = (a: ReturnType<typeof agent>, currentPassword: string, newPassword: string) =>
    a.post("/api/auth/change-password").send({ currentPassword, newPassword });

  it("requires a session and the correct current password", async () => {
    expect((await agent().post("/api/auth/change-password").send({ currentPassword: PW, newPassword: "new-password-9" })).status).toBe(401);

    const a = await register("changer@example.com");
    const wrong = await change(a, "not-my-password", "new-password-9");
    expect(wrong.status).toBe(400);
    expect(wrong.body.message).toMatch(/current password is incorrect/i);
    expect((await change(a, PW, "short")).status).toBe(400);
    expect((await change(a, "", "new-password-9")).status).toBe(400);
  });

  it("changes the password: the old one stops working, the new one works", async () => {
    const a = await register("switcher@example.com");
    expect((await change(a, PW, "new-password-9")).status).toBe(200);
    expect((await login(agent(), "switcher@example.com", PW)).status).toBe(401);
    expect((await login(agent(), "switcher@example.com", "new-password-9")).status).toBe(200);
  });

  it("refuses the last 5 passwords, and allows an old one once it slides out of the window", async () => {
    const a = await register("historian@example.com");
    const chain = [PW, "password-two-2", "password-three-3", "password-four-4", "password-five-5"];
    for (let i = 1; i < chain.length; i++) {
      expect((await change(a, chain[i - 1], chain[i])).status).toBe(200);
    }
    // current = five; remembered window = one..five
    const reuseOldest = await change(a, chain[4], chain[0]);
    expect(reuseOldest.status).toBe(400);
    expect(reuseOldest.body.message).toMatch(/last 5 passwords/);
    expect((await change(a, chain[4], chain[4])).status).toBe(400); // same as current

    // a sixth distinct password pushes the very first one out of the window
    expect((await change(a, chain[4], "password-six-6")).status).toBe(200);
    expect((await change(a, "password-six-6", chain[0])).status).toBe(200);
  });

  it("never returns or exposes the stored history", async () => {
    const a = await register("private@example.com");
    await change(a, PW, "new-password-9");
    const admin = await makeAdmin();
    const res = await admin.get("/api/admin/users?q=private@");
    const body = JSON.stringify(res.body);
    expect(body).not.toContain("passwordHash");
    expect(body).not.toContain("passwordHistory");
    expect(body).not.toContain("resetTokenHash");
  });

  it("is refused for the shared demo account", async () => {
    const a = await register("user_test@demo.com");
    const res = await change(a, PW, "new-password-9");
    expect(res.status).toBe(403);
    expect((await login(agent(), "user_test@demo.com", PW)).status).toBe(200);
  });
});

describe("admin user list: status, last login, search", () => {
  it("reports status and last login for each user", async () => {
    await register("active@example.com");
    await register("off@example.com");
    const admin = await makeAdmin();
    await admin.patch(`/api/admin/users/${await idOf("off@example.com")}/status`).send({ disabled: true });

    const res = await admin.get("/api/admin/users?limit=50");
    const byEmail = Object.fromEntries(res.body.users.map((u: any) => [u.email, u]));
    expect(byEmail["active@example.com"].status).toBe("active");
    expect(byEmail["off@example.com"].status).toBe("disabled");
    expect(byEmail["active@example.com"].lastLoginAt).toBeDefined();
  });

  it("searches email and names case-insensitively, treating regex characters literally", async () => {
    await User.create([
      { email: "ada.lovelace@example.com", passwordHash: "x", firstName: "Ada", lastName: "Lovelace" },
      { email: "axb@example.com", passwordHash: "x", firstName: "Plain", lastName: "Person" },
      { email: "grace@example.com", passwordHash: "x", firstName: "Grace", lastName: "Hopper" },
    ]);
    const admin = await makeAdmin();
    const emails = async (q: string) => (await admin.get(`/api/admin/users?q=${encodeURIComponent(q)}`)).body.users.map((u: any) => u.email).sort();

    expect(await emails("LOVELACE")).toEqual(["ada.lovelace@example.com"]);
    expect(await emails("hopper")).toEqual(["grace@example.com"]);
    expect(await emails("a.b")).toEqual([]);            // "." is literal, so "axb" must not match
    expect(await emails("(")).toEqual([]);              // an unbalanced regex character must not error
    const all = await admin.get("/api/admin/users?q=");
    expect(all.body.total).toBe(4);
  });

  it("pages within a search and reports the filtered total", async () => {
    await User.insertMany(Array.from({ length: 20 }, (_, i) => ({ email: `team${String(i).padStart(2, "0")}@corp.test`, passwordHash: "x" })));
    const admin = await makeAdmin();
    const p1 = await admin.get("/api/admin/users?q=corp.test");
    expect(p1.body).toMatchObject({ total: 20, page: 1, totalPages: 2 });
    expect(p1.body.users).toHaveLength(15);
    const p2 = await admin.get("/api/admin/users?q=corp.test&page=2");
    expect(p2.body.users).toHaveLength(5);
  });
});

describe("admin summary", () => {
  it("counts unread contact messages", async () => {
    await ContactMessage.create([
      { name: "a", email: "a@x.com", message: "m", status: "new" },
      { name: "b", email: "b@x.com", message: "m", status: "new" },
      { name: "c", email: "c@x.com", message: "m", status: "read" },
    ]);
    const admin = await makeAdmin();
    expect((await admin.get("/api/admin/summary")).body).toEqual({ newMessages: 2 });
    const regular = await register("plain@example.com");
    expect((await regular.get("/api/admin/summary")).status).toBe(403);
  });
});

describe("users list status filter", () => {
  const emails = async (admin: ReturnType<typeof agent>, qs: string) =>
    ((await admin.get(`/api/admin/users?${qs}`)).body.users as Array<{ email: string }>).map(u => u.email).sort();

  it("filters by active, disabled and locked, and combines with search", async () => {
    await register("fine@example.com");
    await register("off@example.com");
    await register("stuck@example.com");
    await register("expired@example.com");
    const admin = await makeAdmin();
    await User.updateOne({ email: "off@example.com" }, { disabled: true });
    // disabled wins over locked
    await User.updateOne({ email: "off@example.com" }, { lockedUntil: new Date(Date.now() + 600000) });
    await User.updateOne({ email: "stuck@example.com" }, { lockedUntil: new Date(Date.now() + 600000) });
    await User.updateOne({ email: "expired@example.com" }, { lockedUntil: new Date(Date.now() - 600000) });

    expect(await emails(admin, "status=disabled")).toEqual(["off@example.com"]);
    expect(await emails(admin, "status=locked")).toEqual(["stuck@example.com"]);
    expect(await emails(admin, "status=active")).toEqual(["admin@example.com", "expired@example.com", "fine@example.com"]);
    // no status, or an unknown one, means all users
    expect((await emails(admin, "")).length).toBe(5);
    expect((await emails(admin, "status=bogus")).length).toBe(5);
    // together with the search box, and with the total the pager uses
    expect(await emails(admin, "status=active&q=fine")).toEqual(["fine@example.com"]);
    expect(await emails(admin, "status=locked&q=fine")).toEqual([]);
    expect((await admin.get("/api/admin/users?status=disabled")).body.total).toBe(1);
  });

  it("does not accept an object as the status", async () => {
    await register("someone@example.com");
    const admin = await makeAdmin();
    const res = await admin.get("/api/admin/users?status[$ne]=x");
    expect(res.status).toBe(200);
    expect(res.body.users.length).toBe(2);
  });
});
