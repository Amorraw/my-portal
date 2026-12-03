/**
 * Navigation, ordered by the financial order of operations.
 *
 * The old sidebar was grouped by SOFTWARE domain — "Cash Flow", "Investments",
 * "Tax & Registered", "Reports & Tools". That is how the codebase is organised,
 * not how anyone thinks about their money. It also left no answer to the only
 * question a new user actually has: what do I do first?
 *
 * So the groups are now the stages of getting your finances in order, in the
 * sequence where each stage depends on the one before it:
 *
 *   set up → get data in → see the truth → fix leaks → kill debt →
 *   build goals → grow → shelter → protect → project → automate
 *
 * The dependency is real, not decorative. You cannot see the truth before data
 * is in; budgeting before you can see where money goes is guesswork; investing
 * while carrying 22% credit card interest loses money; sheltering gains in a
 * TFSA only matters once there are gains to shelter. Ordering the sidebar this
 * way makes the next sensible action the next thing down the list.
 *
 * ── Two levels, one order ────────────────────────────────────────────────────
 *
 * Eleven top-level groups is more headers than anyone scans; the first version
 * of this file paid that cost to make the sequence visible. So the stages are
 * now wrapped in SIX sections, and every section is a run of ADJACENT stages —
 * which is why collapsing them cannot disturb the order:
 *
 *   1-2 set up & get data in | 3 see the truth | 4-5 fix leaks & kill debt |
 *   6-7 build & grow | 8-9 shelter & protect | 10-11 project & automate
 *
 * The stage still exists inside the section as a numbered divider, so the
 * teaching survives the collapse: opening "Fix leaks & kill debt" shows
 * "4 - FIX LEAKS" over five links and "5 - KILL DEBT" over two. Sections are
 * what you scan and click; stages are what tell you where you are. The page
 * footer and Cmd+K badges stay STAGE-level for that reason.
 *
 * Settings, Notifications and Demo Profiles are not stages of anything, so they
 * left the sidebar for the header's avatar menu (ACCOUNT_MENU_ITEMS). They are
 * still searchable and still routed — a test enforces both.
 *
 * Every page that existed before still exists and still lives at the same URL —
 * this is a re-ordering and re-labelling, not a removal. Each page has exactly
 * one home, so there is never a question of which copy is the real one.
 */

export interface NavItem {
  /** Route path. Must match a <Route> in App.tsx (a test enforces this). */
  to: string;
  label: string;
  /** Name of a Lucide icon; resolved to a component by components/NavIcon. */
  icon: string;
  /** Extra search terms — what a user might type looking for this page. */
  keywords?: string[];
}

export interface NavStage {
  /** Stable id, used for the collapse map and for tests. */
  id: string;
  /** 1-based position in the order of operations. */
  step: number;
  /** The imperative: what you are doing at this stage. */
  label: string;
  /** One line on why this stage comes here, shown under the heading. */
  caption: string;
  items: NavItem[];
}

export const NAV_STAGES: NavStage[] = [
  {
    id: "set-up",
    step: 1,
    label: "Set up",
    caption: "Tell it what you own and owe",
    items: [
      { to: "/accounts", label: "Accounts", icon: "Landmark", keywords: ["bank", "chequing", "savings", "credit card", "balance"] },
    ],
  },
  {
    id: "get-data-in",
    step: 2,
    label: "Get data in",
    caption: "Nothing below works without transactions",
    items: [
      { to: "/transactions", label: "Transactions", icon: "ArrowLeftRight", keywords: ["spending", "income", "history", "categorise"] },
      { to: "/import", label: "Import", icon: "Upload", keywords: ["csv", "pdf", "statement", "upload"] },
    ],
  },
  {
    id: "see-the-truth",
    step: 3,
    label: "See the truth",
    caption: "Where you actually stand today",
    items: [
      { to: "/", label: "Dashboard", icon: "LayoutDashboard", keywords: ["home", "overview", "summary", "health"] },
      { to: "/net-worth", label: "Net Worth", icon: "Scale", keywords: ["assets", "liabilities", "total", "worth"] },
      { to: "/money-flow", label: "Money Flow", icon: "Waves", keywords: ["sankey", "where does my money go", "cash flow", "income", "spending breakdown", "savings rate"] },
      { to: "/cash-flow-forecast", label: "Cash-Flow Forecast", icon: "CalendarClock", keywords: ["overdraft", "nsf", "balance forecast", "payday", "will i run out", "low balance"] },
      { to: "/spending-heatmap", label: "Spending Heatmap", icon: "CalendarDays", keywords: ["calendar", "pattern", "habits", "daily"] },
      { to: "/reports", label: "Reports & Export", icon: "FileDown", keywords: ["download", "pdf", "csv", "statement", "accountant"] },
    ],
  },
  {
    id: "fix-leaks",
    step: 4,
    label: "Fix leaks",
    caption: "Stop the outflow before optimising anything",
    items: [
      { to: "/budgets", label: "Budgets", icon: "ChartPie", keywords: ["limit", "category", "overspend", "plan"] },
      { to: "/bills", label: "Bills", icon: "Receipt", keywords: ["due", "payment", "utilities", "rent"] },
      { to: "/recurring", label: "Recurring", icon: "Repeat", keywords: ["subscription", "monthly", "netflix", "cancel"] },
      { to: "/paycheck-calculator", label: "Paycheck Calc", icon: "Banknote", keywords: ["salary", "take home", "net pay", "deductions"] },
      { to: "/ml-insights", label: "ML Insights", icon: "Sparkles", keywords: ["anomaly", "unusual", "forecast", "ai", "detect"] },
    ],
  },
  {
    id: "kill-debt",
    step: 5,
    label: "Kill debt",
    caption: "Guaranteed returns, before any investment",
    items: [
      { to: "/debts", label: "Debts", icon: "HandCoins", keywords: ["loan", "mortgage", "credit card", "owe", "balance"] },
      { to: "/debt-optimization", label: "Debt Payoff Plan", icon: "TrendingDown", keywords: ["avalanche", "snowball", "interest", "payoff", "optimization"] },
      { to: "/credit-score-optimizer", label: "Credit Score Optimizer", icon: "CreditCard", keywords: ["credit score", "utilization", "creditvision", "statement", "pay-by"] },
      { to: "/mortgage-renewal", label: "Mortgage Renewal", icon: "House", keywords: ["renewal shock", "mortgage rate", "payment increase", "stress test", "bank of canada", "term"] },
    ],
  },
  {
    id: "build-goals",
    step: 6,
    label: "Build goals",
    caption: "Emergency fund first, then everything else",
    items: [
      { to: "/goals", label: "Goals", icon: "Target", keywords: ["saving", "target", "emergency fund", "down payment"] },
      { to: "/emergency-runway", label: "Emergency Runway", icon: "Hourglass", keywords: ["job loss", "laid off", "ei", "employment insurance", "how long would savings last", "emergency fund"] },
      { to: "/annual-review", label: "Annual Review", icon: "ClipboardCheck", keywords: ["year", "progress", "checkup", "review"] },
    ],
  },
  {
    id: "grow",
    step: 7,
    label: "Grow",
    caption: "Put the surplus to work",
    items: [
      { to: "/investment-recommendations", label: "Recommendations", icon: "Lightbulb", keywords: ["invest", "advice", "allocation", "risk"] },
      { to: "/etf-portfolios", label: "ETF Portfolios", icon: "Layers", keywords: ["index", "couch potato", "vgro", "model portfolio"] },
      { to: "/portfolio-rebalancing", label: "Rebalancing", icon: "SlidersHorizontal", keywords: ["drift", "target", "allocation", "adjust"] },
      { to: "/investment-performance", label: "Performance", icon: "TrendingUp", keywords: ["return", "gain", "loss", "benchmark"] },
      { to: "/gic-tracker", label: "GIC Tracker", icon: "Lock", keywords: ["guaranteed", "term deposit", "maturity", "interest"] },
      { to: "/properties", label: "Properties", icon: "Building2", keywords: ["real estate", "house", "home value", "rental"] },
    ],
  },
  {
    id: "shelter",
    step: 8,
    label: "Shelter",
    caption: "Keep the gains out of reach of tax",
    items: [
      { to: "/tax-planning", label: "Tax Planning", icon: "Percent", keywords: ["cra", "return", "deduction", "bracket", "refund"] },
      { to: "/rrsp-vs-tfsa", label: "RRSP vs TFSA", icon: "GitCompareArrows", keywords: ["compare", "which", "contribution", "decision"] },
      { to: "/tfsa-room", label: "TFSA Room Calc", icon: "Calculator", keywords: ["contribution room", "limit", "over-contribution"] },
      { to: "/tfsa-tracker", label: "TFSA Tracker", icon: "PiggyBank", keywords: ["tax free", "contribution", "withdrawal"] },
      { to: "/rrsp-tracker", label: "RRSP Tracker", icon: "Sunset", keywords: ["retirement savings", "deduction", "contribution"] },
      { to: "/fhsa-tracker", label: "FHSA Tracker", icon: "KeyRound", keywords: ["first home", "down payment", "savings account"] },
      { to: "/resp-tracker", label: "RESP Tracker", icon: "GraduationCap", keywords: ["education", "child", "cesg", "grant", "school"] },
      { to: "/income-types", label: "Income Types", icon: "Tags", keywords: ["dividend", "capital gains", "interest", "taxed"] },
    ],
  },
  {
    id: "protect",
    step: 9,
    label: "Protect",
    caption: "One bad year should not undo all of it",
    items: [
      { to: "/insurance-planning", label: "Insurance Planning", icon: "ShieldCheck", keywords: ["life", "disability", "coverage", "critical illness"] },
    ],
  },
  {
    id: "project",
    step: 10,
    label: "Project",
    caption: "Check that today's plan reaches tomorrow",
    items: [
      { to: "/retirement", label: "Retirement Projector", icon: "Umbrella", keywords: ["retire", "cpp", "oas", "pension", "age"] },
      { to: "/path-forward", label: "Path Forward", icon: "Compass", keywords: ["next step", "what now", "priority", "plan"] },
      { to: "/financial-planning", label: "Financial Planning", icon: "Map", keywords: ["long term", "scenario", "roadmap"] },
      { to: "/what-if", label: "What-If Sandbox", icon: "Shuffle", keywords: ["scenario", "raise", "move province", "new baby", "ccb", "simulate", "compare"] },
      { to: "/inflation-tracker", label: "Inflation Tracker", icon: "Gauge", keywords: ["cpi", "cost of living", "purchasing power"] },
    ],
  },
  {
    id: "automate",
    step: 11,
    label: "Automate",
    caption: "Make it keep working without you",
    items: [
      { to: "/bank-connections", label: "Bank Connections", icon: "Link2", keywords: ["link", "sync", "plaid", "automatic", "feed"] },
    ],
  },
];

/**
 * Pages that belong to the user, not to the sequence.
 *
 * These lived in the sidebar as stage items, which put "Settings" on the same
 * numbered ladder as "Kill debt". They now hang off the header avatar menu,
 * where users already look for them, and the sidebar is purely the sequence.
 */
export const ACCOUNT_STAGE: NavStage = {
  id: "account",
  // Step 0 = outside the order of operations. Renderers treat 0 as "no number".
  step: 0,
  label: "Your account",
  caption: "In the menu under your email, top right",
  items: [
    { to: "/settings", label: "Settings", icon: "Settings", keywords: ["profile", "password", "currency", "theme"] },
    { to: "/notifications", label: "Notifications", icon: "Bell", keywords: ["alert", "remind", "email", "watch"] },
    { to: "/demo-profiles", label: "Demo Profiles", icon: "FlaskConical", keywords: ["sample", "example", "try", "test data"] },
  ],
};

export const ACCOUNT_MENU_ITEMS: NavItem[] = ACCOUNT_STAGE.items;

// ── Sections ────────────────────────────────────────────────────

export interface NavSection {
  id: string;
  /** 1-based position. Sections are in the same order as the stages they hold. */
  step: number;
  label: string;
  caption: string;
  /** Stage ids, in order. Must be ADJACENT stages — a test enforces it. */
  stageIds: string[];
  /** Resolved stages, filled in below. */
  stages: NavStage[];
}

const SECTION_SPEC: Omit<NavSection, "stages">[] = [
  {
    id: "start",
    step: 1,
    label: "Set up & get data in",
    caption: "Tell it what you own, then feed it transactions",
    stageIds: ["set-up", "get-data-in"],
  },
  {
    id: "truth",
    step: 2,
    label: "See the truth",
    caption: "Where you actually stand today",
    stageIds: ["see-the-truth"],
  },
  {
    id: "stop-the-bleeding",
    step: 3,
    label: "Fix leaks & kill debt",
    caption: "Stop the outflow, then clear the guaranteed interest",
    stageIds: ["fix-leaks", "kill-debt"],
  },
  {
    id: "build",
    step: 4,
    label: "Build & grow",
    caption: "Fund the goals, then put the surplus to work",
    stageIds: ["build-goals", "grow"],
  },
  {
    id: "keep",
    step: 5,
    label: "Shelter & protect",
    caption: "Keep the gains from tax, and from one bad year",
    stageIds: ["shelter", "protect"],
  },
  {
    id: "forward",
    step: 6,
    label: "Project & automate",
    caption: "Check the plan reaches, then let it run",
    stageIds: ["project", "automate"],
  },
];

/** The six sidebar sections, each holding its run of stages in order. */
export const NAV_SECTIONS: NavSection[] = SECTION_SPEC.map(spec => ({
  ...spec,
  stages: spec.stageIds.map(id => {
    const stage = NAV_STAGES.find(s => s.id === id);
    // A typo here would silently drop a whole stage from the sidebar, so it
    // fails at module load rather than rendering a short nav.
    if (!stage) throw new Error(`NAV_SECTIONS references unknown stage "${id}"`);
    return stage;
  }),
}));

/** Every item in a section, flattened in stage order. */
export function sectionItems(section: NavSection): NavItem[] {
  return section.stages.flatMap(s => s.items);
}

/** "1-2", or "3" for a single-stage section — shown in place of a step number. */
export function stepRange(section: NavSection): string {
  const steps = section.stages.map(s => s.step);
  const first = steps[0];
  const last = steps[steps.length - 1];
  return first === last ? `${first}` : `${first}-${last}`;
}

/** Route of a section's landing page (the education overview). */
export function guidePath(sectionId: string): string {
  return `/guide/${sectionId}`;
}

/** The section that owns `pathname`, or null for a route outside the sidebar. */
export function sectionFor(pathname: string): NavSection | null {
  // A section's own landing page belongs to that section
  const guide = NAV_SECTIONS.find(sec => pathname === guidePath(sec.id));
  if (guide) return guide;
  return NAV_SECTIONS.find(sec =>
    sec.stages.some(st => st.items.some(i => matchesItem(i, pathname)))
  ) ?? null;
}

/** Collapse map for the sidebar: everything shut except the current section. */
export function buildCollapsedSections(pathname: string): Record<string, boolean> {
  const active = sectionFor(pathname)?.id ?? null;
  const map: Record<string, boolean> = {};
  NAV_SECTIONS.forEach(sec => { map[sec.id] = sec.id !== active; });
  return map;
}

// ── Lookups ───────────────────────────────────────────────────────────────────

/** Every nav item, in sidebar order. */
export const ALL_NAV_ITEMS: NavItem[] = NAV_STAGES.flatMap(s => s.items);

/** Sidebar items plus the header's account items — everything linked anywhere. */
export const ALL_LINKED_ITEMS: NavItem[] = [...NAV_STAGES, ACCOUNT_STAGE].flatMap(s => s.items);

/**
 * Does `pathname` belong to this item?
 *
 * "/" has to match exactly or it would own every route in the app; everything
 * else also matches its sub-paths, so /goals/42 keeps the Goals link active.
 */
export function matchesItem(item: Pick<NavItem, "to">, pathname: string): boolean {
  if (item.to === "/") return pathname === "/";
  return pathname === item.to || pathname.startsWith(item.to + "/");
}

/** The stage that owns `pathname`, or null for a route outside the sidebar. */
export function stageFor(pathname: string): NavStage | null {
  return NAV_STAGES.find(s => s.items.some(i => matchesItem(i, pathname))) ?? null;
}

/**
 * The stage after this one, or null at the end.
 *
 * Powers the "next step" link under each page: the order of operations is only
 * useful if the app tells you where you are in it.
 */
export function nextStage(pathname: string): NavStage | null {
  const current = stageFor(pathname);
  if (!current) return null;
  return NAV_STAGES.find(s => s.step === current.step + 1) ?? null;
}

/** Collapse map: everything shut except the stage owning `pathname`. */
export function buildCollapsed(pathname: string): Record<string, boolean> {
  const active = stageFor(pathname)?.id ?? null;
  const map: Record<string, boolean> = {};
  NAV_STAGES.forEach(s => { map[s.id] = s.id !== active; });
  return map;
}

// ── Guided tour ───────────────────────────────────────────────────────────────

/**
 * One flat, ordered walk through the whole app for the Previous / Next buttons:
 * each section's landing page, then its pages in sidebar order, then the next
 * section's landing page, and so on to the last page. The account pages
 * (Settings etc.) are not part of the sequence, so they are not in the tour.
 */
export type TourStop =
  | { kind: "guide"; to: string; label: string; section: NavSection }
  | { kind: "page"; to: string; label: string; section: NavSection };

export const TOUR: TourStop[] = NAV_SECTIONS.flatMap((section): TourStop[] => [
  { kind: "guide", to: guidePath(section.id), label: `${section.label} Overview`, section },
  ...sectionItems(section).map((item): TourStop => ({
    kind: "page",
    to: item.to,
    label: item.label,
    section,
  })),
]);

export interface TourPosition {
  index: number;
  total: number;
  stop: TourStop;
  prev: TourStop | null;
  next: TourStop | null;
}

/** Where `pathname` sits in the tour, or null for a route outside it. */
export function tourPosition(pathname: string): TourPosition | null {
  const index = TOUR.findIndex(stop =>
    stop.kind === "guide" ? pathname === stop.to : matchesItem(stop, pathname)
  );
  if (index === -1) return null;
  return {
    index,
    total: TOUR.length,
    stop: TOUR[index],
    prev: TOUR[index - 1] ?? null,
    next: TOUR[index + 1] ?? null,
  };
}

// ── Search ────────────────────────────────────────────────────────────────────

export interface NavSearchHit {
  item: NavItem;
  stage: NavStage;
  /** Set on a section's landing page, so renderers can label it "Section N". */
  guide?: NavSection;
}

/** A section's landing page as a search result. */
function guideHit(section: NavSection): NavSearchHit {
  return {
    item: {
      to: guidePath(section.id),
      label: `${section.label} Overview`,
      icon: "LayoutList",
      // Searching for a topic ("tfsa", "snowball") should also surface the
      // overview that explains it, so the section's own page labels count.
      keywords: [
        "overview", "guide", "learn", "education", "why", "how to",
        ...section.stages.map(s => s.label),
        ...sectionItems(section).map(i => i.label),
      ],
    },
    stage: section.stages[0],
    guide: section,
  };
}

/**
 * Flat list of every page with its stage, in tour order — the empty-query
 * result. Each section's overview comes right before its pages.
 */
export const NAV_SEARCH_INDEX: NavSearchHit[] = [
  ...NAV_SECTIONS.flatMap((section): NavSearchHit[] => [
    guideHit(section),
    ...section.stages.flatMap(stage => stage.items.map(item => ({ item, stage }))),
  ]),
  // The account pages come last: they are reachable from the header, so search
  // must still find them, but they are not part of the sequence.
  ...ACCOUNT_STAGE.items.map(item => ({ item, stage: ACCOUNT_STAGE })),
];

/**
 * Search pages by label, keywords, stage name, or path.
 *
 * Matching the STAGE name is the point of doing this against the shared
 * structure: typing "debt" should surface the payoff planner, and typing "tax"
 * should surface everything in Shelter, even pages whose titles never say it.
 *
 * Ranking is deliberate — a label that starts with the query beats one that
 * merely contains it, which beats a keyword or stage match. Within a tier,
 * order of operations wins, so earlier stages come first.
 */
export function searchNav(query: string): NavSearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return NAV_SEARCH_INDEX;

  const scored: { hit: NavSearchHit; rank: number }[] = [];

  NAV_SEARCH_INDEX.forEach(hit => {
    const label = hit.item.label.toLowerCase();
    let rank: number | null = null;

    if (label.startsWith(q)) rank = 0;
    else if (label.includes(q)) rank = 1;
    else if (hit.item.keywords?.some(k => k.toLowerCase().includes(q))) rank = 2;
    else if (hit.stage.label.toLowerCase().includes(q)) rank = 3;
    else if (hit.item.to.toLowerCase().includes(q)) rank = 4;

    if (rank !== null) scored.push({ hit, rank });
  });

  // Stable within a rank because NAV_SEARCH_INDEX is already in stage order.
  return scored.sort((a, b) => a.rank - b.rank).map(s => s.hit);
}
