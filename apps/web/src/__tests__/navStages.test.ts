import { describe, it, expect } from "vitest";
// Vite's ?raw import gives us App.tsx as text without pulling the React tree
// into this node-environment test run (and without needing @types/node).
import appSource from "../App.tsx?raw";
import {
  NAV_STAGES,
  NAV_SECTIONS,
  ACCOUNT_MENU_ITEMS,
  ALL_NAV_ITEMS,
  ALL_LINKED_ITEMS,
  sectionFor,
  sectionItems,
  stepRange,
  buildCollapsedSections,
  matchesItem,
  stageFor,
  nextStage,
  buildCollapsed,
  searchNav,
  NAV_SEARCH_INDEX,
} from "../nav/stages";

// These are pure-logic tests. vitest runs in the `node` environment here, so
// nothing below renders a component or touches the DOM — the sidebar markup and
// the footer are verified in the browser, not in this file.

describe("stage structure", () => {
  it("covers the eleven stages of the order of operations, numbered in order", () => {
    expect(NAV_STAGES.map(s => s.label)).toEqual([
      "Set up",
      "Get data in",
      "See the truth",
      "Fix leaks",
      "Kill debt",
      "Build goals",
      "Grow",
      "Shelter",
      "Protect",
      "Project",
      "Automate",
    ]);
    expect(NAV_STAGES.map(s => s.step)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it("gives every page exactly one home", () => {
    const paths = ALL_NAV_ITEMS.map(i => i.to);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("has unique stage ids and no empty stage", () => {
    const ids = NAV_STAGES.map(s => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    NAV_STAGES.forEach(s => expect(s.items.length).toBeGreaterThan(0));
  });

  it("labels and captions every stage, and labels + icons every item", () => {
    NAV_STAGES.forEach(s => {
      expect(s.label.length).toBeGreaterThan(0);
      expect(s.caption.length).toBeGreaterThan(0);
      s.items.forEach(i => {
        expect(i.label.length).toBeGreaterThan(0);
        expect(i.icon.length).toBeGreaterThan(0);
        expect(i.to.startsWith("/")).toBe(true);
      });
    });
  });
});

describe("no page was dropped in the restructure", () => {
  // The previous sidebar, verbatim, as the regression baseline: a redesign is
  // allowed to move and rename things, never to make a page unreachable.
  const PREVIOUS_SIDEBAR_PATHS = [
    "/", "/net-worth", "/path-forward",
    "/accounts", "/transactions", "/budgets", "/bills", "/recurring",
    "/spending-heatmap", "/paycheck-calculator",
    "/debts", "/debt-optimization",
    "/goals", "/annual-review",
    "/investment-recommendations", "/portfolio-rebalancing",
    "/investment-performance", "/etf-portfolios", "/gic-tracker",
    "/properties", "/fhsa-tracker", "/resp-tracker",
    "/tax-planning", "/rrsp-vs-tfsa", "/tfsa-room", "/tfsa-tracker",
    "/rrsp-tracker", "/income-types",
    "/insurance-planning",
    "/retirement", "/financial-planning", "/inflation-tracker",
    "/reports", "/import", "/bank-connections",
    "/ml-insights",
    "/notifications", "/settings", "/demo-profiles",
  ];

  it("still links every page the old sidebar linked", () => {
    const now = new Set(ALL_LINKED_ITEMS.map(i => i.to));
    const missing = PREVIOUS_SIDEBAR_PATHS.filter(p => !now.has(p));
    expect(missing).toEqual([]);
  });
});

describe("every nav path has a route", () => {
  // Reads App.tsx as text rather than importing it (importing would pull in the
  // whole React tree). This is what catches a typo'd path that would otherwise
  // render the catch-all instead of the page.
  it("matches a <Route path> in App.tsx", () => {
    const src = appSource as string;
    const routed = new Set(
      [...src.matchAll(/<Route\s+path="([^"]+)"/g)].map(m => m[1])
    );
    const unrouted = ALL_LINKED_ITEMS.map(i => i.to).filter(p => !routed.has(p));
    expect(unrouted).toEqual([]);
  });
});

describe("matchesItem", () => {
  it("only matches the dashboard on an exact /", () => {
    const dashboard = { to: "/", label: "Dashboard", icon: "🏠" };
    expect(matchesItem(dashboard, "/")).toBe(true);
    expect(matchesItem(dashboard, "/goals")).toBe(false);
  });

  it("matches sub-paths so detail pages keep their parent link active", () => {
    const goals = { to: "/goals", label: "Goals", icon: "🎯" };
    expect(matchesItem(goals, "/goals")).toBe(true);
    expect(matchesItem(goals, "/goals/42")).toBe(true);
    expect(matchesItem(goals, "/goals-archive")).toBe(false);
  });
});

describe("stageFor", () => {
  it("places pages in the stage that owns them", () => {
    expect(stageFor("/")?.label).toBe("See the truth");
    expect(stageFor("/accounts")?.label).toBe("Set up");
    expect(stageFor("/transactions")?.label).toBe("Get data in");
    expect(stageFor("/budgets")?.label).toBe("Fix leaks");
    expect(stageFor("/debt-optimization")?.label).toBe("Kill debt");
    expect(stageFor("/tfsa-tracker")?.label).toBe("Shelter");
    expect(stageFor("/insurance-planning")?.label).toBe("Protect");
    expect(stageFor("/retirement")?.label).toBe("Project");
    expect(stageFor("/bank-connections")?.label).toBe("Automate");
  });

  it("resolves a deep link to its parent's stage", () => {
    expect(stageFor("/goals/abc123")?.label).toBe("Build goals");
  });

  it("returns null for a route outside the sidebar", () => {
    expect(stageFor("/login")).toBeNull();
    expect(stageFor("/this-does-not-exist")).toBeNull();
  });
});

describe("nextStage", () => {
  it("points at the following stage", () => {
    expect(nextStage("/accounts")?.label).toBe("Get data in");
    expect(nextStage("/debts")?.label).toBe("Build goals");
  });

  it("has no next after the last stage", () => {
    expect(nextStage("/bank-connections")).toBeNull();
  });

  it("has no next from a route outside the sidebar", () => {
    expect(nextStage("/login")).toBeNull();
  });

  it("can always be linked to, because no stage is empty", () => {
    NAV_STAGES.forEach(stage => {
      const first = stage.items[0];
      expect(typeof first.to).toBe("string");
    });
  });
});

describe("buildCollapsed", () => {
  it("opens only the stage owning the current path", () => {
    const map = buildCollapsed("/budgets");
    expect(map["fix-leaks"]).toBe(false);
    const open = Object.entries(map).filter(([, collapsed]) => !collapsed);
    expect(open).toHaveLength(1);
  });

  it("collapses everything on a route outside the sidebar", () => {
    const map = buildCollapsed("/login");
    expect(Object.values(map).every(Boolean)).toBe(true);
  });

  it("includes every stage", () => {
    expect(Object.keys(buildCollapsed("/")).sort()).toEqual(
      NAV_STAGES.map(s => s.id).sort()
    );
  });
});

describe("searchNav", () => {
  it("returns the full index in stage order for an empty query", () => {
    expect(searchNav("")).toEqual(NAV_SEARCH_INDEX);
    expect(searchNav("   ")).toEqual(NAV_SEARCH_INDEX);
  });

  it("ranks a label prefix above a mere substring", () => {
    const hits = searchNav("bud");
    expect(hits[0].item.to).toBe("/budgets");
  });

  it("finds pages by keyword the title never mentions", () => {
    const paths = searchNav("subscription").map(h => h.item.to);
    expect(paths).toContain("/recurring");

    const cpp = searchNav("cpp").map(h => h.item.to);
    expect(cpp).toContain("/retirement");
  });

  it("finds a whole stage by its name", () => {
    const shelter = searchNav("shelter").map(h => h.item.to);
    expect(shelter).toContain("/tax-planning");
    expect(shelter).toContain("/resp-tracker");
  });

  it("matches by path for users who know the URL", () => {
    expect(searchNav("/ml-insights").map(h => h.item.to)).toContain("/ml-insights");
  });

  it("is case-insensitive", () => {
    expect(searchNav("DEBT").length).toBe(searchNav("debt").length);
  });

  it("returns nothing for a query that matches nothing", () => {
    expect(searchNav("zzzzqqqq")).toEqual([]);
  });

  it("reaches pages the old hardcoded search list had never been updated with", () => {
    ["/fhsa-tracker", "/resp-tracker", "/tfsa-tracker", "/rrsp-tracker",
     "/bank-connections", "/ml-insights", "/path-forward", "/demo-profiles"]
      .forEach(path => {
        expect(NAV_SEARCH_INDEX.map(h => h.item.to)).toContain(path);
      });
  });
});

// ── Sections ─────────────────────────────────────────────────────────────────
// The sidebar renders SIX sections rather than eleven stages. These tests exist
// because the merge is only safe if each section is a run of adjacent stages:
// that is what lets us collapse the headers without disturbing the sequence.

describe("section structure", () => {
  it("collapses the eleven stages into six ordered sections", () => {
    expect(NAV_SECTIONS.map(s => s.label)).toEqual([
      "Set up & get data in",
      "See the truth",
      "Fix leaks & kill debt",
      "Build & grow",
      "Shelter & protect",
      "Project & automate",
    ]);
    expect(NAV_SECTIONS.map(s => s.step)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("holds every stage exactly once, in stage order", () => {
    const grouped = NAV_SECTIONS.flatMap(sec => sec.stages.map(st => st.step));
    expect(grouped).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it("only ever groups ADJACENT stages, so the order survives collapsing", () => {
    NAV_SECTIONS.forEach(sec => {
      const steps = sec.stages.map(s => s.step);
      steps.forEach((step, i) => {
        if (i > 0) expect(step).toBe(steps[i - 1] + 1);
      });
    });
  });

  it("links every sidebar page, and no page twice", () => {
    const viaSections = NAV_SECTIONS.flatMap(sectionItems).map(i => i.to);
    expect(viaSections).toEqual(ALL_NAV_ITEMS.map(i => i.to));
    expect(new Set(viaSections).size).toBe(viaSections.length);
  });

  it("labels the step range, using a single number for a single stage", () => {
    const ranges = Object.fromEntries(NAV_SECTIONS.map(s => [s.id, stepRange(s)]));
    expect(ranges["start"]).toBe("1-2");
    expect(ranges["truth"]).toBe("3");
    expect(ranges["forward"]).toBe("10-11");
  });

  it("captions every section and keeps ids unique", () => {
    const ids = NAV_SECTIONS.map(s => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    NAV_SECTIONS.forEach(s => {
      expect(s.caption.length).toBeGreaterThan(0);
      expect(s.stages.length).toBeGreaterThan(0);
    });
  });

  it("keeps an open section inside a glance", () => {
    // The whole argument for six sections is that an open one still fits on
    // screen. The real worst case is measured, not assumed: "Shelter & protect"
    // is 9 links (8 tax/registered pages plus Insurance Planning), which with 6
    // headers and 2 dividers is 17 rows open. Splitting Insurance back out
    // would only restore the one-page orphan section the merge removed, so 9 is
    // the accepted ceiling — but a merge that pushes past it needs rethinking.
    const worst = Math.max(...NAV_SECTIONS.map(sec => sectionItems(sec).length));
    expect(worst).toBe(9);
    NAV_SECTIONS.forEach(sec => {
      expect(sectionItems(sec).length).toBeLessThanOrEqual(9);
    });
  });
});

describe("sectionFor", () => {
  it("maps a page to the section that contains its stage", () => {
    expect(sectionFor("/accounts")?.label).toBe("Set up & get data in");
    expect(sectionFor("/import")?.label).toBe("Set up & get data in");
    expect(sectionFor("/")?.label).toBe("See the truth");
    expect(sectionFor("/debt-optimization")?.label).toBe("Fix leaks & kill debt");
    expect(sectionFor("/etf-portfolios")?.label).toBe("Build & grow");
    expect(sectionFor("/insurance-planning")?.label).toBe("Shelter & protect");
    expect(sectionFor("/bank-connections")?.label).toBe("Project & automate");
  });

  it("resolves deep links, and nothing outside the sidebar", () => {
    expect(sectionFor("/goals/42")?.label).toBe("Build & grow");
    expect(sectionFor("/login")).toBeNull();
    // Moved to the header menu — deliberately not a sidebar section any more.
    expect(sectionFor("/settings")).toBeNull();
  });
});

describe("buildCollapsedSections", () => {
  it("opens only the section owning the current path", () => {
    const map = buildCollapsedSections("/debts");
    expect(map["stop-the-bleeding"]).toBe(false);
    expect(Object.values(map).filter(c => !c)).toHaveLength(1);
  });

  it("collapses everything outside the sidebar, and covers every section", () => {
    expect(Object.values(buildCollapsedSections("/login")).every(Boolean)).toBe(true);
    expect(Object.keys(buildCollapsedSections("/")).sort()).toEqual(
      NAV_SECTIONS.map(s => s.id).sort()
    );
  });
});

describe("account pages", () => {
  const accountPaths = ACCOUNT_MENU_ITEMS.map(i => i.to);

  it("moves settings, notifications and demo profiles out of the sidebar", () => {
    expect(accountPaths.sort()).toEqual(["/demo-profiles", "/notifications", "/settings"]);
    const sidebar = new Set(ALL_NAV_ITEMS.map(i => i.to));
    accountPaths.forEach(p => expect(sidebar.has(p)).toBe(false));
  });

  it("keeps them findable in search, so nothing became unreachable", () => {
    const indexed = NAV_SEARCH_INDEX.map(h => h.item.to);
    accountPaths.forEach(p => expect(indexed).toContain(p));
    expect(searchNav("settings").map(h => h.item.to)).toContain("/settings");
    expect(searchNav("alert").map(h => h.item.to)).toContain("/notifications");
  });

  it("carries step 0 so renderers know not to print a step number", () => {
    NAV_SEARCH_INDEX
      .filter(h => accountPaths.includes(h.item.to))
      .forEach(h => expect(h.stage.step).toBe(0));
  });

  it("puts them last in search, after everything in the sequence", () => {
    const all = NAV_SEARCH_INDEX.map(h => h.item.to);
    const firstAccount = Math.min(...accountPaths.map(p => all.indexOf(p)));
    expect(firstAccount).toBe(all.length - accountPaths.length);
  });
});
