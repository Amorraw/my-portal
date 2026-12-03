import { describe, it, expect } from "vitest";
import { resolveRedirectTarget, isAuthOnlyPath, fullPath } from "../utils/authRedirect";
import { deriveCashFlowFigures } from "../utils/cashFlow";
import { resolveGaugeValues } from "../components/charts/ProgressGauge";
import { fmtPct } from "../components/charts/ChartTheme";
import { formatSignedBalance } from "../utils/formatters";
import { computeBankTotals } from "../utils/bankTotals";
import { debtNameSet, matchesTrackedDebt } from "../utils/debtMatching";
import { buildAccountsSummaryCards } from "../utils/accountsSummary";
import { nextPopoverState, isDismissKey, popoverIds, panelPlacement } from "../utils/popoverState";
import { isSnapshotStale, shouldRefreshOnFocus, SNAPSHOT_MAX_AGE_MS, FOCUS_MAX_AGE_MS } from "../utils/staleness";

// Regression tests for three defects:
//   1. deep links (e.g. /goals) silently resolved to the Dashboard
//   2. a negative savings rate displayed as "0.0%" in the gauge
//   3. a negative cash flow reported as a "$0.00 surplus" on Goals

describe("deep-link redirect preservation", () => {
  it("returns the requested deep link so the user lands where they asked", () => {
    expect(resolveRedirectTarget("/goals")).toBe("/goals");
    expect(resolveRedirectTarget("/ml-insights")).toBe("/ml-insights");
  });

  it("preserves query strings and hashes", () => {
    expect(resolveRedirectTarget("/transactions?month=2026-09")).toBe("/transactions?month=2026-09");
    expect(resolveRedirectTarget("/settings#demo-profiles")).toBe("/settings#demo-profiles");
  });

  it("falls back to the dashboard when there is no requested path", () => {
    expect(resolveRedirectTarget(undefined)).toBe("/");
    expect(resolveRedirectTarget(null)).toBe("/");
    expect(resolveRedirectTarget("")).toBe("/");
  });

  it("falls back to a caller-supplied default instead of the dashboard, e.g. an admin's inbox", () => {
    expect(resolveRedirectTarget(undefined, "/admin")).toBe("/admin");
    expect(resolveRedirectTarget(null, "/admin")).toBe("/admin");
    expect(resolveRedirectTarget("/login", "/admin")).toBe("/admin");
  });

  it("still prefers an actual requested deep link over the default", () => {
    expect(resolveRedirectTarget("/goals", "/admin")).toBe("/goals");
  });

  it("never redirects back to an auth-only page, which would loop", () => {
    expect(resolveRedirectTarget("/login")).toBe("/");
    expect(resolveRedirectTarget("/forgot-password")).toBe("/");
    expect(resolveRedirectTarget("/reset-password?token=abc")).toBe("/");
  });

  it("ignores non-relative targets (no off-site redirects)", () => {
    expect(resolveRedirectTarget("https://evil.example.com")).toBe("/");
    expect(resolveRedirectTarget("goals")).toBe("/");
  });

  it("identifies auth-only paths without matching lookalike routes", () => {
    expect(isAuthOnlyPath("/login")).toBe(true);
    expect(isAuthOnlyPath("/login?next=/goals")).toBe(true);
    expect(isAuthOnlyPath("/goals")).toBe(false);
    // A future route that merely starts with the same characters must not match.
    expect(isAuthOnlyPath("/login-history")).toBe(false);
  });

  it("round-trips a location into a full path", () => {
    expect(fullPath({ pathname: "/goals", search: "", hash: "" })).toBe("/goals");
    expect(fullPath({ pathname: "/budgets", search: "?view=list", hash: "#top" })).toBe("/budgets?view=list#top");
    expect(fullPath({ pathname: "/debts" })).toBe("/debts");
  });
});

describe("gauge display vs arc value", () => {
  it("prints the true negative value while drawing a zero-length arc", () => {
    const { arcValue, displayed } = resolveGaugeValues(-87);
    expect(arcValue).toBe(0);      // the arc cannot render a negative
    expect(displayed).toBe(-87);   // but the label must tell the truth
    expect(fmtPct(displayed)).toBe("-87.0%");
  });

  it("prints the true value above 100 while capping the arc", () => {
    const { arcValue, displayed } = resolveGaugeValues(143.5);
    expect(arcValue).toBe(100);
    expect(displayed).toBe(143.5);
    expect(fmtPct(displayed)).toBe("143.5%");
  });

  it("leaves in-range values untouched", () => {
    const { arcValue, displayed } = resolveGaugeValues(38);
    expect(arcValue).toBe(38);
    expect(displayed).toBe(38);
  });

  it("treats non-finite values as zero rather than rendering NaN%", () => {
    expect(resolveGaugeValues(NaN).displayed).toBe(0);
    expect(resolveGaugeValues(Infinity).displayed).toBe(0);
  });

  it("can still report the clamped value when explicitly asked", () => {
    expect(resolveGaugeValues(-87, false).displayed).toBe(0);
  });
});

describe("cash flow vs allocatable surplus", () => {
  it("keeps a deficit visible for display but zero for allocation", () => {
    const f = deriveCashFlowFigures(-2394);
    expect(f.monthlyCashFlow).toBe(-2394);
    expect(f.allocatableSurplus).toBe(0);
    expect(f.isNegative).toBe(true);
    expect(f.deficit).toBe(2394);
  });

  it("reports a real surplus identically in both figures", () => {
    const f = deriveCashFlowFigures(850.25);
    expect(f.monthlyCashFlow).toBe(850.25);
    expect(f.allocatableSurplus).toBe(850.25);
    expect(f.isNegative).toBe(false);
    expect(f.deficit).toBe(0);
  });

  it("treats exactly break-even as not negative", () => {
    const f = deriveCashFlowFigures(0);
    expect(f.isNegative).toBe(false);
    expect(f.deficit).toBe(0);
  });

  it("defaults missing or non-finite input to zero", () => {
    expect(deriveCashFlowFigures(undefined).monthlyCashFlow).toBe(0);
    expect(deriveCashFlowFigures(null).monthlyCashFlow).toBe(0);
    expect(deriveCashFlowFigures(NaN).monthlyCashFlow).toBe(0);
  });
});

// ── Account balance sign formatting ──────────────────────────────────────────
// Bug: renderBalance chose the sign from the account TYPE, then delegated to a
// currency formatter that emits its own "-". An overdrawn chequing account
// rendered as "+-$2,700".
describe("formatSignedBalance", () => {
  it("shows an overdrawn asset account as negative, with no doubled sign", () => {
    const { display, isNegative } = formatSignedBalance(-2700, false);
    expect(display).toBe("−$2,700");
    expect(display).not.toContain("+");
    expect(isNegative).toBe(true);
  });

  it("shows a positive asset account with a plus sign", () => {
    const { display, isNegative } = formatSignedBalance(21279, false);
    expect(display).toBe("+$21,279");
    expect(isNegative).toBe(false);
  });

  it("shows a liability as owed when stored positive", () => {
    expect(formatSignedBalance(14597, true).display).toBe("−$14,597");
  });

  it("shows a liability as owed when stored negative (no double negation)", () => {
    expect(formatSignedBalance(-14597, true).display).toBe("−$14,597");
  });

  it("drops the sign entirely at zero, removing the '−$0' artifact", () => {
    const liability = formatSignedBalance(0, true);
    expect(liability.display).toBe("$0");
    expect(liability.isZero).toBe(true);
    expect(formatSignedBalance(0, false).display).toBe("$0");
  });

  it("treats a non-finite balance as zero rather than rendering NaN", () => {
    expect(formatSignedBalance(NaN, false).display).toBe("$0");
    expect(formatSignedBalance(Infinity, true).display).toBe("$0");
  });
});

// ── Accounts page liability totals ───────────────────────────────────────────
// Bug: bankTotals summed liability Account.balance AND the full Debt total,
// while the server's calcNetWorth() excludes liability accounts already tracked
// as Debt entries. On demo data (a Debt per liability account) the Accounts page
// reported $635,009.38 of liabilities against the server's $317,504.69.
//
// Fixtures below are the real payloads read from the deployed API.
const DEMO_ACCOUNTS = [
  { name: "Scotiabank Momentum Chequing",  type: "chequing",    balance: 19214.63 },
  { name: "Scotiabank Savings Accelerator", type: "savings",    balance: 9800 },
  { name: "Scotiabank iTrade TFSA",         type: "tfsa",       balance: 32100 },
  { name: "Scotiabank RRSP",                type: "rrsp",       balance: 65600 },
  { name: "RBC Cashback Visa",              type: "credit-card", balance: 14504.69 },
  { name: "ATB Auto Loan",                  type: "auto-loan",  balance: 7800 },
  { name: "First Calgary Mortgage",         type: "mortgage",   balance: 295200 },
];
const DEMO_DEBTS = [
  { name: "RBC Cashback Visa",      currentBalance: 14504.69 },
  { name: "ATB Auto Loan",          currentBalance: 7800 },
  { name: "First Calgary Mortgage", currentBalance: 295200 },
];

describe("computeBankTotals", () => {
  it("counts a debt once when the liability account is also a Debt entry", () => {
    const { liabilities } = computeBankTotals(DEMO_ACCOUNTS, DEMO_DEBTS);
    // Matches the server's calcNetWorth(), not the old doubled 635,009.38.
    expect(liabilities).toBeCloseTo(317504.69, 2);
  });

  it("still counts a liability account that has no matching Debt entry", () => {
    const { liabilities } = computeBankTotals(
      [{ name: "Tangerine Line of Credit", type: "line-of-credit", balance: 5000 }],
      [],
    );
    expect(liabilities).toBe(5000);
  });

  it("sums assets without touching liability accounts", () => {
    const { assets } = computeBankTotals(DEMO_ACCOUNTS, DEMO_DEBTS);
    expect(assets).toBeCloseTo(126714.63, 2);
  });

  it("reports a negative net position when liabilities exceed assets", () => {
    const { net } = computeBankTotals(DEMO_ACCOUNTS, DEMO_DEBTS);
    expect(net).toBeCloseTo(126714.63 - 317504.69, 2);
    expect(net).toBeLessThan(0);
  });

  it("normalises a liability stored with a negative sign", () => {
    const { liabilities } = computeBankTotals(
      [{ name: "Visa", type: "credit-card", balance: -2000 }],
      [],
    );
    expect(liabilities).toBe(2000);
  });

  it("treats non-finite balances as zero", () => {
    const { assets, liabilities } = computeBankTotals(
      [{ name: "Broken", type: "chequing", balance: NaN }],
      [{ name: "Loan", currentBalance: Infinity }],
    );
    expect(assets).toBe(0);
    expect(liabilities).toBe(0);
  });
});

describe("debtMatching mirrors the server", () => {
  it("matches on exact, contained and containing names", () => {
    const names = debtNameSet([{ name: "RBC Cashback Visa" }]);
    expect(matchesTrackedDebt("RBC Cashback Visa", names)).toBe(true);
    expect(matchesTrackedDebt("rbc cashback visa", names)).toBe(true);
    expect(matchesTrackedDebt("Visa", names)).toBe(true);
    expect(matchesTrackedDebt("Scotiabank RRSP", names)).toBe(false);
  });
});

describe("formatSignedBalance precision", () => {
  it("renders cents when the surrounding view shows them", () => {
    expect(formatSignedBalance(7800, true, "cents").display).toBe("−$7,800.00");
    expect(formatSignedBalance(19214.63, false, "cents").display).toBe("+$19,214.63");
  });

  it("defaults to whole dollars", () => {
    expect(formatSignedBalance(7800, true).display).toBe("−$7,800");
  });
});

// ── Accounts page summary-card scope ────────────────────────────────────────
//
// The bar used to label an account-scoped figure "Net Position", which read as
// overall net worth: it showed −$203,200.71 for a user whose real net worth was
// +$217,330.29, because mortgage debt was counted but the house was not.

describe('buildAccountsSummaryCards', () => {
  const totals = computeBankTotals(DEMO_ACCOUNTS, DEMO_DEBTS);

  const NET_WORTH = {
    totalAssets: 534245.63,
    totalLiabilities: 317504.69,
    netWorth: 216740.94,
    breakdown: { assets: { realEstate: 407531 } },
  };

  it('labels the account-scoped figure "Accounts Balance", not "Net Position"', () => {
    const labels = buildAccountsSummaryCards(totals, 7, NET_WORTH).map(c => c.label);
    expect(labels).toContain('Accounts Balance');
    expect(labels).not.toContain('Net Position');
  });

  it('renames Total Assets to Account Assets, since property is excluded', () => {
    const labels = buildAccountsSummaryCards(totals, 7, NET_WORTH).map(c => c.label);
    expect(labels).toContain('Account Assets');
    expect(labels).not.toContain('Total Assets');
  });

  it('surfaces the server net worth verbatim so the two pages agree', () => {
    const card = buildAccountsSummaryCards(totals, 7, NET_WORTH)
      .find(c => c.label === 'Total Net Worth');
    expect(card).toBeDefined();
    // +$216,740.94 — identical to what the Net Worth page renders.
    expect(card!.value).toBe('+$216,740.94');
    expect(card!.tone).toBe('positive');
  });

  it('keeps the account-scoped balance separate from net worth', () => {
    const cards = buildAccountsSummaryCards(totals, 7, NET_WORTH);
    const balance = cards.find(c => c.label === 'Accounts Balance')!;
    const nw = cards.find(c => c.label === 'Total Net Worth')!;
    expect(balance.value).not.toBe(nw.value);
    // Accounts balance is negative here: the mortgage is counted, the house isn't.
    expect(balance.value.startsWith('−')).toBe(true);
    expect(balance.tone).toBe('negative');
  });

  it('omits the net-worth card until the server figure loads', () => {
    const labels = buildAccountsSummaryCards(totals, 7, null).map(c => c.label);
    expect(labels).not.toContain('Total Net Worth');
    // The account-scoped cards still render.
    expect(labels).toContain('Accounts Balance');
  });

  it('names the property amount that the accounts view cannot see', () => {
    const card = buildAccountsSummaryCards(totals, 7, NET_WORTH)
      .find(c => c.label === 'Total Net Worth')!;
    expect(card.hint).toContain('$407,531');
  });

  it('every account-scoped card explains its scope', () => {
    for (const label of ['Account Assets', 'Total Liabilities', 'Accounts Balance']) {
      const card = buildAccountsSummaryCards(totals, 7, NET_WORTH).find(c => c.label === label)!;
      expect(card.hint && card.hint.length).toBeGreaterThan(0);
    }
  });

  it('handles a missing breakdown without throwing', () => {
    const card = buildAccountsSummaryCards(totals, 7, { ...NET_WORTH, breakdown: undefined })
      .find(c => c.label === 'Total Net Worth')!;
    expect(card.value).toBe('+$216,740.94');
    expect(card.hint).toContain('Net Worth page');
  });
});

// ── Accessible popover replacing title tooltips ─────────────────────────────
//
// `title` is keyboard-unreachable and absent on touch, so the scope hints were
// mouse-only. These cover the interaction rules; the rendering is exercised
// live in the browser (no React testing library in this project).

describe('popover interaction', () => {
  const S = (open: boolean, pinned: boolean) => ({ open, pinned });

  it('opens on hover and closes when the pointer leaves', () => {
    const opened = nextPopoverState(false, false, 'pointer-enter');
    expect(opened).toEqual(S(true, false));
    expect(nextPopoverState(opened.open, opened.pinned, 'pointer-leave')).toEqual(S(false, false));
  });

  it('opens on keyboard focus, so tabbing reveals the hint', () => {
    expect(nextPopoverState(false, false, 'focus')).toEqual(S(true, false));
  });

  it('a click pins the panel open so moving the mouse does not dismiss it', () => {
    const pinned = nextPopoverState(false, false, 'toggle');
    expect(pinned).toEqual(S(true, true));
    expect(nextPopoverState(true, true, 'pointer-leave')).toEqual(S(true, true));
    expect(nextPopoverState(true, true, 'blur')).toEqual(S(true, true));
  });

  it('clicking a pinned panel closes it', () => {
    expect(nextPopoverState(true, true, 'toggle')).toEqual(S(false, false));
  });

  it('hovering an unpinned panel then clicking pins rather than closes', () => {
    const hovered = nextPopoverState(false, false, 'pointer-enter');
    expect(nextPopoverState(hovered.open, hovered.pinned, 'toggle')).toEqual(S(true, true));
  });

  it('Escape always dismisses, pinned or not', () => {
    expect(nextPopoverState(true, true, 'dismiss')).toEqual(S(false, false));
    expect(nextPopoverState(true, false, 'dismiss')).toEqual(S(false, false));
  });

  it('recognises both Escape spellings and nothing else', () => {
    expect(isDismissKey('Escape')).toBe(true);
    expect(isDismissKey('Esc')).toBe(true);
    expect(isDismissKey('Enter')).toBe(false);
    expect(isDismissKey('e')).toBe(false);
  });

  it('builds distinct, valid ids from card labels', () => {
    expect(popoverIds('Account Assets')).toEqual({
      triggerId: 'info-trigger-account-assets',
      panelId: 'info-panel-account-assets',
    });
    expect(popoverIds('Total Net Worth').panelId).toBe('info-panel-total-net-worth');
    expect(popoverIds('Accounts Balance').panelId).not.toBe(popoverIds('Account Assets').panelId);
  });

  it('ids stay usable when a label has punctuation', () => {
    const { triggerId } = popoverIds('Registered (RRSP / TFSA…)');
    expect(triggerId).toBe('info-trigger-registered-rrsp-tfsa');
    expect(triggerId).toMatch(/^[a-z0-9-]+$/);
  });
});

// ── Shared snapshot freshness ───────────────────────────────────────────────
//
// FinancialDataContext fetched once per app load. After a demo seed, the Accounts
// page rendered Total Net Worth +$89,949.82 next to its own fresh account data,
// when the server said +$219,149.87 — short by exactly the account assets, because
// the snapshot was captured before balances were recalculated.

describe('snapshot staleness', () => {
  const T = 1_000_000;

  it('treats a never-loaded snapshot as stale, so ensureFresh triggers the first load', () => {
    expect(isSnapshotStale(null, T)).toBe(true);
  });

  it('keeps a snapshot fetched moments ago', () => {
    expect(isSnapshotStale(T - 1_000, T)).toBe(false);
    expect(isSnapshotStale(T, T)).toBe(false);
  });

  it('expires a snapshot at the max age, not after it', () => {
    expect(isSnapshotStale(T - SNAPSHOT_MAX_AGE_MS + 1, T)).toBe(false);
    expect(isSnapshotStale(T - SNAPSHOT_MAX_AGE_MS, T)).toBe(true);
    expect(isSnapshotStale(T - 120_000, T)).toBe(true);
  });

  it('treats a backwards clock jump as stale rather than as infinitely fresh', () => {
    // Laptop sleep or an NTP correction can put lastUpdatedAt in the future; a
    // negative age would otherwise read as "just fetched" forever.
    expect(isSnapshotStale(T + 60_000, T)).toBe(true);
  });

  it('honours a caller-supplied window', () => {
    expect(isSnapshotStale(T - 5_000, T, 1_000)).toBe(true);
    expect(isSnapshotStale(T - 5_000, T, 60_000)).toBe(false);
  });

  it('re-checks on focus with a shorter fuse than a route change', () => {
    expect(FOCUS_MAX_AGE_MS).toBeLessThan(SNAPSHOT_MAX_AGE_MS);
    const age = T - 15_000;
    // Stale enough to re-fetch when returning to the tab...
    expect(shouldRefreshOnFocus(age, T)).toBe(true);
    // ...but not stale enough to re-fetch on an ordinary mount.
    expect(isSnapshotStale(age, T)).toBe(false);
  });

  it('does not re-fetch on rapid alt-tabbing', () => {
    expect(shouldRefreshOnFocus(T - 500, T)).toBe(false);
  });

  it('re-fetches on focus when nothing has loaded yet', () => {
    expect(shouldRefreshOnFocus(null, T)).toBe(true);
  });

  it('the seeding case: a 2-minute-old snapshot is refused on mount', () => {
    // What the Accounts page had when it showed the $129,200.05 shortfall.
    expect(isSnapshotStale(T - 120_000, T)).toBe(true);
  });
});

// ── Popover placement ───────────────────────────────────────────────────────
//
// Live on the Accounts page, the hint panel dropped from the trigger — which
// sits on a card's label line — and covered the ACCOUNTS count in the next card
// along, and `left: 0` would have run it off-screen on the rightmost card.

describe('panelPlacement', () => {
  const trigger = { left: 300, right: 316, bottom: 160 };
  const row = { bottom: 190 };

  it('clears the whole row so the panel never covers a neighbouring metric', () => {
    const p = panelPlacement({ trigger, boundary: row, viewportWidth: 1400, panelWidth: 230 });
    expect(p.offsetY).toBe(36); // 30px of row below the trigger, plus the 6px gap
  });

  it('anchors to the trigger when there is no row to clear', () => {
    const p = panelPlacement({ trigger, boundary: null, viewportWidth: 1400, panelWidth: 230 });
    expect(p.offsetY).toBe(6);
  });

  it('never pulls the panel up over the trigger on a bad measurement', () => {
    // A stale rect can report the row ending above the trigger.
    const p = panelPlacement({
      trigger, boundary: { bottom: 100 }, viewportWidth: 1400, panelWidth: 230,
    });
    expect(p.offsetY).toBe(6);
  });

  it('opens to the right when there is room', () => {
    expect(
      panelPlacement({ trigger, boundary: row, viewportWidth: 1400, panelWidth: 230 }).align
    ).toBe('start');
  });

  it('flips to the left edge near the right of the viewport', () => {
    const rightmost = { left: 1250, right: 1266, bottom: 160 };
    expect(
      panelPlacement({ trigger: rightmost, boundary: row, viewportWidth: 1400, panelWidth: 230 }).align
    ).toBe('end');
  });

  it('respects the viewport margin when deciding to flip', () => {
    // Fits with 8px to spare → no flip; one pixel further right → flip.
    const fits = { left: 1162, right: 1178, bottom: 160 };
    expect(panelPlacement({ trigger: fits, boundary: row, viewportWidth: 1400, panelWidth: 230 }).align).toBe('start');
    const doesNot = { left: 1163, right: 1179, bottom: 160 };
    expect(panelPlacement({ trigger: doesNot, boundary: row, viewportWidth: 1400, panelWidth: 230 }).align).toBe('end');
  });

  it('does not flip when flipping would overflow the left edge instead', () => {
    // Narrow phone viewport: the panel is wider than the space either side, so
    // keep the start of the sentence readable rather than clipping it.
    const narrow = { left: 200, right: 216, bottom: 160 };
    const p = panelPlacement({ trigger: narrow, boundary: row, viewportWidth: 390, panelWidth: 230 });
    expect(p.align).toBe('start');
  });

  it('honours a custom gap and margin', () => {
    const p = panelPlacement({
      trigger, boundary: row, viewportWidth: 1400, panelWidth: 230, gap: 12, margin: 40,
    });
    expect(p.offsetY).toBe(42);
  });
});
