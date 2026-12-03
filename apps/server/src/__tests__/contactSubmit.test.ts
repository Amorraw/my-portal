/**
 * The public contact form's mandatory fields: a full name (first >= 1 character,
 * last >= 2), a valid email, a subject of at least 3 characters and a message of at
 * least 3. The Altcha proof-of-work check is stubbed: it is covered separately and is
 * not what these tests are about.
 */
import express from "express";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";

jest.mock("altcha-lib/v1", () => ({
  createChallenge: jest.fn(),
  verifySolution: jest.fn().mockResolvedValue(true),
}));

import contactRoutes from "../routes/contact";
import { ContactMessage } from "../models/ContactMessage";

let mongod: MongoMemoryServer;
let app: express.Express;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  app = express();
  app.use(express.json());
  app.use("/api/contact", contactRoutes);
  jest.spyOn(console, "error").mockImplementation(() => undefined);
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await ContactMessage.deleteMany({});
});

// Rendered long enough ago to pass the "too fast to be a person" check.
const valid = () => ({
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@example.com",
  title: "A question",
  message: "Hello, I have a question.",
  altcha: "stubbed",
  website: "",
  renderedAt: Date.now() - 10_000,
});
const submit = (extra: Record<string, unknown> = {}) => request(app).post("/api/contact").send({ ...valid(), ...extra });

describe("POST /api/contact — a valid submission", () => {
  it("stores the joined name, the subject on one line, and the message", async () => {
    const res = await submit({ firstName: "  Ada ", lastName: " Byron   Lovelace ", title: "  Question about\n   my   account  " });
    expect(res.status).toBe(200);
    const saved = (await ContactMessage.findOne())!;
    expect(saved.name).toBe("Ada Byron Lovelace");
    expect(saved.title).toBe("Question about my account");
    expect(saved.message).toBe("Hello, I have a question.");
    expect(saved.email).toBe("ada@example.com");
  });

  it("accepts the minimums exactly: 1-character first name, 2-character last name, 3-character subject and message", async () => {
    const res = await submit({ firstName: "A", lastName: "Li", title: "Hey", message: "Hi!" });
    expect(res.status).toBe(200);
    expect((await ContactMessage.findOne())!.name).toBe("A Li");
  });
});

describe("POST /api/contact — mandatory fields", () => {
  const rejects = async (extra: Record<string, unknown>, expected: RegExp) => {
    const res = await submit(extra);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(expected);
    expect(await ContactMessage.countDocuments()).toBe(0);
  };

  it("first name is required", async () => {
    await rejects({ firstName: "" }, /First name is required/);
    await rejects({ firstName: "   " }, /First name is required/);
    await rejects({ firstName: undefined }, /First name is required/);
  });

  it("last name needs at least 2 characters", async () => {
    await rejects({ lastName: "L" }, /at least 2 characters/);
    await rejects({ lastName: " L " }, /at least 2 characters/); // spaces do not count
    await rejects({ lastName: "" }, /at least 2 characters/);
  });

  it("the subject is now required and needs at least 3 characters", async () => {
    await rejects({ title: "" }, /subject of at least 3/);
    await rejects({ title: "ab" }, /subject of at least 3/);
    await rejects({ title: "  ab  " }, /subject of at least 3/);
    await rejects({ title: undefined }, /subject of at least 3/);
    await rejects({ title: null }, /subject of at least 3/);
  });

  it("the message needs at least 3 characters", async () => {
    await rejects({ message: "" }, /message of at least 3/);
    await rejects({ message: "hi" }, /message of at least 3/);
    await rejects({ message: "   hi   " }, /message of at least 3/);
    await rejects({ message: undefined }, /message of at least 3/);
  });

  it("a valid email is still required", async () => {
    await rejects({ email: "not-an-email" }, /valid email/);
    await rejects({ email: undefined }, /valid email/);
  });

  it("the old single 'name' field is no longer accepted on its own", async () => {
    const { firstName, lastName, ...rest } = valid();
    const res = await request(app).post("/api/contact").send({ ...rest, name: "Ada Lovelace" });
    expect(res.status).toBe(400);
  });

  it("non-text values (including operator-injection attempts) fail like empty ones", async () => {
    await rejects({ title: 12345 }, /subject of at least 3/);
    await rejects({ title: { $ne: "" } }, /subject of at least 3/);
    await rejects({ message: { $ne: "" } }, /message of at least 3/);
    await rejects({ firstName: { $gt: "" } }, /First name is required/);
    await rejects({ lastName: ["Lovelace"] }, /at least 2 characters/);
  });

  it("enforces upper limits", async () => {
    await rejects({ title: "x".repeat(151) }, /too long/);
    await rejects({ message: "x".repeat(5001) }, /too long/);
    await rejects({ firstName: "x".repeat(101) }, /or fewer/);
    expect((await submit({ title: "x".repeat(150) })).status).toBe(200);
  });
});
