// MongoDB update operators over plain documents, for the SQLite backend.
// Covers what Mongoose generates ($set, $unset, $inc, $setOnInsert, $push with
// $each, $addToSet, $pull, $pullAll, $pop, $min, $max, $mul, $rename,
// $currentDate) and whole-document replacement.
import { clone, compare as compareLoose, equals, isOperatorFree, isPlainObject, matches, type Doc } from "./query";

function walkTo(doc: Doc, path: string, create: boolean): { parent: any; key: string } | null {
  const parts = path.split(".");
  if (parts.includes("$") || parts.some(p => p.startsWith("$["))) {
    throw new Error(`SQLite backend: positional update paths are not supported (${path})`);
  }
  let cur: any = doc;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    let next = Array.isArray(cur) ? cur[Number(p)] : cur[p];
    if (next === undefined || next === null) {
      if (!create) return null;
      next = /^\d+$/.test(parts[i + 1]) ? [] : {};
      if (Array.isArray(cur)) cur[Number(p)] = next; else cur[p] = next;
    } else if (typeof next !== "object") {
      if (!create) return null;
      throw new Error(`SQLite backend: cannot create field '${parts[i + 1]}' in element {${p}: ${JSON.stringify(next)}}`);
    }
    cur = next;
  }
  return { parent: cur, key: parts[parts.length - 1] };
}

function get(doc: Doc, path: string): any {
  const at = walkTo(doc, path, false);
  if (!at) return undefined;
  return Array.isArray(at.parent) ? at.parent[Number(at.key)] : at.parent[at.key];
}

function set(doc: Doc, path: string, value: any) {
  const at = walkTo(doc, path, true)!;
  if (Array.isArray(at.parent)) at.parent[Number(at.key)] = value; else at.parent[at.key] = value;
}

function unset(doc: Doc, path: string) {
  const at = walkTo(doc, path, false);
  if (!at) return;
  if (Array.isArray(at.parent)) at.parent[Number(at.key)] = null; else delete at.parent[at.key];
}

function num(v: any): number {
  if (typeof v === "number") return v;
  if (v && typeof v === "object" && typeof v.valueOf === "function") return Number(v.toString());
  return NaN;
}

function arrayAt(doc: Doc, path: string, op: string): any[] {
  const cur = get(doc, path);
  if (cur === undefined || cur === null) { const a: any[] = []; set(doc, path, a); return a; }
  if (!Array.isArray(cur)) throw new Error(`SQLite backend: ${op} needs an array at '${path}'`);
  return cur;
}

const eachOf = (v: any): any[] => (isPlainObject(v) && "$each" in v ? v.$each : [v]);

function pullMatches(el: any, cond: any): boolean {
  if (isPlainObject(cond) && !isOperatorFree(cond)) return matches({ v: el }, { v: cond });
  if (isPlainObject(cond) && isPlainObject(el)) return matches(el, cond);
  return equals(el, cond);
}

/**
 * Applies `update` to `doc` in place. `isInsert` is true for the document an
 * upsert creates (so $setOnInsert applies). Returns the document, which for a
 * replacement is a new object.
 */
export function applyUpdate(doc: Doc, update: Doc, isInsert: boolean): Doc {
  if (Array.isArray(update)) throw new Error("SQLite backend: pipeline updates are not supported");
  const keys = Object.keys(update);
  if (!keys.some(k => k.startsWith("$"))) {
    const replaced = clone(update);
    if (doc._id !== undefined) replaced._id = doc._id;
    return replaced;
  }
  for (const op of keys) {
    const fields = update[op] || {};
    for (const path of Object.keys(fields)) {
      const arg = fields[path];
      switch (op) {
        case "$set": set(doc, path, clone(arg)); break;
        case "$setOnInsert": if (isInsert) set(doc, path, clone(arg)); break;
        case "$unset": unset(doc, path); break;
        case "$inc": { const cur = get(doc, path); set(doc, path, (cur === undefined || cur === null ? 0 : num(cur)) + num(arg)); break; }
        case "$mul": { const cur = get(doc, path); set(doc, path, (cur === undefined || cur === null ? 0 : num(cur)) * num(arg)); break; }
        case "$min": { const cur = get(doc, path); if (cur === undefined || compareLoose(arg, cur) < 0) set(doc, path, clone(arg)); break; }
        case "$max": { const cur = get(doc, path); if (cur === undefined || compareLoose(arg, cur) > 0) set(doc, path, clone(arg)); break; }
        case "$currentDate": set(doc, path, new Date()); break;
        case "$rename": { const cur = get(doc, path); if (cur !== undefined) { unset(doc, path); set(doc, String(arg), cur); } break; }
        case "$push": {
          const arr = arrayAt(doc, path, "$push");
          const items = eachOf(arg).map(clone);
          const pos = isPlainObject(arg) && typeof arg.$position === "number" ? arg.$position : arr.length;
          arr.splice(pos, 0, ...items);
          if (isPlainObject(arg) && arg.$sort !== undefined) throw new Error("SQLite backend: $push with $sort is not supported");
          if (isPlainObject(arg) && typeof arg.$slice === "number") {
            const s = arg.$slice;
            const kept = s >= 0 ? arr.slice(0, s) : arr.slice(s);
            arr.splice(0, arr.length, ...kept);
          }
          break;
        }
        case "$addToSet": {
          const arr = arrayAt(doc, path, "$addToSet");
          for (const item of eachOf(arg)) if (!arr.some(x => equals(x, item))) arr.push(clone(item));
          break;
        }
        case "$pull": {
          const arr = get(doc, path);
          if (Array.isArray(arr)) { const kept = arr.filter(el => !pullMatches(el, arg)); arr.splice(0, arr.length, ...kept); }
          break;
        }
        case "$pullAll": {
          const arr = get(doc, path);
          if (Array.isArray(arr)) { const kept = arr.filter(el => !(arg as any[]).some(x => equals(el, x))); arr.splice(0, arr.length, ...kept); }
          break;
        }
        case "$pop": {
          const arr = get(doc, path);
          if (Array.isArray(arr) && arr.length) { if (arg === -1) arr.shift(); else arr.pop(); }
          break;
        }
        default: throw new Error(`SQLite backend: unsupported update operator ${op}`);
      }
    }
  }
  return doc;
}

/**
 * The document an upsert starts from: the equality conditions of its filter
 * (`{a: 1}`, `{a: {$eq: 1}}`, and those inside `$and`).
 */
export function seedFromFilter(filter: Doc | undefined): Doc {
  const out: Doc = {};
  const take = (f: Doc | undefined) => {
    if (!f) return;
    for (const k of Object.keys(f)) {
      const v = f[k];
      if (k === "$and") { (v as Doc[]).forEach(take); continue; }
      if (k.startsWith("$")) continue;
      if (isPlainObject(v) && !isOperatorFree(v)) {
        if ("$eq" in v) set(out, k, clone(v.$eq));
        continue;
      }
      set(out, k, clone(v));
    }
  };
  take(filter);
  return out;
}
