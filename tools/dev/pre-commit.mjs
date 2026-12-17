#!/usr/bin/env node
// The checks run before every commit (tools/git-hooks/pre-commit). The same rules as
// .pre-commit-config.yaml, with no Python tooling needed:
//   1. personal data: bank exports, real .env files and databases never enter git;
//   2. large files: nothing over 1000 KB (installers, node_modules, database binaries);
//   3. neutral names: nothing from your deny-list (check-neutral.mjs --staged);
//   4. secrets: gitleaks scans the staged changes (values are redacted in its output).
// Only staged additions and changes are checked. Exit code 1 stops the commit.
// To check by hand: node tools/dev/pre-commit.mjs
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { repoRoot as root } from "./data-dir.mjs";

const MAX_KB = 1000;
// Keep in step with .pre-commit-config.yaml (forbid-personal-data) and .gitignore.
const PERSONAL = /(^data\/|(^|\/)\.env$|\.(csv|ofx|qfx|xlsx?)$|statement.*\.pdf$|\.(db|sqlite3?)$|\.db-(wal|shm|journal)$)/i;

const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
const staged = git("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z").split("\0").filter(Boolean);
const problems = [];

for (const f of staged) {
  if (PERSONAL.test(f)) problems.push(`${f}: personal data or a real .env/database file. Use demo profiles or synthetic data.`);
  const kb = Number(git("cat-file", "-s", `:${f}`)) / 1024;
  if (kb > MAX_KB) problems.push(`${f}: ${Math.round(kb)} KB, over the ${MAX_KB} KB limit.`);
}

const node = process.execPath;
const names = spawnSync(node, [path.join(root, "tools", "dev", "check-neutral.mjs"), "--staged"], { cwd: root, stdio: "inherit" });
if (names.status !== 0) problems.push("Deny-listed names found (see above).");

function findGitleaks() {
  const onPath = spawnSync("gitleaks", ["version"], { encoding: "utf8" });
  if (onPath.status === 0) return "gitleaks";
  if (process.platform !== "win32") return null;
  // winget installs it here; a terminal opened before the install has no PATH entry yet.
  const winget = path.join(os.homedir(), "AppData", "Local", "Microsoft", "WinGet");
  const link = path.join(winget, "Links", "gitleaks.exe");
  if (existsSync(link)) return link;
  const pkgs = path.join(winget, "Packages");
  if (!existsSync(pkgs)) return null;
  const dir = readdirSync(pkgs).find(d => d.startsWith("Gitleaks.Gitleaks"));
  const exe = dir && path.join(pkgs, dir, "gitleaks.exe");
  return exe && existsSync(exe) ? exe : null;
}

const gitleaks = findGitleaks();
if (!gitleaks) {
  problems.push("gitleaks is not installed, so staged changes cannot be checked for secrets. " +
    "Install it (winget install Gitleaks.Gitleaks, or brew install gitleaks) and commit again.");
} else if (staged.length) {
  const leaks = spawnSync(gitleaks, ["git", "--pre-commit", "--staged", "--redact", "--no-banner", "--verbose", "."], { cwd: root, stdio: "inherit" });
  if (leaks.status !== 0) problems.push("gitleaks found possible secrets in the staged changes (see above).");
}

if (problems.length) {
  console.error("\nCommit stopped:\n" + problems.map(p => "  - " + p).join("\n"));
  process.exit(1);
}
console.log(`Pre-commit checks passed (${staged.length} staged file(s)).`);
