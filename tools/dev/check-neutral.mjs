#!/usr/bin/env node
// Keeps the repo neutral: no school, course-provider, service or personal names in committed files.
// The words to look for are in neutral-denylist.txt in your data folder (one per line, # for comments),
// MyPortalData in your home folder unless PORTAL_DATA_DIR says otherwise (tools/dev/data-dir.mjs).
// That list is local because it contains the very names it guards against.
//
//   node tools/dev/check-neutral.mjs            files git tracks now
//   node tools/dev/check-neutral.mjs --staged   staged changes (pre-commit hook)
//   node tools/dev/check-neutral.mjs --history  every commit, and commit authors (run before a first push)
//
// Exit code 1 when anything is found. Matches are whole words, case-insensitive.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { personalDataDir, repoRoot as root } from "./data-dir.mjs";

const listFile = path.join(personalDataDir(), "neutral-denylist.txt");
const mode = process.argv[2] || "--tracked";

if (!existsSync(listFile)) {
  console.log(`No deny-list at ${listFile}: nothing to check. See docs/local-data.md.`);
  process.exit(0);
}
const terms = readFileSync(listFile, "utf8").split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith("#"));
if (!terms.length) process.exit(0);

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "[\\s_-]+");
const re = new RegExp(`(?<![\\w])(${terms.map(esc).join("|")})(?![\\w])`, "i");
// Software licence names are not about you ("MIT License", "MIT-licensed").
const allowed = /\bMIT[- ](licen[sc]ed?|licen[sc]e)\b|"license":\s*"MIT"|SPDX-License-Identifier|^\+?\s*MIT\s*$/i;
const skip = /(^|\/)(package-lock\.json|requirements\.lock|.*\.(png|jpe?g|gif|ico|webp|pdf|woff2?|ttf|zip|exe))$/i;

const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 30 });
const hits = [];
const scanText = (where, text) => {
  text.split(/\r?\n/).forEach((line, i) => {
    const m = line.match(re);
    if (m && !allowed.test(line)) hits.push(`${where}:${i + 1}: "${m[1]}"`);
  });
};

if (mode === "--history") {
  for (const a of new Set(git("log", "--all", "--format=%an <%ae>|%cn <%ce>").split(/\r?\n/).flatMap(l => l.split("|")).filter(Boolean))) {
    const m = a.match(re);
    if (m) hits.push(`commit author/committer ${a.replace(/<.*>/, "<…>")}: "${m[1]}"`);
  }
  let commit = "";
  for (const line of git("log", "--all", "-p", "--format=@@commit %h %s", "--", ".", ":(exclude)*package-lock.json", ":(exclude)*.lock").split(/\r?\n/)) {
    if (line.startsWith("@@commit ")) { commit = line.slice(9, 16); const m = line.match(re); if (m) hits.push(`commit ${commit} message: "${m[1]}"`); continue; }
    if (line.startsWith("+") && !line.startsWith("+++")) { const m = line.match(re); if (m && !allowed.test(line)) hits.push(`commit ${commit}: "${m[1]}"`); }
  }
} else {
  const files = (mode === "--staged" ? git("diff", "--cached", "--name-only", "--diff-filter=ACMR") : git("ls-files")).split(/\r?\n/).filter(f => f && !skip.test(f));
  for (const f of files) {
    const p = path.join(root, f);
    const top = path.relative(root, p).split(path.sep)[0];
    if (top === "local" || top === ".public-preview") { hits.push(`${f}: files under ${top}/ must not be committed`); continue; }
    const m = f.match(re); if (m) hits.push(`${f}: file name contains "${m[1]}"`);
    let text;
    try { text = mode === "--staged" ? git("show", `:${f}`) : readFileSync(p, "utf8"); } catch { continue; }
    if (text.includes("\u0000")) continue;
    scanText(f, text);
  }
}

const unique = [...new Set(hits)];
if (unique.length) {
  console.error(`Neutral-names check: ${unique.length} finding(s)\n` + unique.slice(0, 200).map(h => "  " + h).join("\n") + (unique.length > 200 ? "\n  …" : ""));
  process.exit(1);
}
console.log(`Neutral-names check passed (${mode.slice(2)}, ${terms.length} terms).`);
