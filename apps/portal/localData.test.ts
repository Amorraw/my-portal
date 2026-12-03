import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { localDataMiddleware } from "./localData";

let dir: string;
let server: Server;
let base: string;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "portal-local-"));
  const mw = localDataMiddleware(dir);
  server = createServer((req, res) => mw(req as never, res, () => { res.statusCode = 404; res.end("next"); }));
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  const a = server.address();
  base = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
});
afterAll(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

const put = (name: string, body: string, headers: Record<string, string> = {}) =>
  fetch(`${base}/local/${name}.json`, { method: "PUT", headers: { "Content-Type": "application/json", ...headers }, body });

describe("local data endpoint", () => {
  it("answers 204 for a file not created yet, then saves and reads it back", async () => {
    expect((await fetch(`${base}/local/ideas.json`)).status).toBe(204);
    expect((await put("ideas", JSON.stringify([{ id: "a" }]))).status).toBe(200);
    const r = await fetch(`${base}/local/ideas.json`);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual([{ id: "a" }]);
    expect(JSON.parse(readFileSync(path.join(dir, "ideas.json"), "utf8"))).toEqual([{ id: "a" }]);
    expect(existsSync(path.join(dir, "ideas.json.tmp"))).toBe(false);
  });

  it("serves only the known file names", async () => {
    writeFileSync(path.join(dir, "secret.json"), "{}");
    expect((await fetch(`${base}/local/secret.json`)).status).toBe(404);
    expect((await fetch(`${base}/local/neutral-denylist.json`)).status).toBe(404);
    expect((await fetch(`${base}/local/..%2Fpackage.json`)).status).toBe(404); // not matched: passed on, never read
  });

  it("refuses cross-origin writes, non-JSON, wrong shapes and bad JSON", async () => {
    expect((await put("ideas", "[]", { Origin: "https://evil.example" })).status).toBe(403);
    expect((await fetch(`${base}/local/ideas.json`, { method: "PUT", headers: { "Content-Type": "text/plain" }, body: "[]" })).status).toBe(415);
    expect((await put("ideas", "{}")).status).toBe(400);
    expect((await put("portal", "[]")).status).toBe(400);
    expect((await put("projects", "{nope")).status).toBe(400);
    expect((await fetch(`${base}/local/ideas.json`, { method: "DELETE" })).status).toBe(405);
  });

  it("refuses bodies over 2 MB", async () => {
    const big = JSON.stringify(["x".repeat(2 * 1024 * 1024 + 10)]);
    const r = await put("ideas", big).catch(() => null);
    expect(r === null || r.status === 413).toBe(true);
    expect(JSON.parse(readFileSync(path.join(dir, "ideas.json"), "utf8"))).toEqual([{ id: "a" }]);
  });

  it("ships valid example files in local.example/", () => {
    const ex = path.join(__dirname, "..", "..", "local.example");
    for (const name of ["portal", "projects", "ideas"]) {
      const data = JSON.parse(readFileSync(path.join(ex, name + ".json"), "utf8"));
      expect(name === "portal" ? Array.isArray(data.connectors) : Array.isArray(data)).toBe(true);
    }
  });

  it("reports a broken file instead of crashing", async () => {
    writeFileSync(path.join(dir, "projects.json"), "{broken");
    expect((await fetch(`${base}/local/projects.json`)).status).toBe(500);
  });
});
