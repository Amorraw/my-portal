// The demo generator should produce money that behaves like each persona says:
// cash that doesn't run away, cards under their limits, savers who save and
// strugglers who struggle — over every history length the app offers.
import { PROFILES, generateDemoTransactions, mulberry32, netPayBiweekly } from "../scripts/seedDemoUsers";
import { computePaycheck } from "../utils/payroll";

const BASE = new Date(2026, 9, 20);
const LIABILITY = new Set(["credit-card", "line-of-credit", "student-loan", "mortgage", "auto-loan", "personal-loan"]);
const REVOLVING = new Set(["credit-card", "line-of-credit"]);
const NOT_REAL_FLOW = /Opening|Debt Payment|Contribution|Transfer|Investment|RESP Grant|Savings/i;

const run = (i: number, years: 1 | 3 | 7, seed = 1000) =>
  generateDemoTransactions(PROFILES[i], { rng: mulberry32(seed + i), baseDate: BASE, years });

/** Money in less money out over the last 12 months (moves between own accounts excluded). */
function lastYearSurplus(i: number, years: 1 | 3 | 7) {
  const p = PROFILES[i];
  const { txns } = run(i, years);
  const typeOf = new Map(p.accounts.map(a => [a.key, a.type]));
  const loanKeyByDesc = new Map(p.liabilityPayments.map(l => [l.desc, l.accountKey]));
  const from = new Date(BASE.getFullYear() - 1, BASE.getMonth(), BASE.getDate());
  let income = 0, out = 0;
  for (const t of txns) {
    if (new Date(t.date) <= from) continue;
    // A loan payment leaving chequing is a real outflow; a card payment isn't (its purchases are).
    const isLoanPayment = t.category === "Debt Payment" && t.type === "expense"
      && !REVOLVING.has(typeOf.get(loanKeyByDesc.get(t.description) ?? "") ?? "");
    if (NOT_REAL_FLOW.test(t.category) && !isLoanPayment) continue;
    if (t.type === "income") income += t.amount; else out += t.amount;
  }
  return { income, rate: (income - out) / income };
}

describe.each([1, 3, 7] as const)("demo profiles over %i year(s)", (years) => {
  it.each(PROFILES.map((p, i) => [p.firstName, i] as const))("%s: cash stays sensible and debts stay in bounds", (_name, i) => {
    const p = PROFILES[i];
    const { history } = run(i, years);
    for (const [m, b] of history.entries()) {
      // Savers never go meaningfully overdrawn; strugglers stay within an overdraft line.
      expect(b[p.payAccountKey]).toBeGreaterThan(p.sweep ? -1000 : -5000);
      for (const a of p.accounts) {
        if (a.type === "credit-card") expect(b[a.key]).toBeLessThanOrEqual(15000.01);
        if (a.type === "line-of-credit") expect(b[a.key]).toBeLessThanOrEqual(20000.01);
        if (LIABILITY.has(a.type)) expect(b[a.key]).toBeGreaterThan(-0.01);
        if (!LIABILITY.has(a.type) && a.type !== "chequing") expect(b[a.key]).toBeGreaterThanOrEqual(0);
      }
      expect(m).toBeLessThanOrEqual(years * 12);
    }
  });
});

describe("demo profile money flows", () => {
  it("pays the take-home of each persona's stated salary", () => {
    for (const p of PROFILES) {
      const net = computePaycheck({ grossAnnual: p.grossAnnual, province: p.province, payFrequency: 26 }).netPeriod;
      expect(netPayBiweekly(p)).toBeCloseTo(net, 1);
    }
  });

  it("dates nothing after today", () => {
    for (let i = 0; i < PROFILES.length; i++) {
      expect(run(i, 3).txns.every(t => t.date <= BASE)).toBe(true);
    }
  });

  it("tracks the same balances the transactions add up to", () => {
    for (let i = 0; i < PROFILES.length; i++) {
      const p = PROFILES[i];
      const { txns, history } = run(i, 3);
      for (const a of p.accounts) {
        const sum = txns.filter(t => t.accountId === a.key)
          .reduce((s, t) => s + (t.type === "income" ? 1 : -1) * (LIABILITY.has(a.type) ? -1 : 1) * t.amount, 0);
        expect(history[0][a.key]).toBeCloseTo(sum, 2);
      }
    }
  });

  it("has the strugglers spending about what they earn, or more, and everyone else saving", () => {
    for (let i = 0; i < PROFILES.length; i++) {
      const { rate } = lastYearSurplus(i, 3);
      if (i < 2) expect(rate).toBeLessThan(0.05);                 // graduate, over-leveraged
      else if (i === 2 || i === 4) expect(rate).toBeGreaterThan(0); // single parent, average family: a little
      else expect(rate).toBeGreaterThan(0.15);                    // the rest save a real share of income
    }
  });

  it("grows the over-leveraged persona's card debt rather than paying it down", () => {
    const { history } = run(1, 3);
    const owed = (b: Record<string, number>) => b.cc1 + b.cc2;
    expect(owed(history[0])).toBeGreaterThan(owed(history[36]));
  });

  it("keeps registered contributions within the TFSA and RRSP limits", () => {
    for (const p of PROFILES) {
      const yearly = (re: RegExp) => (p.savingsTransfers ?? []).filter(s => re.test(s.category)).reduce((s, t) => s + t.amount * 12, 0);
      expect(yearly(/tfsa/i)).toBeLessThanOrEqual(7000);
      expect(yearly(/rrsp/i)).toBeLessThanOrEqual(Math.min(32490, p.grossAnnual * 0.18) + 1);
    }
  });

  it("pays the Canada Child Benefit only to parents, and the GST/HST credit only below its phase-out", () => {
    for (let i = 0; i < PROFILES.length; i++) {
      const p = PROFILES[i];
      const { txns } = run(i, 1);
      const has = (re: RegExp) => txns.some(t => re.test(t.description));
      expect(has(/Canada Child Benefit/)).toBe(!!p.childAges?.length);
      expect(has(/GST\/HST Credit/)).toBe(p.grossAnnual < 45000);
    }
  });

  it("charges interest on loans: payments out of chequing exceed what comes off the loan", () => {
    const i = PROFILES.findIndex(p => p.firstName === "Jennifer");
    const { txns } = run(i, 1);
    const paid = txns.filter(t => t.accountId === "chq" && t.description === "RBC Mortgage Payment").reduce((s, t) => s + t.amount, 0);
    const principal = txns.filter(t => t.accountId === "mtg" && t.type === "income").reduce((s, t) => s + t.amount, 0);
    expect(principal).toBeGreaterThan(0);
    // About $2,150 of a $2,700 payment is interest on $492K at 5.25%.
    expect(principal / paid).toBeLessThan(0.25);
  });
});
