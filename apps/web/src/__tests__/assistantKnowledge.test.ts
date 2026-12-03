import { describe, it, expect } from "vitest";
// ?raw reads the files as text without needing @types/node in the app tsconfig.
import guideRaw from "../../../../docs/finance/USER_GUIDE.md?raw";
import savedRaw from "../../../server/src/assistant/appKnowledge.json?raw";
import { buildAppKnowledge, knownRoutes } from "../assistant/knowledge";
import { ALL_LINKED_ITEMS } from "../nav/stages";

// The generator normalises line endings, so a CRLF checkout must not count as stale.
const lf = (s: string) => s.split("\r\n").join("\n");

describe("assistant knowledge", () => {
  it("is up to date with the nav map, section guides and USER_GUIDE.md (run `npm run gen:assistant-knowledge` if this fails)", () => {
    const saved = JSON.parse(savedRaw);
    expect(saved.text).toBe(buildAppKnowledge(lf(guideRaw)));
    expect(saved.routes).toEqual(knownRoutes());
  });

  it("links every sidebar and account-menu page so the assistant can point to it", () => {
    const text = buildAppKnowledge("");
    for (const item of ALL_LINKED_ITEMS) expect(text).toContain(`](${item.to})`);
  });

  it("lists every linkable route, including the dashboard and section overviews", () => {
    const routes = knownRoutes();
    expect(routes).toContain("/");
    expect(routes).toContain("/guide/start");
    for (const item of ALL_LINKED_ITEMS) expect(routes).toContain(item.to);
  });
});
