import { describe, it, expect } from "vitest";
import appSource from "../App.tsx?raw";
import {
  NAV_SECTIONS,
  ALL_NAV_ITEMS,
  ACCOUNT_MENU_ITEMS,
  TOUR,
  guidePath,
  sectionFor,
  sectionItems,
  tourPosition,
  searchNav,
  NAV_SEARCH_INDEX,
} from "../nav/stages";
import { SECTION_GUIDES, guideFor } from "../nav/sectionGuides";
import { liveStats } from "../nav/guideSnapshot";

describe("tour order", () => {
  it("starts on the first section's overview and ends on the last page", () => {
    expect(TOUR[0].to).toBe(guidePath("start"));
    expect(TOUR[TOUR.length - 1].to).toBe("/bank-connections");
  });

  it("puts each section's overview directly before that section's pages, in sidebar order", () => {
    const expected = NAV_SECTIONS.flatMap(sec => [
      guidePath(sec.id),
      ...sectionItems(sec).map(i => i.to),
    ]);
    expect(TOUR.map(s => s.to)).toEqual(expected);
  });

  it("includes every sidebar page exactly once", () => {
    const pages = TOUR.filter(s => s.kind === "page").map(s => s.to);
    expect(pages).toEqual(ALL_NAV_ITEMS.map(i => i.to));
    expect(new Set(pages).size).toBe(pages.length);
  });

  it("leaves the account pages out of the tour", () => {
    ACCOUNT_MENU_ITEMS.forEach(item => {
      expect(tourPosition(item.to)).toBeNull();
    });
  });

  it("links the last page of a section to the next section's overview", () => {
    expect(tourPosition("/import")?.next?.to).toBe(guidePath("truth"));
    expect(tourPosition("/reports")?.next?.to).toBe(guidePath("stop-the-bleeding"));
    expect(tourPosition(guidePath("truth"))?.prev?.to).toBe("/import");
  });

  it("has no previous at the start and no next at the end", () => {
    expect(tourPosition(guidePath("start"))?.prev).toBeNull();
    expect(tourPosition("/bank-connections")?.next).toBeNull();
  });

  it("walks forward through every stop and back again without gaps", () => {
    let pos = tourPosition(TOUR[0].to);
    const seen: string[] = [];
    while (pos) {
      seen.push(pos.stop.to);
      pos = pos.next ? tourPosition(pos.next.to) : null;
    }
    expect(seen).toEqual(TOUR.map(s => s.to));
  });

  it("keeps a detail page inside its parent's stop", () => {
    expect(tourPosition("/transactions/42")?.stop.to).toBe("/transactions");
  });

  it("assigns a section overview to its own section", () => {
    NAV_SECTIONS.forEach(sec => {
      expect(sectionFor(guidePath(sec.id))?.id).toBe(sec.id);
    });
  });

  it("has a route for the section overview pages", () => {
    expect(appSource as string).toContain('path="/guide/:sectionId"');
  });
});

describe("section guides", () => {
  it("has exactly one guide per section", () => {
    expect(SECTION_GUIDES.map(g => g.sectionId)).toEqual(NAV_SECTIONS.map(s => s.id));
    NAV_SECTIONS.forEach(sec => expect(guideFor(sec.id)).toBeDefined());
  });

  it("describes every page in its section and nothing else", () => {
    NAV_SECTIONS.forEach(sec => {
      const described = guideFor(sec.id)!.pages.map(p => p.to);
      expect(described).toEqual(sectionItems(sec).map(i => i.to));
    });
  });

  it("gives each section one to three paragraphs", () => {
    SECTION_GUIDES.forEach(g => {
      expect(g.paragraphs.length).toBeGreaterThanOrEqual(1);
      expect(g.paragraphs.length).toBeLessThanOrEqual(3);
    });
  });

  it("keeps every paragraph to three to seven sentences", () => {
    SECTION_GUIDES.forEach(g =>
      g.paragraphs.forEach(p => {
        const sentences = p.text.split(/[.!?](?:\s|$)/).filter(s => s.trim().length > 0);
        expect({ section: g.sectionId, title: p.title, count: sentences.length >= 3 && sentences.length <= 7 })
          .toEqual({ section: g.sectionId, title: p.title, count: true });
      })
    );
  });

  it("contains no digits, so no figure or limit that goes out of date", () => {
    SECTION_GUIDES.forEach(g => {
      const all = [
        ...g.paragraphs.map(p => p.text),
        ...g.pages.flatMap(p => [p.blurb, ...p.features]),
      ];
      all.forEach(text => expect(text).not.toMatch(/\d/));
    });
  });

  it("gives each page a blurb and at least two snapshot features", () => {
    SECTION_GUIDES.forEach(g =>
      g.pages.forEach(p => {
        expect(p.blurb.length).toBeGreaterThan(0);
        expect(p.features.length).toBeGreaterThanOrEqual(2);
      })
    );
  });
});

describe("search includes the section overviews", () => {
  it("lists each overview immediately before its section's pages", () => {
    const paths = NAV_SEARCH_INDEX.map(h => h.item.to);
    NAV_SECTIONS.forEach(sec => {
      const first = sectionItems(sec)[0].to;
      expect(paths.indexOf(first)).toBe(paths.indexOf(guidePath(sec.id)) + 1);
    });
  });

  it("finds an overview by its name, by 'overview', and by a topic in the section", () => {
    expect(searchNav("see the truth").map(h => h.item.to)).toContain(guidePath("truth"));
    // The Dashboard also carries "overview" as a keyword, so filter to landing pages
    const guides = searchNav("overview").filter(h => h.guide);
    expect(guides).toHaveLength(NAV_SECTIONS.length);
    expect(searchNav("tfsa").map(h => h.item.to)).toContain(guidePath("keep"));
  });

  it("marks overview hits with their section for the 'Section N' badge", () => {
    const hit = NAV_SEARCH_INDEX.find(h => h.item.to === guidePath("build"))!;
    expect(hit.guide?.step).toBe(4);
  });
});

describe("liveStats", () => {
  const snapshot = {
    netWorth: -1200, totalAssets: 0, totalLiabilities: 0, totalDebt: 0,
    monthlyIncome: 5000, monthlyExpenses: 3000, monthlyCashFlow: 2000,
    savingsRate: 40, debtRatio: 0, emergencyFundMonths: 3.5,
    netWorthTrend: 0, activeGoals: 0, goalsProgress: 0,
  };
  const debts = [
    { _id: "1", name: "Card", currentBalance: 500, interestRate: 20 },
    { _id: "2", name: "Loan", currentBalance: 9000, interestRate: 5 },
  ] as any[];
  const inputs = { snapshot, netWorth: null, debts, goals: [] as any[] };

  it("returns nothing when the data has not loaded", () => {
    expect(liveStats("/", { snapshot: null, netWorth: null, debts: [], goals: [] })).toEqual([]);
    expect(liveStats("/debts", { snapshot: null, netWorth: null, debts: [], goals: [] })).toEqual([]);
  });

  it("returns nothing for a page with no live figures", () => {
    expect(liveStats("/tfsa-tracker", inputs)).toEqual([]);
  });

  it("flags a negative net worth", () => {
    const nw = liveStats("/", inputs).find(s => s.label === "Net worth");
    expect(nw?.tone).toBe("bad");
  });

  it("names the avalanche and snowball starting debts", () => {
    const stats = liveStats("/debt-optimization", inputs);
    expect(stats).toEqual([
      { label: "Avalanche starts with", value: "Card" },
      { label: "Snowball starts with", value: "Card" },
    ]);
  });

  it("summarises debts", () => {
    const stats = liveStats("/debts", inputs);
    expect(stats.find(s => s.label === "Debts tracked")?.value).toBe("2");
    expect(stats.find(s => s.label === "Highest rate")?.value).toContain("Card");
  });
});

describe("navigation icons", () => {
  it("resolves every nav and account icon name to a Lucide component", async () => {
    const { NAV_ICONS } = await import("../components/NavIcon");
    const names = [...ALL_NAV_ITEMS, ...ACCOUNT_MENU_ITEMS].map(i => i.icon);
    names.push(...NAV_SEARCH_INDEX.map(h => h.item.icon));
    const missing = [...new Set(names)].filter(n => !NAV_ICONS[n]);
    expect(missing).toEqual([]);
  });

  it("gives every sidebar page its own icon", () => {
    const icons = ALL_NAV_ITEMS.map(i => i.icon);
    expect(new Set(icons).size).toBe(icons.length);
  });
});

describe("icon usage across pages", () => {
  it("only names icons that exist in the shared registry", async () => {
    const { ICONS } = await import("../components/Icon");
    const sources = import.meta.glob("../**/*.tsx", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    const unknown: string[] = [];
    for (const [file, src] of Object.entries(sources)) {
      for (const m of src.matchAll(/<Icon name="([A-Za-z0-9]+)"/g)) {
        if (!ICONS[m[1]]) unknown.push(`${file}: ${m[1]}`);
      }
    }
    expect(unknown).toEqual([]);
  });

  it("registers every icon the category maps use", async () => {
    const { ICONS } = await import("../components/Icon");
    const sources = import.meta.glob("../pages/{Accounts,Bills,Debts,Goals,Notifications,Reports,DemoProfiles}.tsx", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    const missing: string[] = [];
    for (const [file, src] of Object.entries(sources)) {
      // icon: "Name" fields, plus the values of the icon lookup maps
      const names = [...src.matchAll(/icon:\s*['"]([A-Z][A-Za-z0-9]+)['"]/g)].map(m => m[1]);
      for (const block of src.matchAll(/(?:TYPE_ICON|categoryEmojis|categoryIcons|SEV_ICONS)[^{]*\{([^}]*)\}/g)) {
        names.push(...[...block[1].matchAll(/:\s*['"]([A-Za-z0-9]+)['"]/g)].map(m => m[1]));
      }
      expect(names.length).toBeGreaterThan(0);
      for (const n of names) if (!ICONS[n]) missing.push(`${file}: ${n}`);
    }
    expect(missing).toEqual([]);
  });
});
