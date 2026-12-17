#!/usr/bin/env node
// Points git at tools/git-hooks, so the checks in tools/dev/pre-commit.mjs run before
// every commit. Runs by itself on `npm install` at the repo root ("prepare"); safe to
// run again. Outside a git checkout (an unpacked copy) it does nothing.
import { execFileSync } from "node:child_process";
import { repoRoot as root } from "./data-dir.mjs";

try {
  execFileSync("git", ["rev-parse", "--git-dir"], { cwd: root, stdio: "ignore" });
} catch {
  process.exit(0);
}
execFileSync("git", ["config", "core.hooksPath", "tools/git-hooks"], { cwd: root });
console.log("Git hooks on: commits are checked by tools/dev/pre-commit.mjs.");
