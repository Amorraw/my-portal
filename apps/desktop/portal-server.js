// The My Portal page server for the desktop app. main.js runs it as a child
// process on Electron's own Node (ELECTRON_RUN_AS_NODE), like the finance server.
//
// One origin, http://127.0.0.1:<PORTAL_PORT>, serves what `npm run dev` serves on
// :5174 (apps/portal/vite.config.ts):
//   /local/<name>.json   your files, read and written where they already are
//                        (PORTAL_DATA_DIR). Same rules as apps/portal/localData.ts:
//                        only the known names, only this computer, only
//                        same-origin JSON writes under 2 MB, atomic replace.
//   /api/...             passed through to the finance server (FINANCE_API_URL),
//                        so its session cookie belongs to this origin as in dev.
//   everything else      the built portal (PORTAL_DIST), index.html for app routes.
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORTAL_PORT);
const DATA_DIR = path.resolve(process.env.PORTAL_DATA_DIR);
const DIST = path.resolve(process.env.PORTAL_DIST);
const API = new URL(process.env.FINANCE_API_URL);

// Keep in step with LOCAL_FILE_NAMES in libs/core/src/local.ts.
const LOCAL_FILE_NAMES = ["portal", "projects", "ideas"];
const MAX = 2 * 1024 * 1024;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function isLoopback(req) {
  const a = req.socket.remoteAddress || "";
  return a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1";
}

function send(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(body));
}

function localData(req, res, name) {
  if (!LOCAL_FILE_NAMES.includes(name)) return send(res, 404, { message: "Unknown local file." });
  const file = path.join(DATA_DIR, name + ".json");

  if (req.method === "GET") {
    // 204, not 404: a file you have not created yet is normal, not an error.
    if (!fs.existsSync(file)) { res.writeHead(204, { "Cache-Control": "no-store" }); return res.end(); }
    try { return send(res, 200, JSON.parse(fs.readFileSync(file, "utf8"))); }
    catch { return send(res, 500, { message: `${name}.json in your data folder is not valid JSON.` }); }
  }

  if (req.method === "PUT") {
    const origin = req.headers.origin;
    if (origin && origin !== `http://${req.headers.host}`) return send(res, 403, { message: "Cross-origin write refused." });
    if (!(req.headers["content-type"] || "").startsWith("application/json")) return send(res, 415, { message: "JSON only." });
    let size = 0;
    let aborted = false;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX) { aborted = true; send(res, 413, { message: "Too large." }); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      if (aborted) return;
      let data;
      try { data = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
      catch { return send(res, 400, { message: "Body is not valid JSON." }); }
      const okShape = name === "portal" ? data !== null && typeof data === "object" && !Array.isArray(data) : Array.isArray(data);
      if (!okShape) return send(res, 400, { message: `Unexpected shape for ${name}.json.` });
      try {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        const tmp = file + ".tmp";
        fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n");
        fs.renameSync(tmp, file); // atomic replace: a crash never leaves half a file
      } catch (err) {
        return send(res, 500, { message: `Could not save ${name}.json: ${err.message}` });
      }
      return send(res, 200, { ok: true });
    });
    return;
  }
  return send(res, 405, { message: "GET or PUT only." });
}

function proxyApi(req, res) {
  const upstream = http.request(
    { hostname: API.hostname, port: API.port, method: req.method, path: req.url, headers: req.headers },
    (up) => { res.writeHead(up.statusCode || 502, up.headers); up.pipe(res); },
  );
  upstream.on("error", (err) => {
    if (!res.headersSent) send(res, 502, { message: `Personal Finance is not answering: ${err.message}` });
    else res.destroy();
  });
  req.pipe(upstream);
}

function staticFile(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { message: "GET only." });
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, "http://x").pathname); }
  catch { return send(res, 400, { message: "Bad path." }); }
  let file = path.join(DIST, path.normalize(rel));
  if (file !== DIST && !file.startsWith(DIST + path.sep)) return send(res, 403, { message: "Outside the app." });
  let stat = null;
  try { stat = fs.statSync(file); } catch {}
  if (!stat || !stat.isFile()) {
    // A missing asset is a 404; any other path is an app route, so serve the app.
    if (path.extname(rel)) return send(res, 404, { message: "Not found." });
    file = path.join(DIST, "index.html");
  }
  const isIndex = path.basename(file) === "index.html";
  res.writeHead(200, {
    "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream",
    "Cache-Control": isIndex ? "no-store" : "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  });
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer((req, res) => {
  if (!isLoopback(req)) return send(res, 403, { message: "My Portal only answers this computer." });
  const url = req.url || "/";
  const local = /^\/local\/([a-z-]+)\.json(?:\?.*)?$/.exec(url);
  if (local) return localData(req, res, local[1]);
  if (url === "/api" || url.startsWith("/api/") || url.startsWith("/api?")) return proxyApi(req, res);
  return staticFile(req, res);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`My Portal on http://127.0.0.1:${PORT} (data: ${DATA_DIR})`);
});
