// Where your data lives. Shared by the dev launcher, the names check and anything else in tools/.
//   personal (default): PORTAL_DATA_DIR, or MyPortalData in your home folder. Outside the repo,
//                       so nothing in it can be committed by accident.
//   public:             <repo>/.public-preview, refreshed from local.example/ on every start.
//                       Shows what a new user of the published app sees.
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export function personalDataDir() {
  return path.resolve(process.env.PORTAL_DATA_DIR || path.join(os.homedir(), "MyPortalData"));
}

export function publicDataDir() {
  return path.join(repoRoot, ".public-preview");
}

/** A fresh copy of the example data (sample projects, ideas and sources), minus the deny-list. */
export function preparePublicData() {
  const dir = publicDataDir();
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const name of ["portal.json", "projects.json", "ideas.json"]) {
    const from = path.join(repoRoot, "local.example", name);
    if (existsSync(from)) cpSync(from, path.join(dir, name));
  }
  return dir;
}
