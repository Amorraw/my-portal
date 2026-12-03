// Serves your local data (docs/local-data.md) to the portal in development and preview:
//   GET /local/<name>.json   read  (204 when the file does not exist yet)
//   PUT /local/<name>.json   write (JSON body, up to 2 MB)
// Only the names in LOCAL_FILE_NAMES, only from this machine, only same-origin writes.
// The files live in your data folder: PORTAL_DATA_DIR, set by tools/dev/run-dev.mjs
// (MyPortalData in your home folder, or the sample copy for `npm run dev:public`).
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import os from "node:os";
import path from "node:path";
import type { Connect, Plugin } from "vite";
import { LOCAL_FILE_NAMES } from "../../libs/core/src/local";

const MAX = 2 * 1024 * 1024;

export function localDataDir(): string {
  return path.resolve(process.env.PORTAL_DATA_DIR || path.join(os.homedir(), "MyPortalData"));
}

function isLoopback(req: IncomingMessage): boolean {
  const a = req.socket.remoteAddress || "";
  return a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1";
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(body));
}

export function localDataMiddleware(dir = localDataDir()): Connect.NextHandleFunction {
  return (req, res, next) => {
    const m = /^\/local\/([a-z-]+)\.json(?:\?.*)?$/.exec(req.url || "");
    if (!m) return next();
    const name = m[1];
    if (!isLoopback(req)) return send(res, 403, { message: "Local data is only served to this computer." });
    if (!(LOCAL_FILE_NAMES as readonly string[]).includes(name)) return send(res, 404, { message: "Unknown local file." });
    const file = path.join(dir, name + ".json");

    if (req.method === "GET") {
      // 204, not 404: a file you have not created yet is normal, not an error.
      if (!existsSync(file)) { res.statusCode = 204; res.setHeader("Cache-Control", "no-store"); return res.end(); }
      try { return send(res, 200, JSON.parse(readFileSync(file, "utf8"))); }
      catch { return send(res, 500, { message: `${name}.json in your data folder is not valid JSON.` }); }
    }

    if (req.method === "PUT") {
      // Same-origin only: a page on another site cannot write your files.
      const origin = req.headers.origin;
      if (origin && origin !== `http://${req.headers.host}`) return send(res, 403, { message: "Cross-origin write refused." });
      if (!(req.headers["content-type"] || "").startsWith("application/json")) return send(res, 415, { message: "JSON only." });
      let size = 0;
      const chunks: Buffer[] = [];
      let aborted = false;
      req.on("data", (c: Buffer) => {
        size += c.length;
        if (size > MAX) { aborted = true; send(res, 413, { message: "Too large." }); req.destroy(); return; }
        chunks.push(c);
      });
      req.on("end", () => {
        if (aborted) return;
        let data: unknown;
        try { data = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
        catch { return send(res, 400, { message: "Body is not valid JSON." }); }
        const okShape = name === "portal" ? data !== null && typeof data === "object" && !Array.isArray(data) : Array.isArray(data);
        if (!okShape) return send(res, 400, { message: `Unexpected shape for ${name}.json.` });
        mkdirSync(dir, { recursive: true });
        const tmp = file + ".tmp";
        writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n");
        renameSync(tmp, file); // atomic replace: a crash never leaves half a file
        return send(res, 200, { ok: true });
      });
      return;
    }
    return send(res, 405, { message: "GET or PUT only." });
  };
}

export function localDataPlugin(): Plugin {
  return {
    name: "my-portal-local-data",
    configureServer(server) { server.middlewares.use(localDataMiddleware()); },
    configurePreviewServer(server) { server.middlewares.use(localDataMiddleware()); },
  };
}
