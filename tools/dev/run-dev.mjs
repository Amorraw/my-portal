#!/usr/bin/env node
// Starts the finance API, the finance web app and the portal together.
//   node tools/dev/run-dev.mjs            your version: your sources, projects and ideas (personal data folder)
//   node tools/dev/run-dev.mjs --public   the published version: sample data only, as a new user sees it
// Both run the same code. Only the data folder differs.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { personalDataDir, preparePublicData, repoRoot } from "./data-dir.mjs";

const publicMode = process.argv.includes("--public");
const dir = publicMode ? preparePublicData() : personalDataDir();
mkdirSync(dir, { recursive: true });

const env = {
  ...process.env,
  PORTAL_PROFILE: publicMode ? "public" : "personal",
  PORTAL_DATA_DIR: dir,
  // The finance app's local database (SQLite), next to the rest of this profile's data.
  FINANCE_DB_PATH: path.join(dir, "finance.db"),
};
console.log(`My Portal (${env.PORTAL_PROFILE}) - data: ${dir}`);
console.log("Open http://localhost:5174 when the servers are up.\n");

const nx = path.join(repoRoot, "node_modules", "nx", "dist", "bin", "nx.js");
const child = spawn(process.execPath, [nx, "run-many", "-t", "dev", "-p", "server", "web", "portal"], { cwd: repoRoot, env, stdio: "inherit" });
child.on("exit", code => process.exit(code ?? 0));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
