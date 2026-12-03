import express from "express";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import adminRoutes from "../routes/admin";
import { User } from "../models/User";
import { clampInt, resolvePage } from "../utils/pagination";

describe("pagination helpers", () => {
  const opts = { defaultSize: 15, maxSize: 50 };

  it("clampInt falls back on junk and clamps into range", () => {
    expect(clampInt(undefined, 7, 1, 10)).toBe(7);
    expect(clampInt("abc", 7, 1, 10)).toBe(7);
    expect(clampInt("0", 7, 1, 10)).toBe(1);
    expect(clampInt("-5", 7, 1, 10)).toBe(1);
    expect(clampInt("999", 7, 1, 10)).toBe(10);
    expect(clampInt("4.9", 7, 1, 10)).toBe(4);
  });

  it("computes pages and skip", () => {
    expect(resolvePage(38, {}, opts)).toEqual({ page: 1, pageSize: 15, totalPages: 3, skip: 0 });
    expect(resolvePage(38, { page: "3" }, opts)).toEqual({ page: 3, pageSize: 15, totalPages: 3, skip: 30 });
  });

  it("clamps a page past the end to the last page", () => {
    expect(resolvePage(38, { page: "99" }, opts).page).toBe(3);
  });

  it("reports one page for an empty collection and for exactly one full page", () => {
    expect(resolvePage(0, {}, opts).totalPages).toBe(1);
    expect(resolvePage(15, {}, opts).totalPages).toBe(1);
    expect(resolvePage(16, {}, opts).totalPages).toBe(2);
  });

  it("caps limit at the maximum", () => {
    expect(resolvePage(500, { limit: "10000" }, opts).pageSize).toBe(50);
  });
});

describe("GET /api/admin/users (HTTP)", () => {
  let mongod: MongoMemoryServer;
  let app: express.Express;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    app = express();
    app.use(express.json());
    app.use((req: any, _res, next) => {
      const role = req.header("x-test-role");
      req.isAuthenticated = () => !!role;
      if (role) req.user = { id: "u", _id: "u", role };
      next();
    });
    app.use("/api/admin", adminRoutes);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  }, 120000);

  afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  beforeEach(async () => {
    await User.deleteMany({});
    // 38 users, created one second apart so "newest first" is unambiguous.
    const base = Date.now() - 38 * 1000;
    await User.insertMany(
      Array.from({ length: 38 }, (_, i) => ({
        email: `user${String(i + 1).padStart(2, "0")}@example.com`,
        passwordHash: "hash-should-never-leak",
        createdAt: new Date(base + i * 1000),
      }))
    );
  });

  const get = (qs = "", role = "admin") => request(app).get(`/api/admin/users${qs}`).set("x-test-role", role);

  it("returns 15 per page by default, with totals", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body.users).toHaveLength(15);
    expect(res.body).toMatchObject({ total: 38, page: 1, pageSize: 15, totalPages: 3 });
  });

  it("serves newest first and pages do not overlap or skip anyone", async () => {
    const seen: string[] = [];
    for (const p of [1, 2, 3]) {
      const res = await get(`?page=${p}`);
      seen.push(...res.body.users.map((u: any) => u.email));
    }
    expect(seen).toHaveLength(38);
    expect(new Set(seen).size).toBe(38);
    expect(seen[0]).toBe("user38@example.com");
    expect(seen[37]).toBe("user01@example.com");
  });

  it("the last page holds the remainder (38 = 15 + 15 + 8)", async () => {
    const res = await get("?page=3");
    expect(res.body.users).toHaveLength(8);
  });

  it("a page past the end returns the last page, not an empty list", async () => {
    const res = await get("?page=99");
    expect(res.body.page).toBe(3);
    expect(res.body.users).toHaveLength(8);
  });

  it("caps the page size", async () => {
    const res = await get("?limit=1000");
    expect(res.body.pageSize).toBe(50);
    expect(res.body.users).toHaveLength(38);
  });

  it("never exposes password hashes", async () => {
    const res = await get();
    expect(JSON.stringify(res.body)).not.toContain("hash-should-never-leak");
    expect(res.body.users[0]).not.toHaveProperty("passwordHash");
  });

  it("is admin-only: 401 without a session, 403 for a regular user", async () => {
    expect((await request(app).get("/api/admin/users")).status).toBe(401);
    expect((await get("", "user")).status).toBe(403);
  });
});
