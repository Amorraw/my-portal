// A SQLite storage backend for Mongoose.
//
// Mongoose talks to MongoDB through the driver's Db and Collection objects.
// This file provides objects with the same methods, backed by one SQLite file
// (Node's built-in node:sqlite, so nothing extra to install or sign). Models,
// schemas, validation, hooks and every route stay exactly as they are; only
// the storage underneath changes. MongoDB stays available for the hosted web
// version (see ../db.ts).
//
// Each collection is a table of (id, EJSON document). Documents are also kept
// in memory, loaded on first use, so queries run without parsing JSON; every
// write goes straight through to the file. One server process owns the file.
// Query semantics come from ./query.ts and ./update.ts.
import { EventEmitter } from "node:events";
import type { DatabaseSync as DatabaseSyncType } from "node:sqlite";
import mongoose from "mongoose";
import { BSON, clone, compare, equals, getPath, isPlainObject, matches, normalizeSort, project, sortDocs, type Doc } from "./query";
import { applyUpdate, seedFromFilter } from "./update";

// Loaded this way (not `import`) so Jest, which does not know node:sqlite as a
// core module, can still run the server's tests on this backend.
const { DatabaseSync } = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");

const { EJSON, ObjectId } = BSON;
const DB_NAME = "persfin";

const serialize = (doc: Doc) => EJSON.stringify(doc, { relaxed: true });
const deserialize = (text: string) => EJSON.parse(text, { relaxed: true }) as Doc;

function idKey(id: any): string {
  if (id && typeof id === "object" && id._bsontype === "ObjectId") return "o:" + id.toHexString();
  if (typeof id === "string") return "s:" + id;
  if (typeof id === "number") return "n:" + id;
  return "j:" + EJSON.stringify(id, { relaxed: false });
}

interface IndexDef {
  name: string;
  key: Doc;
  unique: boolean;
  sparse: boolean;
  partialFilterExpression?: Doc;
  /** unique key → idKey of the document holding it */
  entries?: Map<string, string>;
}

function duplicateKeyError(coll: string, idx: { name: string; key: Doc }, keyValue: Doc) {
  const shown = Object.entries(keyValue).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(", ");
  return new mongoose.mongo.MongoServerError({
    message: `E11000 duplicate key error collection: ${DB_NAME}.${coll} index: ${idx.name} dup key: { ${shown} }`,
    errmsg: `E11000 duplicate key error collection: ${DB_NAME}.${coll} index: ${idx.name} dup key: { ${shown} }`,
    code: 11000,
    keyPattern: { ...idx.key },
    keyValue,
  });
}

const indexName = (key: Doc) => Object.entries(key).map(([k, v]) => `${k}_${v}`).join("_");

class Cursor {
  private result: Doc[] | null = null;
  private pos = 0;
  private opts: { sort?: any; skip?: number; limit?: number; projection?: Doc } = {};
  constructor(private produce: (o: Cursor["opts"]) => Doc[]) {}
  sort(s: any) { this.opts.sort = s; return this; }
  skip(n: number) { this.opts.skip = n; return this; }
  limit(n: number) { this.opts.limit = n; return this; }
  project(p: Doc) { this.opts.projection = p; return this; }
  batchSize() { return this; }
  maxTimeMS() { return this; }
  private all() { return (this.result ??= this.produce(this.opts)); }
  async toArray() { const all = this.all().slice(this.pos); this.pos = this.all().length; return all; }
  async next() { const all = this.all(); return this.pos < all.length ? all[this.pos++] : null; }
  async tryNext() { return this.next(); }
  async hasNext() { return this.pos < this.all().length; }
  async forEach(fn: (d: Doc) => unknown) { for (const d of await this.toArray()) if ((await fn(d)) === false) break; }
  async close() { this.pos = this.all().length; }
  get closed() { return this.result !== null && this.pos >= this.result.length; }
  async *[Symbol.asyncIterator]() { let d; while ((d = await this.next()) !== null) yield d; }
  rewind() { this.pos = 0; }
}

export class SqliteCollection {
  private docs: Map<string, Doc> | null = null;
  private indexDefs = new Map<string, IndexDef>();
  readonly collectionName: string;
  readonly dbName = DB_NAME;

  constructor(private sql: DatabaseSyncType, readonly name: string) {
    if (!/^[\w.-]+$/.test(name)) throw new Error(`SQLite backend: invalid collection name ${name}`);
    this.collectionName = name;
  }

  get namespace() { return `${DB_NAME}.${this.name}`; }
  private get table() { return `"c_${this.name}"`; }

  private ensureTable() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS ${this.table} (id TEXT PRIMARY KEY, doc TEXT NOT NULL)`);
  }

  private store(): Map<string, Doc> {
    if (this.docs) return this.docs;
    this.ensureTable();
    const rows = this.sql.prepare(`SELECT id, doc FROM ${this.table} ORDER BY rowid`).all() as { id: string; doc: string }[];
    this.docs = new Map(rows.map(r => [r.id, deserialize(r.doc)]));
    for (const idx of this.indexDefs.values()) this.buildIndex(idx);
    return this.docs;
  }

  private write(key: string, doc: Doc) {
    this.sql.prepare(`INSERT INTO ${this.table} (id, doc) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET doc = excluded.doc`).run(key, serialize(doc));
  }

  private erase(key: string) {
    this.sql.prepare(`DELETE FROM ${this.table} WHERE id = ?`).run(key);
  }

  /** Runs `fn` in one SQLite transaction (all of a multi-document write lands, or none). */
  private atomically<T>(fn: () => T): T {
    if (this.sql.isTransaction) return fn();
    this.sql.exec("BEGIN");
    try { const r = fn(); this.sql.exec("COMMIT"); return r; }
    catch (e) { this.sql.exec("ROLLBACK"); this.docs = null; throw e; }
  }

  // ── Unique indexes ──────────────────────────────────────────────────────────

  private indexKey(idx: IndexDef, doc: Doc): string | null {
    if (idx.partialFilterExpression && !matches(doc, idx.partialFilterExpression)) return null;
    const values = Object.keys(idx.key).map(k => getPath(doc, k));
    if (idx.sparse && values.every(v => v === undefined)) return null;
    return EJSON.stringify(values.map(v => (v === undefined ? null : v)), { relaxed: false });
  }

  private buildIndex(idx: IndexDef) {
    if (!idx.unique || !this.docs) return;
    idx.entries = new Map();
    for (const [key, doc] of this.docs) {
      const k = this.indexKey(idx, doc);
      if (k === null) continue;
      if (idx.entries.has(k)) throw duplicateKeyError(this.name, idx, this.keyValue(idx, doc));
      idx.entries.set(k, key);
    }
  }

  private keyValue(idx: IndexDef, doc: Doc): Doc {
    const out: Doc = {};
    for (const k of Object.keys(idx.key)) out[k] = getPath(doc, k) ?? null;
    return out;
  }

  /** Throws a duplicate-key error if `doc` (stored under `key`) would break a unique index. */
  private checkUnique(key: string, doc: Doc) {
    for (const idx of this.indexDefs.values()) {
      if (!idx.unique || !idx.entries) continue;
      const k = this.indexKey(idx, doc);
      if (k === null) continue;
      const holder = idx.entries.get(k);
      if (holder !== undefined && holder !== key) throw duplicateKeyError(this.name, idx, this.keyValue(idx, doc));
    }
  }

  private indexPut(key: string, before: Doc | undefined, after: Doc | undefined) {
    for (const idx of this.indexDefs.values()) {
      if (!idx.unique || !idx.entries) continue;
      const kb = before ? this.indexKey(idx, before) : null;
      const ka = after ? this.indexKey(idx, after) : null;
      if (kb !== null && idx.entries.get(kb) === key) idx.entries.delete(kb);
      if (ka !== null) idx.entries.set(ka, key);
    }
  }

  // ── Reads ───────────────────────────────────────────────────────────────────

  private select(filter: Doc | undefined, o: { sort?: any; skip?: number; limit?: number } = {}): [string, Doc][] {
    let rows = [...this.store()].filter(([, d]) => matches(d, filter));
    const spec = normalizeSort(o.sort);
    if (spec.length) {
      const byDoc = new Map(rows.map(r => [r[1], r]));
      rows = sortDocs(rows.map(r => r[1]), spec).map(d => byDoc.get(d)!);
    }
    const skip = Math.max(0, o.skip || 0);
    const limit = o.limit ? Math.abs(o.limit) : undefined;
    return rows.slice(skip, limit !== undefined ? skip + limit : undefined);
  }

  find(filter: Doc = {}, options: Doc = {}) {
    return new Cursor(o => {
      const sort = o.sort ?? options.sort;
      const skip = o.skip ?? options.skip;
      const limit = o.limit ?? options.limit;
      const projection = o.projection ?? options.projection ?? options.fields;
      return this.select(filter, { sort, skip, limit }).map(([, d]) => project(clone(d), projection));
    });
  }

  async findOne(filter: Doc = {}, options: Doc = {}) {
    const [row] = this.select(filter, { sort: options.sort, skip: options.skip, limit: 1 });
    return row ? project(clone(row[1]), options.projection ?? options.fields) : null;
  }

  async countDocuments(filter: Doc = {}, options: Doc = {}) {
    return this.select(filter, { skip: options.skip, limit: options.limit }).length;
  }

  async estimatedDocumentCount() { return this.store().size; }

  async distinct(field: string, filter: Doc = {}) {
    const out: any[] = [];
    for (const [, d] of this.select(filter)) {
      const v = getPath(d, field);
      for (const x of Array.isArray(v) ? v : [v]) if (x !== undefined && !out.some(y => equals(x, y))) out.push(clone(x));
    }
    return out;
  }

  aggregate(pipeline: Doc[] = []) {
    return new Cursor(() => runPipeline([...this.store().values()], pipeline));
  }

  // ── Writes ──────────────────────────────────────────────────────────────────

  private insertDoc(input: Doc): any {
    const doc = clone(input);
    if (doc._id === undefined) doc._id = new ObjectId();
    const key = idKey(doc._id);
    const docs = this.store();
    if (docs.has(key)) throw duplicateKeyError(this.name, { name: "_id_", key: { _id: 1 } }, { _id: doc._id });
    this.checkUnique(key, doc);
    this.write(key, doc);
    docs.set(key, doc);
    this.indexPut(key, undefined, doc);
    if (input._id === undefined) input._id = doc._id;
    return doc._id;
  }

  async insertOne(doc: Doc) {
    const insertedId = this.atomically(() => this.insertDoc(doc));
    return { acknowledged: true, insertedId };
  }

  async insertMany(docs: Doc[], options: Doc = {}) {
    const ordered = options.ordered !== false;
    const insertedIds: Record<number, any> = {};
    const writeErrors: any[] = [];
    this.atomically(() => {
      docs.forEach((d, index) => {
        if (ordered && writeErrors.length) return;
        try { insertedIds[index] = this.insertDoc(d); }
        catch (err: any) { writeErrors.push({ index, code: err.code, errmsg: err.message, err, keyPattern: err.keyPattern, keyValue: err.keyValue }); }
      });
    });
    if (writeErrors.length) {
      const first = writeErrors[0].err;
      const err = duplicateKeyError(this.name, { name: first.message.match(/index: (\S+)/)?.[1] || "unique", key: first.keyPattern }, first.keyValue);
      Object.assign(err, { writeErrors, insertedIds, insertedCount: Object.keys(insertedIds).length, result: { insertedCount: Object.keys(insertedIds).length, insertedIds } });
      throw err;
    }
    return { acknowledged: true, insertedCount: docs.length, insertedIds };
  }

  /** Updates matching documents; returns counts and the before/after of the first. */
  private updateDocs(filter: Doc, update: Doc, options: Doc, many: boolean, replace = false) {
    if (replace && Object.keys(update).some(k => k.startsWith("$"))) throw new Error("Replacement document must not contain update operators");
    return this.atomically(() => {
      const rows = this.select(filter, { sort: options.sort, limit: many ? undefined : 1 });
      let modified = 0;
      let first: { before: Doc; after: Doc } | null = null;
      for (const [key, doc] of rows) {
        const before = clone(doc);
        const after = applyUpdate(clone(doc), update, false);
        if (!equals(after._id, before._id)) throw new mongoose.mongo.MongoServerError({ message: "Performing an update on the path '_id' would modify the immutable field '_id'", code: 66 });
        if (!first) first = { before, after };
        if (serialize(after) === serialize(before)) continue;
        this.checkUnique(key, after);
        this.write(key, after);
        this.store().set(key, after);
        this.indexPut(key, before, after);
        modified++;
      }
      if (rows.length === 0 && options.upsert) {
        const seed = replace ? {} : seedFromFilter(filter);
        let doc = applyUpdate(seed, update, true);
        if (replace) { const fid = seedFromFilter(filter)._id; if (fid !== undefined && doc._id === undefined) doc._id = fid; }
        doc = { _id: doc._id ?? new ObjectId(), ...doc };
        const upsertedId = this.insertDoc(doc);
        return { matched: 0, modified: 0, upsertedId, first: { before: null as Doc | null, after: doc } };
      }
      return { matched: rows.length, modified, upsertedId: null, first };
    });
  }

  async updateOne(filter: Doc, update: Doc, options: Doc = {}) {
    const r = this.updateDocs(filter, update, options, false);
    return { acknowledged: true, matchedCount: r.matched, modifiedCount: r.modified, upsertedCount: r.upsertedId ? 1 : 0, upsertedId: r.upsertedId };
  }

  async updateMany(filter: Doc, update: Doc, options: Doc = {}) {
    const r = this.updateDocs(filter, update, options, true);
    return { acknowledged: true, matchedCount: r.matched, modifiedCount: r.modified, upsertedCount: r.upsertedId ? 1 : 0, upsertedId: r.upsertedId };
  }

  async replaceOne(filter: Doc, replacement: Doc, options: Doc = {}) {
    const r = this.updateDocs(filter, replacement, options, false, true);
    return { acknowledged: true, matchedCount: r.matched, modifiedCount: r.modified, upsertedCount: r.upsertedId ? 1 : 0, upsertedId: r.upsertedId };
  }

  private findAndModifyResult(value: Doc | null, options: Doc, extra: Doc = {}) {
    const shaped = value ? project(clone(value), options.projection ?? options.fields) : null;
    return options.includeResultMetadata ? { value: shaped, ok: 1, lastErrorObject: { n: value ? 1 : 0, ...extra } } : shaped;
  }

  async findOneAndUpdate(filter: Doc, update: Doc, options: Doc = {}) {
    const r = this.updateDocs(filter, update, options, false);
    const after = options.returnDocument === "after" || options.returnOriginal === false;
    const value = r.first ? (after ? r.first.after : r.first.before) : null;
    return this.findAndModifyResult(value, options, { updatedExisting: r.matched > 0, ...(r.upsertedId ? { upserted: r.upsertedId } : {}) });
  }

  async findOneAndReplace(filter: Doc, replacement: Doc, options: Doc = {}) {
    const r = this.updateDocs(filter, replacement, options, false, true);
    const after = options.returnDocument === "after" || options.returnOriginal === false;
    const value = r.first ? (after ? r.first.after : r.first.before) : null;
    return this.findAndModifyResult(value, options, { updatedExisting: r.matched > 0, ...(r.upsertedId ? { upserted: r.upsertedId } : {}) });
  }

  private deleteDocs(filter: Doc, many: boolean, sort?: any): Doc[] {
    return this.atomically(() => {
      const rows = this.select(filter, { sort, limit: many ? undefined : 1 });
      for (const [key, doc] of rows) {
        this.erase(key);
        this.store().delete(key);
        this.indexPut(key, doc, undefined);
      }
      return rows.map(r => r[1]);
    });
  }

  async deleteOne(filter: Doc = {}) { return { acknowledged: true, deletedCount: this.deleteDocs(filter, false).length }; }
  async deleteMany(filter: Doc = {}) { return { acknowledged: true, deletedCount: this.deleteDocs(filter, true).length }; }

  async findOneAndDelete(filter: Doc, options: Doc = {}) {
    const [doc] = this.deleteDocs(filter, false, options.sort);
    return this.findAndModifyResult(doc ?? null, options);
  }

  async bulkWrite(ops: Doc[], options: Doc = {}) {
    const res = { ok: 1, insertedCount: 0, matchedCount: 0, modifiedCount: 0, deletedCount: 0, upsertedCount: 0, insertedIds: {} as Record<number, any>, upsertedIds: {} as Record<number, any> };
    this.atomically(() => {
      ops.forEach((op, i) => {
        const [kind] = Object.keys(op);
        const a = op[kind];
        switch (kind) {
          case "insertOne": res.insertedIds[i] = this.insertDoc(a.document); res.insertedCount++; break;
          case "updateOne": case "updateMany": case "replaceOne": {
            const r = this.updateDocs(a.filter, a.update ?? a.replacement, a, kind === "updateMany", kind === "replaceOne");
            res.matchedCount += r.matched; res.modifiedCount += r.modified;
            if (r.upsertedId) { res.upsertedCount++; res.upsertedIds[i] = r.upsertedId; }
            break;
          }
          case "deleteOne": case "deleteMany": res.deletedCount += this.deleteDocs(a.filter, kind === "deleteMany").length; break;
          default: throw new Error(`SQLite backend: unsupported bulkWrite operation ${kind}`);
        }
      });
    });
    void options;
    return { ...res, isOk: () => true, getWriteErrors: () => [], hasWriteErrors: () => false };
  }

  // ── Indexes and lifecycle ───────────────────────────────────────────────────

  async createIndex(key: Doc, options: Doc = {}) {
    const spec = key instanceof Map ? Object.fromEntries(key) : typeof key === "string" ? { [key]: 1 } : key;
    const name = options.name || indexName(spec);
    if (options.expireAfterSeconds !== undefined) throw new Error("SQLite backend: TTL indexes are not supported");
    const idx: IndexDef = { name, key: spec, unique: !!options.unique, sparse: !!options.sparse, partialFilterExpression: options.partialFilterExpression };
    this.indexDefs.set(name, idx);
    if (this.docs) this.buildIndex(idx);
    return name;
  }

  async createIndexes(specs: Doc[]) {
    const names = [];
    for (const s of specs) names.push(await this.createIndex(s.key, s));
    return names;
  }

  async indexes() {
    return [{ v: 2, key: { _id: 1 }, name: "_id_" }, ...[...this.indexDefs.values()].map(i => ({
      v: 2, key: i.key, name: i.name, ...(i.unique ? { unique: true } : {}), ...(i.sparse ? { sparse: true } : {}),
      ...(i.partialFilterExpression ? { partialFilterExpression: i.partialFilterExpression } : {}),
    }))];
  }

  listIndexes() { return new ListCursor(() => this.indexes()); }
  async indexExists(names: string | string[]) { return [names].flat().every(n => n === "_id_" || this.indexDefs.has(n)); }
  async dropIndex(name: string) { this.indexDefs.delete(name); return { ok: 1 }; }
  async dropIndexes() { this.indexDefs.clear(); return true; }

  async drop() {
    this.sql.exec(`DROP TABLE IF EXISTS ${this.table}`);
    this.docs = null;
    for (const idx of this.indexDefs.values()) idx.entries = undefined;
    return true;
  }

  /** Forget cached documents (after the whole database was dropped). */
  reset() { this.docs = null; for (const idx of this.indexDefs.values()) idx.entries = undefined; }
}

class ListCursor {
  constructor(private load: () => Promise<Doc[]>) {}
  toArray() { return this.load(); }
}

// ── Aggregation ──────────────────────────────────────────────────────────────

function evalExpr(doc: Doc, expr: any): any {
  if (typeof expr === "string" && expr.startsWith("$")) return getPath(doc, expr.slice(1));
  if (isPlainObject(expr)) {
    const keys = Object.keys(expr);
    if (keys.some(k => k.startsWith("$"))) throw new Error(`SQLite backend: unsupported expression ${keys.join(", ")}`);
    const out: Doc = {};
    for (const k of keys) out[k] = evalExpr(doc, expr[k]);
    return out;
  }
  return expr;
}

function toNumber(v: any): number | null {
  if (typeof v === "number") return v;
  if (v && typeof v === "object" && ["Long", "Int32", "Double", "Decimal128"].includes(v._bsontype)) return Number(v.toString());
  return null;
}

function runPipeline(input: Doc[], pipeline: Doc[]): Doc[] {
  let docs = input.map(clone);
  for (const stage of pipeline) {
    const [op] = Object.keys(stage);
    const arg = stage[op];
    switch (op) {
      case "$match": docs = docs.filter(d => matches(d, arg)); break;
      case "$sort": docs = sortDocs(docs, normalizeSort(arg)); break;
      case "$skip": docs = docs.slice(arg); break;
      case "$limit": docs = docs.slice(0, arg); break;
      case "$count": docs = [{ [arg]: docs.length }]; break;
      case "$project": docs = docs.map(d => {
        const simple = Object.values(arg).every(v => typeof v === "number" || typeof v === "boolean");
        if (simple) return project(d, arg);
        const out: Doc = arg._id === 0 || arg._id === false ? {} : { _id: d._id };
        for (const k of Object.keys(arg)) if (k !== "_id" || (arg._id !== 0 && arg._id !== false && arg._id !== 1 && arg._id !== true)) {
          const v = arg[k];
          out[k] = v === 1 || v === true ? getPath(d, k) : evalExpr(d, v);
        }
        return out;
      }); break;
      case "$unwind": {
        const path = (typeof arg === "string" ? arg : arg.path).slice(1);
        const keep = typeof arg === "object" && arg.preserveNullAndEmptyArrays;
        docs = docs.flatMap(d => {
          const v = getPath(d, path);
          if (Array.isArray(v) && v.length) return v.map(x => { const c = clone(d); setTop(c, path, x); return c; });
          if (Array.isArray(v) || v === undefined || v === null) return keep ? [d] : [];
          return [d];
        });
        break;
      }
      case "$group": {
        const groups = new Map<string, { _id: any; docs: Doc[] }>();
        for (const d of docs) {
          const id = evalExpr(d, arg._id);
          const k = EJSON.stringify(id === undefined ? null : id, { relaxed: false });
          if (!groups.has(k)) groups.set(k, { _id: id === undefined ? null : id, docs: [] });
          groups.get(k)!.docs.push(d);
        }
        docs = [...groups.values()].map(g => {
          const out: Doc = { _id: g._id };
          for (const field of Object.keys(arg)) {
            if (field === "_id") continue;
            const [acc] = Object.keys(arg[field]);
            const e = arg[field][acc];
            const vals = g.docs.map(d => evalExpr(d, e));
            switch (acc) {
              case "$sum": out[field] = vals.reduce((s, v) => s + (toNumber(v) ?? 0), 0); break;
              case "$avg": { const n = vals.map(toNumber).filter((x): x is number => x !== null); out[field] = n.length ? n.reduce((a, b) => a + b, 0) / n.length : null; break; }
              case "$min": { const v = vals.filter(x => x !== undefined && x !== null); out[field] = v.length ? v.reduce((a, b) => (compare(b, a) < 0 ? b : a)) : null; break; }
              case "$max": { const v = vals.filter(x => x !== undefined && x !== null); out[field] = v.length ? v.reduce((a, b) => (compare(b, a) > 0 ? b : a)) : null; break; }
              case "$first": out[field] = vals[0] ?? null; break;
              case "$last": out[field] = vals[vals.length - 1] ?? null; break;
              case "$push": out[field] = vals.filter(v => v !== undefined); break;
              case "$addToSet": out[field] = vals.filter((v, i) => v !== undefined && vals.findIndex(x => equals(x, v)) === i); break;
              case "$count": out[field] = vals.length; break;
              default: throw new Error(`SQLite backend: unsupported accumulator ${acc}`);
            }
          }
          return out;
        });
        break;
      }
      default: throw new Error(`SQLite backend: unsupported aggregation stage ${op}`);
    }
  }
  return docs;
}

function setTop(doc: Doc, path: string, value: any) {
  const parts = path.split(".");
  let cur = doc;
  for (let i = 0; i < parts.length - 1; i++) cur = cur[parts[i]] ??= {};
  cur[parts[parts.length - 1]] = value;
}

// ── Db and client ────────────────────────────────────────────────────────────

export class SqliteDb {
  private collections = new Map<string, SqliteCollection>();
  readonly databaseName = DB_NAME;
  constructor(readonly sql: DatabaseSyncType, readonly client: SqliteClient) {}

  collection(name: string) {
    let c = this.collections.get(name);
    if (!c) { c = new SqliteCollection(this.sql, name); this.collections.set(name, c); }
    return c;
  }

  async createCollection(name: string) { this.sql.exec(`CREATE TABLE IF NOT EXISTS "c_${name.replace(/"/g, "")}" (id TEXT PRIMARY KEY, doc TEXT NOT NULL)`); return this.collection(name); }

  listCollections(filter: Doc = {}) {
    return new ListCursor(async () => {
      const rows = this.sql.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'c\\_%' ESCAPE '\\'`).all() as { name: string }[];
      return rows.map(r => ({ name: r.name.slice(2), type: "collection" })).filter(c => matches(c, filter));
    });
  }

  async dropCollection(name: string) { await this.collection(name).drop(); return true; }

  async dropDatabase() {
    const rows = this.sql.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'c\\_%' ESCAPE '\\'`).all() as { name: string }[];
    for (const r of rows) this.sql.exec(`DROP TABLE IF EXISTS "${r.name}"`);
    for (const c of this.collections.values()) c.reset();
    return true;
  }

  /** No replica set, so no multi-document transactions: utils/ledger.ts then uses its repair path. */
  admin() { return { command: async () => ({ ok: 1 }), ping: async () => ({ ok: 1 }) }; }
  async command() { return { ok: 1 }; }
}

export class SqliteClient extends EventEmitter {
  readonly sql: DatabaseSyncType;
  private dbs = new Map<string, SqliteDb>();
  readonly s: Doc;
  constructor(readonly file: string) {
    super();
    this.sql = new DatabaseSync(file);
    if (file !== ":memory:") this.sql.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
    this.sql.exec("PRAGMA busy_timeout = 5000;");
    this.s = { url: `sqlite:${file}`, options: { dbName: DB_NAME, hosts: [] } };
  }
  db(name = DB_NAME) {
    let d = this.dbs.get(name);
    if (!d) { d = new SqliteDb(this.sql, this); this.dbs.set(name, d); }
    return d;
  }
  async connect() { return this; }
  startSession() { throw new Error("SQLite backend: sessions and transactions are not available"); }
  async close() { if (this.sql.isOpen) this.sql.close(); this.emit("close"); }
}

/**
 * Points the default Mongoose connection at a SQLite file (":memory:" for
 * tests) and waits until every model's collection and indexes exist.
 */
export async function connectSqlite(file: string): Promise<SqliteClient> {
  const conn = mongoose.connection as any;
  if (conn.readyState === 1) throw new Error("Mongoose is already connected");
  const client = new SqliteClient(file);
  conn.client = client;
  conn.db = client.db();
  conn.name = DB_NAME;
  conn.host = "sqlite";
  conn.port = 0;
  conn._connectionString = client.s.url;
  conn._closeCalled = false;
  conn.onOpen();
  await Promise.all(Object.values(mongoose.models).map(m => m.init()));
  // init() runs once per model, so on a later connection (tests reconnect)
  // the new collections still need their indexes.
  await Promise.all(Object.values(mongoose.models).map(m => m.ensureIndexes()));
  return client;
}

/** The SQLite database behind the current connection (sessions live there too). */
export function currentSqlite(): DatabaseSyncType | null {
  const client = (mongoose.connection as any).client;
  return client instanceof SqliteClient ? client.sql : null;
}
