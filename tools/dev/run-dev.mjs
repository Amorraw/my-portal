#!/usr/bin/env node
// Starts the finance API, the finance web app and the portal together.
//   node tools/dev/run-dev.mjs            your version: your sources, projects and ideas (personal data folder)
//   node tools/dev/run-dev.mjs --public   the published version: sample data only, as a new user sees it
//   node tools/dev/run-dev.mjs --finance  only the finance API and app (same data folder, same local demo)
// Both run the same code. Only the data folder differs.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { personalDataDir, preparePublicData, repoRoot } from "./data-dir.mjs";

// The finance server stores its data with node:sqlite, built into Node 22.13 and later.
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`Node ${process.versions.node} is too old: My Portal needs Node 24 (the repo's copy in .tools/node).`);
  console.error("Open a terminal with tools/dev/portal-shell.cmd and run npm run dev there.");
  process.exit(1);
}

const publicMode = process.argv.includes("--public");
const dir = publicMode ? preparePublicData() : personalDataDir();
mkdirSync(dir, { recursive: true });

// The servers' own tools (nodemon, ts-node, vite) run on this same Node. Windows
// spells the variable "Path", so keep whichever name is already there.
const pathKey = Object.keys(process.env).find(k => k.toUpperCase() === "PATH") || "PATH";
const env = {
  ...process.env,
  [pathKey]: path.dirname(process.execPath) + path.delimiter + (process.env[pathKey] || ""),
  PORTAL_PROFILE: publicMode ? "public" : "personal",
  PORTAL_DATA_DIR: dir,
  // The finance app's local database (SQLite), next to the rest of this profile's data.
  FINANCE_DB_PATH: path.join(dir, "finance.db"),
  // Personal Finance runs on generated demo data only: one demo account, signed in
  // automatically, no sign-up (apps/server/src/utils/localDemo.ts).
  LOCAL_DEMO: "1",
};
// Ports: API 3000, finance app 5173, portal 5174, unless set before starting.
env.FINANCE_API_PORT ||= "3000";
env.FINANCE_WEB_PORT ||= "5173";
env.PORTAL_PORT ||= "5174";
env.PORT = env.FINANCE_API_PORT;
console.log(`My Portal (${env.PORTAL_PROFILE}) - data: ${dir}`);
console.log(`Open http://localhost:${env.PORTAL_PORT} when the servers are up.\n`);

const nx = path.join(repoRoot, "node_modules", "nx", "dist", "bin", "nx.js");
const projects = process.argv.includes("--finance") ? ["server", "web"] : ["server", "web", "portal"];
const child = spawn(process.execPath, [nx, "run-many", "-t", "dev", "-p", ...projects], { cwd: repoRoot, env, stdio: "inherit" });
child.on("exit", code => process.exit(code ?? 0));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
