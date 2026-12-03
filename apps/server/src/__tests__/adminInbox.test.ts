import express from "express";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import adminRoutes from "../routes/admin";
import { ContactMessage } from "../models/ContactMessage";

describe("GET /api/admin/contact-messages (HTTP)", () => {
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
    await ContactMessage.deleteMany({});
    // 38 messages, one second apart: #1..#20 new, #21..#30 read, #31..#38 replied.
    const base = Date.now() - 38 * 1000;
    await ContactMessage.insertMany(
      Array.from({ length: 38 }, (_, i) => ({
        name: `Sender ${i + 1}`,
        email: `sender${i + 1}@example.com`,
        message: `Message number ${i + 1}`,
        status: i < 20 ? "new" : i < 30 ? "read" : "replied",
        createdAt: new Date(base + i * 1000),
      }))
    );
  });

  const get = (qs = "", role = "admin") => request(app).get(`/api/admin/contact-messages${qs}`).set("x-test-role", role);

  it("returns 15 per page by default, with totals", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body.messages).toHaveLength(15);
    expect(res.body).toMatchObject({ total: 38, page: 1, pageSize: 15, totalPages: 3 });
  });

  it("pages newest first with no overlap and no gaps (15 + 15 + 8)", async () => {
    const seen: string[] = [];
    const sizes: number[] = [];
    for (const p of [1, 2, 3]) {
      const res = await get(`?page=${p}`);
      sizes.push(res.body.messages.length);
      seen.push(...res.body.messages.map((m: any) => m.name));
    }
    expect(sizes).toEqual([15, 15, 8]);
    expect(new Set(seen).size).toBe(38);
    expect(seen[0]).toBe("Sender 38");
    expect(seen[37]).toBe("Sender 1");
  });

  it("the status filter counts and pages only the filtered set", async () => {
    const res = await get("?status=new");
    expect(res.body).toMatchObject({ total: 20, page: 1, totalPages: 2 });
    expect(res.body.messages).toHaveLength(15);
    expect(res.body.messages.every((m: any) => m.status === "new")).toBe(true);

    const page2 = await get("?status=new&page=2");
    expect(page2.body.messages).toHaveLength(5);

    const replied = await get("?status=replied");
    expect(replied.body).toMatchObject({ total: 8, totalPages: 1 });
    expect(replied.body.messages).toHaveLength(8);
  });

  it("an empty filtered set reports one page and no messages", async () => {
    await ContactMessage.deleteMany({ status: "replied" });
    const res = await get("?status=replied");
    expect(res.body).toMatchObject({ messages: [], total: 0, page: 1, totalPages: 1 });
  });

  it("a page past the end returns the last page; limit is capped", async () => {
    const past = await get("?page=99");
    expect(past.body.page).toBe(3);
    expect(past.body.messages).toHaveLength(8);
    const big = await get("?limit=1000");
    expect(big.body.pageSize).toBe(50);
    expect(big.body.messages).toHaveLength(38);
  });

  describe("search (?q=)", () => {
    const names = async (qs: string) => (await get(qs)).body.messages.map((m: any) => m.name).sort();

    it("matches the sender's name, email, title or message text, case-insensitively", async () => {
      await ContactMessage.updateOne({ name: "Sender 3" }, { title: "Refund for my Subscription" });
      await ContactMessage.updateOne({ name: "Sender 4" }, { message: "Please DELETE my account" });

      expect(await names("?q=sender 3")).toEqual(["Sender 3", "Sender 30", "Sender 31", "Sender 32", "Sender 33", "Sender 34", "Sender 35", "Sender 36", "Sender 37", "Sender 38"].sort());
      expect(await names("?q=SUBSCRIPTION")).toEqual(["Sender 3"]);      // title
      expect(await names("?q=delete my")).toEqual(["Sender 4"]);         // message text
      expect(await names("?q=sender12@example")).toEqual(["Sender 12"]); // email
    });

    it("treats regex characters literally and never errors on them", async () => {
      expect(await names("?q=" + encodeURIComponent("("))).toEqual([]);
      expect(await names("?q=" + encodeURIComponent("Sender .*"))).toEqual([]);
      expect((await get("?q=" + encodeURIComponent("[a-z"))).status).toBe(200);
    });

    it("combines with the status tab and reports the filtered total", async () => {
      // "Sender 3x" are #30..#38: #30 is read, #31..#38 are replied
      const replied = await get("?status=replied&q=sender 3");
      expect(replied.body.total).toBe(8);
      expect(replied.body.messages.every((m: any) => m.status === "replied")).toBe(true);
      const news = await get("?status=new&q=sender 3");
      expect(news.body.total).toBe(1); // only Sender 3 itself is new
    });

    it("pages within a search", async () => {
      await ContactMessage.updateMany({}, { title: "Bulk enquiry" });
      const p1 = await get("?q=bulk enquiry");
      expect(p1.body).toMatchObject({ total: 38, page: 1, totalPages: 3 });
      expect((await get("?q=bulk enquiry&page=3")).body.messages).toHaveLength(8);
    });

    it("an empty search means no filter", async () => {
      expect((await get("?q=")).body.total).toBe(38);
      expect((await get("?q=%20%20")).body.total).toBe(38);
    });

    it("returns the stored title (absent for messages without one)", async () => {
      await ContactMessage.updateOne({ name: "Sender 5" }, { title: "Hello there" });
      const res = await get("?q=Sender 5");
      const s5 = res.body.messages.find((m: any) => m.name === "Sender 5");
      const s50 = (await get("?q=Sender 3")).body.messages[0];
      expect(s5.title).toBe("Hello there");
      expect(s50.title).toBeUndefined();
    });
  });

  it("is admin-only: 401 without a session, 403 for a regular user", async () => {
    expect((await request(app).get("/api/admin/contact-messages")).status).toBe(401);
    expect((await get("", "user")).status).toBe(403);
  });
});
