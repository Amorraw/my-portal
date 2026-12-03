// Regenerates server/src/assistant/appKnowledge.json from the app's own nav map,
// section guides and USER_GUIDE.md. Run after changing any of them:
//   npm run gen:assistant-knowledge      (from web/)
// src/__tests__/assistantKnowledge.test.ts fails while the file is out of date.
// The script is bundled by esbuild to a cache path before it runs, so paths are
// resolved from the working directory (web/, which npm sets) rather than the file.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildAppKnowledge, knownRoutes } from "../src/assistant/knowledge";

// In the My Portal monorepo: process.cwd() = apps/web, the guide is in docs/finance/.
const apps = path.resolve(process.cwd(), "..");
const guide = readFileSync(path.join(apps, "..", "docs", "finance", "USER_GUIDE.md"), "utf8").replace(/\r\n/g, "\n");
const out = path.join(apps, "server/src/assistant/appKnowledge.json");

mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ text: buildAppKnowledge(guide), routes: knownRoutes() }, null, 2) + "\n");
console.log(`Wrote ${path.relative(apps, out)}`);
