// The SQLite backend (src/sqlite) must answer like MongoDB for what the app
// sends. These cases pin the rules that differ from plain JavaScript: arrays,
// null versus missing, type-bracketed comparison, unique indexes, upserts, and
// data surviving a restart.
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import { connectSqlite } from "../sqlite/driver";
import { matches, project, sortDocs, normalizeSort } from "../sqlite/query";
import { applyUpdate } from "../sqlite/update";

const { ObjectId } = mongoose.Types;

describe("query matching", () => {
  const doc = { a: 1, tags: ["x", "y"], items: [{ n: 1 }, { n: 5 }], nested: { b: "hi" }, nil: null, when: new Date("2026-01-15") };

  it("matches values inside arrays and through arrays of documents", () => {
    expect(matches(doc, { tags: "x" })).toBe(true);
    expect(matches(doc, { "items.n": 5 })).toBe(true);
    expect(matches(doc, { "items.n": { $gt: 4 } })).toBe(true);
    expect(matches(doc, { items: { $elemMatch: { n: { $gte: 2, $lte: 6 } } } })).toBe(true);
    expect(matches(doc, { items: { $elemMatch: { n: { $gte: 2, $lte: 4 } } } })).toBe(false);
    expect(matches(doc, { tags: { $size: 2 } })).toBe(true);
    expect(matches(doc, { tags: { $all: ["y", "x"] } })).toBe(true);
  });

  it("treats null as null-or-missing, and $exists strictly", () => {
    expect(matches(doc, { nil: null })).toBe(true);
    expect(matches(doc, { missing: null })).toBe(true);
    expect(matches(doc, { missing: { $exists: false } })).toBe(true);
    expect(matches(doc, { nil: { $exists: true } })).toBe(true);
    expect(matches(doc, { a: { $ne: null } })).toBe(true);
    expect(matches(doc, { missing: { $ne: null } })).toBe(false);
  });

  it("compares only within a type, as MongoDB does", () => {
    expect(matches({ v: "10" }, { v: { $gt: 5 } })).toBe(false);
    expect(matches({ v: 10 }, { v: { $gt: 5 } })).toBe(true);
    expect(matches(doc, { when: { $gte: new Date("2026-01-01"), $lt: new Date("2026-02-01") } })).toBe(true);
    const id = new ObjectId();
    expect(matches({ u: id }, { u: new ObjectId(id.toHexString()) })).toBe(true);
    expect(matches({ u: id }, { u: id.toHexString() })).toBe(false); // a string is not an ObjectId
  });

  it("supports $in, $nin, $or, $and, $nor, $not, $regex and $type", () => {
    expect(matches(doc, { a: { $in: [3, 1] } })).toBe(true);
    expect(matches(doc, { a: { $nin: [1] } })).toBe(false);
    expect(matches(doc, { $or: [{ a: 2 }, { "nested.b": "hi" }] })).toBe(true);
    expect(matches(doc, { $and: [{ a: 1 }, { a: { $lt: 0 } }] })).toBe(false);
    expect(matches(doc, { $nor: [{ a: 2 }] })).toBe(true);
    expect(matches(doc, { a: { $not: { $gt: 0 } } })).toBe(false);
    expect(matches(doc, { "nested.b": { $regex: "^H", $options: "i" } })).toBe(true);
    expect(matches(doc, { "nested.b": /^h/ })).toBe(true);
    expect(matches({ k: "abc" }, { k: { $type: "string" } })).toBe(true);
    expect(matches({ k: null }, { k: { $type: "string" } })).toBe(false);
  });

  it("refuses operators it does not know instead of guessing", () => {
    expect(() => matches(doc, { $where: "1" } as any)).toThrow(/unsupported/);
    expect(() => matches(doc, { a: { $near: 1 } })).toThrow(/unsupported/);
  });
});

describe("projection, sort and updates", () => {
  it("projects inclusively and exclusively", () => {
    const d = { _id: 1, a: 1, b: { c: 2, d: 3 }, e: 4 };
    expect(project(d, { a: 1, "b.c": 1 })).toEqual({ _id: 1, a: 1, b: { c: 2 } });
    expect(project(d, { _id: 0, a: 1 })).toEqual({ a: 1 });
    expect(project(d, { e: 0, "b.d": 0 })).toEqual({ _id: 1, a: 1, b: { c: 2 } });
  });

  it("sorts with missing values first and ties kept in order", () => {
    const docs = [{ i: 1, v: 3 }, { i: 2 }, { i: 3, v: 1 }, { i: 4, v: 3 }];
    expect(sortDocs([...docs], normalizeSort({ v: 1 })).map(d => d.i)).toEqual([2, 3, 1, 4]);
    expect(sortDocs([...docs], normalizeSort({ v: -1, i: -1 })).map(d => d.i)).toEqual([4, 1, 3, 2]);
  });

  it("applies the operators Mongoose generates", () => {
    const d: any = { _id: 1, n: 1, arr: [1, 2], o: { x: 1 } };
    applyUpdate(d, { $set: { "o.y": 2 }, $inc: { n: 2 }, $push: { arr: { $each: [3, 4] } }, $unset: { "o.x": 1 } }, false);
    expect(d).toEqual({ _id: 1, n: 3, arr: [1, 2, 3, 4], o: { y: 2 } });
    applyUpdate(d, { $pull: { arr: { $gte: 3 } }, $addToSet: { arr: 2 }, $setOnInsert: { z: 1 } }, false);
    expect(d.arr).toEqual([1, 2]);
    expect(d.z).toBeUndefined();
    expect(applyUpdate({ _id: 1, a: 1 }, { b: 2 }, false)).toEqual({ _id: 1, b: 2 });
  });
});

describe("collections on a SQLite file", () => {
  let dir: string;
  const Thing = mongoose.model("SqliteThing", new mongoose.Schema({
    owner: { type: mongoose.Schema.Types.ObjectId, required: true },
    name: { type: String, required: true },
    externalId: String,
    amount: { type: Number, default: 0 },
    tags: [String],
  }, { timestamps: true }));
  Thing.schema.index({ owner: 1, externalId: 1 }, { unique: true, partialFilterExpression: { externalId: { $type: "string" } } });

  beforeAll(() => { dir = mkdtempSync(path.join(os.tmpdir(), "sqlite-driver-")); });
  afterAll(async () => { if (mongoose.connection.readyState) await mongoose.disconnect(); rmSync(dir, { recursive: true, force: true }); });

  it("keeps documents across a restart, with types intact", async () => {
    const file = path.join(dir, "a.db");
    await connectSqlite(file);
    const owner = new ObjectId();
    const made = await Thing.create({ owner, name: "first", amount: 12.5, tags: ["a"] });
    await mongoose.disconnect();

    await connectSqlite(file);
    const back = await Thing.findById(made._id).lean();
    expect(back?.owner).toBeInstanceOf(ObjectId);
    expect(String(back?.owner)).toBe(String(owner));
    expect(back?.createdAt).toBeInstanceOf(Date);
    expect(back?.amount).toBe(12.5);
    expect(back?.tags).toEqual(["a"]);
    await mongoose.disconnect();
  });

  it("enforces unique indexes, honouring partial filters", async () => {
    await connectSqlite(path.join(dir, "b.db"));
    const owner = new ObjectId();
    await Thing.create({ owner, name: "one", externalId: "x1" });
    await expect(Thing.create({ owner, name: "two", externalId: "x1" })).rejects.toMatchObject({ code: 11000 });
    // No externalId: outside the partial index, so any number may exist.
    await Thing.create({ owner, name: "three" });
    await Thing.create({ owner, name: "four" });
    // insertMany reports which row failed.
    const err = await Thing.insertMany([{ owner, name: "five", externalId: "x2" }, { owner, name: "six", externalId: "x1" }]).catch(e => e);
    expect(err.code).toBe(11000);
    // As in MongoDB, an ordered insert keeps the rows before the failing one: one, three, four, five.
    expect(await Thing.countDocuments({ owner })).toBe(4);
    await mongoose.disconnect();
  });

  it("upserts, finds-and-modifies, counts, distinct and aggregates", async () => {
    await connectSqlite(":memory:");
    const owner = new ObjectId();
    const up = await Thing.findOneAndUpdate({ owner, name: "acc" }, { $inc: { amount: 5 } }, { upsert: true, new: true });
    expect(up?.amount).toBe(5);
    await Thing.updateOne({ owner, name: "acc" }, { $inc: { amount: 5 } });
    expect((await Thing.findOne({ owner, name: "acc" }))?.amount).toBe(10);
    await Thing.insertMany([{ owner, name: "b", amount: -3, tags: ["food"] }, { owner, name: "c", amount: -7, tags: ["food", "fun"] }]);
    expect(await Thing.countDocuments({ owner, amount: { $lt: 0 } })).toBe(2);
    expect((await Thing.distinct("tags", { owner })).sort()).toEqual(["food", "fun"]);
    const agg = await Thing.aggregate([{ $match: { owner, amount: { $lt: 0 } } }, { $group: { _id: null, total: { $sum: "$amount" } } }]);
    expect(agg).toEqual([{ _id: null, total: -10 }]);
    const page = await Thing.find({ owner }).sort({ amount: 1 }).skip(1).limit(2).select("name -_id").lean();
    expect(page).toEqual([{ name: "b" }, { name: "acc" }]);
    expect(await Thing.exists({ owner, name: "zzz" })).toBeNull();
    const del = await Thing.deleteMany({ owner, amount: { $lt: 0 } });
    expect(del.deletedCount).toBe(2);
  });
});
