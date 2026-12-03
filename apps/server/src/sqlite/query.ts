// MongoDB query, projection and sort semantics over plain documents, for the
// SQLite backend (./driver.ts). Covers what Mongoose and this app send:
// comparison, $in/$nin, $exists, $type, $regex, $elemMatch, $size, $all,
// $not and $and/$or/$nor, with Mongo's rules for dotted paths through arrays
// and for comparing values of different types. Anything else throws, so a
// gap shows up as a clear error rather than a silently wrong answer.
import mongoose from "mongoose";

const BSON = mongoose.mongo.BSON;

export type Doc = Record<string, any>;

/** BSON values that are leaves, not documents to walk into. */
export function isBsonLeaf(v: unknown): boolean {
  return v instanceof Date || v instanceof RegExp || (typeof v === "object" && v !== null && typeof (v as any)._bsontype === "string");
}

export function isPlainObject(v: unknown): v is Doc {
  return typeof v === "object" && v !== null && !Array.isArray(v) && !isBsonLeaf(v);
}

/** Deep copy that keeps BSON values (ObjectId, Decimal128 …) and Dates as such. */
export function clone<T>(v: T): T {
  if (Array.isArray(v)) return v.map(clone) as any;
  if (v instanceof Date) return new Date(v.getTime()) as any;
  if (isPlainObject(v)) {
    const out: Doc = {};
    for (const k of Object.keys(v)) if (v[k] !== undefined) out[k] = clone(v[k]);
    return out as any;
  }
  return v;
}

// ── Type order and comparison (MongoDB's BSON comparison order) ───────────────

function numeric(v: any): number | null {
  if (typeof v === "number") return v;
  if (v && typeof v === "object") {
    switch (v._bsontype) {
      case "Long": return Number(v.toString());
      case "Int32": case "Double": return v.valueOf();
      case "Decimal128": return Number(v.toString());
    }
  }
  return null;
}

function rank(v: any): number {
  if (v === undefined || v === null) return 1;
  if (numeric(v) !== null) return 2;
  if (typeof v === "string") return 3;
  if (Array.isArray(v)) return 5;
  if (v instanceof Date) return 9;
  if (v instanceof RegExp) return 11;
  if (typeof v === "boolean") return 8;
  if (typeof v === "object") {
    switch (v._bsontype) {
      case "ObjectId": return 7;
      case "Binary": return 6;
      case "Timestamp": return 10;
      case undefined: return 4;
    }
  }
  return 4;
}

export function compare(a: any, b: any): number {
  const ra = rank(a), rb = rank(b);
  if (ra !== rb) return ra - rb;
  switch (ra) {
    case 1: return 0;
    case 2: { const x = numeric(a)!, y = numeric(b)!; return x < y ? -1 : x > y ? 1 : 0; }
    case 3: return a < b ? -1 : a > b ? 1 : 0;
    case 7: { const x = a.toHexString(), y = b.toHexString(); return x < y ? -1 : x > y ? 1 : 0; }
    case 8: return (a ? 1 : 0) - (b ? 1 : 0);
    case 9: return a.getTime() - b.getTime();
    case 5: {
      for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = compare(a[i], b[i]); if (c) return c; }
      return a.length - b.length;
    }
    case 4: {
      const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined);
      for (let i = 0; i < Math.min(ka.length, kb.length); i++) {
        if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
        const c = compare(a[ka[i]], b[kb[i]]); if (c) return c;
      }
      return ka.length - kb.length;
    }
    case 6: { const x = Buffer.from(a.buffer), y = Buffer.from(b.buffer); return Buffer.compare(x, y); }
    case 11: return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
    default: return 0;
  }
}

export function equals(a: any, b: any): boolean {
  if (rank(a) !== rank(b)) return false;
  return compare(a, b) === 0;
}

// ── Paths ────────────────────────────────────────────────────────────────────

/** Every value a dotted path reaches, walking into arrays of documents as MongoDB does. */
export function resolvePath(value: any, parts: string[]): any[] {
  if (parts.length === 0) return [value];
  if (Array.isArray(value)) {
    const out: any[] = [];
    const [head, ...rest] = parts;
    if (/^\d+$/.test(head)) out.push(...resolvePath(value[Number(head)], rest));
    for (const el of value) if (isPlainObject(el) || Array.isArray(el)) {
      if (isPlainObject(el)) out.push(...resolvePath(el, parts));
    }
    return out.length ? out : [undefined];
  }
  if (!isPlainObject(value)) return [undefined];
  return resolvePath(value[parts[0]], parts.slice(1));
}

/** The first value at a path (sorting, index keys, $group keys). */
export function getPath(doc: any, path: string): any {
  let cur = doc;
  for (const p of path.split(".")) {
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur) && !/^\d+$/.test(p)) {
      const vals = cur.map(el => (isPlainObject(el) ? el[p] : undefined)).filter(v => v !== undefined);
      cur = vals.length ? vals : undefined;
      continue;
    }
    if (typeof cur !== "object" || isBsonLeaf(cur)) return undefined;
    cur = cur[p];
  }
  return cur;
}

// ── Matching ─────────────────────────────────────────────────────────────────

const TYPE_ALIASES: Record<string, (v: any) => boolean> = {
  double: v => typeof v === "number" || v?._bsontype === "Double",
  string: v => typeof v === "string",
  object: v => isPlainObject(v),
  array: v => Array.isArray(v),
  binData: v => v?._bsontype === "Binary",
  objectId: v => v?._bsontype === "ObjectId",
  bool: v => typeof v === "boolean",
  date: v => v instanceof Date,
  null: v => v === null,
  regex: v => v instanceof RegExp,
  int: v => (typeof v === "number" && Number.isInteger(v)) || v?._bsontype === "Int32",
  long: v => v?._bsontype === "Long",
  decimal: v => v?._bsontype === "Decimal128",
  number: v => numeric(v) !== null,
};
const TYPE_CODES: Record<number, string> = { 1: "double", 2: "string", 3: "object", 4: "array", 5: "binData", 7: "objectId", 8: "bool", 9: "date", 10: "null", 11: "regex", 16: "int", 18: "long", 19: "decimal" };

function typeMatches(v: any, t: any): boolean {
  const name = typeof t === "number" ? TYPE_CODES[t] : t;
  const test = TYPE_ALIASES[name];
  if (!test) throw new Error(`SQLite backend: unsupported $type ${JSON.stringify(t)}`);
  return test(v);
}

function toRegExp(pattern: any, options?: string): RegExp {
  if (pattern instanceof RegExp) return options ? new RegExp(pattern.source, options) : pattern;
  return new RegExp(String(pattern), (options || "").replace(/[^imsu]/g, ""));
}

/** True when no key of `v` is an operator ($…). */
export const isOperatorFree = (v: Doc) => !Object.keys(v).some(k => k.startsWith("$"));

const isOperatorObject = (v: any) => isPlainObject(v) && Object.keys(v).length > 0 && Object.keys(v).every(k => k.startsWith("$"));

/** Candidate values for one path: each reached value, plus each element of a reached array. */
function expand(values: any[]): any[] {
  const out: any[] = [];
  for (const v of values) { out.push(v); if (Array.isArray(v)) out.push(...v); }
  return out;
}

function eqAny(values: any[], target: any): boolean {
  if (target instanceof RegExp) return expand(values).some(v => typeof v === "string" && target.test(v));
  if (target === null) return values.some(v => v === null || v === undefined) || expand(values).some(v => v === null);
  return expand(values).some(v => equals(v, target));
}

function cmpAny(values: any[], target: any, ok: (c: number) => boolean): boolean {
  return expand(values).some(v => rank(v) === rank(target) && ok(compare(v, target)));
}

function matchOperators(values: any[], ops: Doc, doc: Doc): boolean {
  for (const op of Object.keys(ops)) {
    const arg = ops[op];
    switch (op) {
      case "$eq": if (!eqAny(values, arg)) return false; break;
      case "$ne": if (eqAny(values, arg)) return false; break;
      case "$gt": if (!cmpAny(values, arg, c => c > 0)) return false; break;
      case "$gte": if (!cmpAny(values, arg, c => c >= 0)) return false; break;
      case "$lt": if (!cmpAny(values, arg, c => c < 0)) return false; break;
      case "$lte": if (!cmpAny(values, arg, c => c <= 0)) return false; break;
      case "$in": if (!(arg as any[]).some(t => eqAny(values, t))) return false; break;
      case "$nin": if ((arg as any[]).some(t => eqAny(values, t))) return false; break;
      case "$exists": if (values.some(v => v !== undefined) !== Boolean(arg)) return false; break;
      case "$type": {
        const types = Array.isArray(arg) ? arg : [arg];
        const cands = values.flatMap(v => (Array.isArray(v) ? [v, ...v] : [v])).filter(v => v !== undefined);
        if (!cands.some(v => types.some(t => typeMatches(v, t)))) return false;
        break;
      }
      case "$regex": {
        const re = toRegExp(arg, ops.$options);
        if (!expand(values).some(v => typeof v === "string" && re.test(v))) return false;
        break;
      }
      case "$options": break;
      case "$size": if (!values.some(v => Array.isArray(v) && v.length === arg)) return false; break;
      case "$all": if (!(arg as any[]).every(t => eqAny(values, t))) return false; break;
      case "$elemMatch": {
        const ok = values.some(v => Array.isArray(v) && v.some(el =>
          isOperatorObject(arg) ? matchOperators([el], arg, doc) : isPlainObject(el) && matches(el, arg)));
        if (!ok) return false;
        break;
      }
      case "$not": {
        const inner = arg instanceof RegExp ? { $regex: arg } : arg;
        if (matchOperators(values, inner, doc)) return false;
        break;
      }
      default: throw new Error(`SQLite backend: unsupported query operator ${op}`);
    }
  }
  return true;
}

/** True when `doc` satisfies the MongoDB query `filter`. */
export function matches(doc: Doc, filter: Doc | undefined | null): boolean {
  if (!filter) return true;
  for (const key of Object.keys(filter)) {
    const cond = filter[key];
    if (cond === undefined) continue;
    switch (key) {
      case "$and": if (!(cond as Doc[]).every(f => matches(doc, f))) return false; continue;
      case "$or": if (!(cond as Doc[]).some(f => matches(doc, f))) return false; continue;
      case "$nor": if ((cond as Doc[]).some(f => matches(doc, f))) return false; continue;
      case "$comment": continue;
    }
    if (key.startsWith("$")) throw new Error(`SQLite backend: unsupported top-level operator ${key}`);
    const values = resolvePath(doc, key.split("."));
    if (isOperatorObject(cond)) { if (!matchOperators(values, cond, doc)) return false; }
    else if (!eqAny(values, cond)) return false;
  }
  return true;
}

// ── Projection and sort ──────────────────────────────────────────────────────

function deletePathIn(doc: Doc, path: string) {
  const parts = path.split(".");
  const walk = (cur: any, i: number) => {
    if (Array.isArray(cur)) { cur.forEach(el => walk(el, i)); return; }
    if (!isPlainObject(cur)) return;
    if (i === parts.length - 1) { delete cur[parts[i]]; return; }
    walk(cur[parts[i]], i + 1);
  };
  walk(doc, 0);
}

function mergeDeep(a: Doc, b: Doc): Doc {
  for (const k of Object.keys(b)) {
    if (isPlainObject(a[k]) && isPlainObject(b[k])) mergeDeep(a[k], b[k]);
    else a[k] = b[k];
  }
  return a;
}

/** Applies an inclusion or exclusion projection; `_id` is kept unless excluded. */
export function project(doc: Doc, projection: Doc | undefined | null): Doc {
  if (!projection || !Object.keys(projection).length) return doc;
  const keys = Object.keys(projection);
  for (const k of keys) {
    const v = projection[k];
    if (isPlainObject(v)) throw new Error(`SQLite backend: unsupported projection for ${k}`);
  }
  const truthy = (v: any) => v === true || (typeof v === "number" && v !== 0) || v === "1";
  const inclusive = keys.some(k => k !== "_id" && truthy(projection[k]));
  if (!inclusive) {
    const out = clone(doc);
    for (const k of keys) if (!truthy(projection[k])) deletePathIn(out, k);
    return out;
  }
  const out: Doc = {};
  if (!("_id" in projection) || truthy(projection._id)) if (doc._id !== undefined) out._id = clone(doc._id);
  for (const k of keys) {
    if (k === "_id" || !truthy(projection[k])) continue;
    const parts = k.split(".");
    if (parts.length === 1) { if (k in doc) out[k] = clone(doc[k]); continue; }
    const picked = pickNested(doc, parts);
    if (picked !== undefined) mergeDeep(out, { [parts[0]]: picked });
  }
  return out;
}

/** The subtree of `src` holding only `parts` (dotted inclusion), or undefined. */
function pickNested(src: any, parts: string[]): any {
  const v = src?.[parts[0]];
  if (v === undefined) return undefined;
  if (parts.length === 1) return clone(v);
  if (Array.isArray(v)) return v.filter(isPlainObject).map(el => pickNested({ x: el }, ["x", ...parts.slice(1)]) ?? {});
  if (!isPlainObject(v)) return undefined;
  const inner = pickNested(v, parts.slice(1));
  return inner === undefined ? undefined : { [parts[1]]: inner };
}

export type SortSpec = [string, 1 | -1][];

export function normalizeSort(sort: any): SortSpec {
  if (!sort) return [];
  const dir = (v: any): 1 | -1 => (v === -1 || v === "desc" || v === "descending" ? -1 : 1);
  if (sort instanceof Map) return [...sort.entries()].map(([k, v]) => [k, dir(v)]);
  if (Array.isArray(sort)) {
    if (sort.length === 2 && typeof sort[0] === "string" && !Array.isArray(sort[1])) return [[sort[0], dir(sort[1])]];
    return sort.map((s: any) => (Array.isArray(s) ? [s[0], dir(s[1])] : [s, 1]));
  }
  if (typeof sort === "string") return [[sort, 1]];
  return Object.keys(sort).map(k => {
    if (isPlainObject(sort[k])) throw new Error(`SQLite backend: unsupported sort on ${k}`);
    return [k, dir(sort[k])];
  });
}

function sortKey(doc: Doc, path: string, d: 1 | -1): any {
  const v = getPath(doc, path);
  if (!Array.isArray(v)) return v;
  if (!v.length) return undefined;
  return v.reduce((best, x) => (compare(x, best) * d < 0 ? x : best));
}

export function sortDocs(docs: Doc[], spec: SortSpec): Doc[] {
  if (!spec.length) return docs;
  return docs.sort((a, b) => {
    for (const [path, d] of spec) {
      const c = compare(sortKey(a, path, d), sortKey(b, path, d));
      if (c) return c * d;
    }
    return 0;
  });
}

export { BSON };
