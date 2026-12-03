import { describe, it, expect } from "vitest";
import {
  simulate, utilizationPenalty, overallUtilization, totalMinimums, paydownToTarget, planToCsv,
} from "../utils/creditOptimizer";
import type { CreditAccount, OptimizerSettings } from "../utils/creditOptimizer";

const START = new Date(2026, 11, 1);

const card = (over: Partial<CreditAccount>): CreditAccount => ({
  id: "a", name: "Card", kind: "credit-card", limit: 1000, balance: 500, apr: 20,
  minPayment: 25, statementDay: 15, monthlySpend: 0, ...over,
});

const settings = (over: Partial<OptimizerSettings> = {}): OptimizerSettings => ({
  monthlyBudget: 500, strategy: "score", months: 6, currentScore: 680, startDate: START, ...over,
});

describe("utilization model", () => {
  it("penalizes higher utilization more", () => {
    const low = utilizationPenalty([card({ balance: 50 })]);
    const high = utilizationPenalty([card({ balance: 950 })]);
    expect(high).toBeGreaterThan(low);
  });

  it("computes overall revolving utilization and ignores loans", () => {
    const u = overallUtilization([
      card({ id: "a", balance: 300, limit: 1000 }),
      card({ id: "b", balance: 200, limit: 1000, kind: "line-of-credit" }),
      card({ id: "c", balance: 9000, limit: 10000, kind: "loan" }),
    ]);
    expect(u).toBeCloseTo(0.25);
  });
});

describe("simulate", () => {
  it("projects the requested number of months", () => {
    const r = simulate([card({})], settings({ months: 18 }));
    expect(r.months).toHaveLength(18);
  });

  it("never pays more than the budget in a month", () => {
    const accts = [card({ id: "a", balance: 900 }), card({ id: "b", balance: 800, limit: 2000 })];
    const r = simulate(accts, settings({ monthlyBudget: 300 }));
    for (const m of r.months) expect(m.totalPaid).toBeLessThanOrEqual(300.01);
  });

  it("score strategy targets the card with the best score gain per dollar", () => {
    // Small card at 95% can drop below 90% for ~$60; big card would need far more to cross a band
    const accts = [
      card({ id: "small", name: "Small", limit: 1000, balance: 950, apr: 10, minPayment: 0 }),
      card({ id: "big", name: "Big", limit: 10000, balance: 6000, apr: 25, minPayment: 0 }),
    ];
    const r = simulate(accts, settings({ monthlyBudget: 100, months: 1 }));
    const small = r.months[0].accounts.find((a) => a.id === "small")!;
    expect(small.extraPaid).toBeGreaterThan(0);
  });

  it("score strategy improves the estimated score more than minimums only", () => {
    const accts = [card({ id: "a", balance: 900 }), card({ id: "b", balance: 1800, limit: 2000 })];
    const score = simulate(accts, settings({ monthlyBudget: 600 }));
    const mins = simulate(accts, settings({ monthlyBudget: 600, strategy: "minimums" }));
    expect(score.endScore).toBeGreaterThan(mins.endScore);
    expect(score.endUtilization).toBeLessThan(mins.endUtilization);
  });

  it("avalanche pays less interest than minimums only", () => {
    const accts = [card({ id: "a", balance: 900, apr: 29.99 }), card({ id: "b", balance: 900, apr: 9.99 })];
    const av = simulate(accts, settings({ strategy: "avalanche" }));
    const mins = simulate(accts, settings({ strategy: "minimums" }));
    expect(av.totalInterest).toBeLessThan(mins.totalInterest);
  });

  it("applies percentage-of-limit adjustments in the chosen month", () => {
    const accts = [card({ id: "a", balance: 800, minPayment: 0 })];
    const r = simulate(accts, settings({ strategy: "avalanche", monthlyBudget: 100, months: 2 }), [
      { id: "x", accountIds: ["a"], mode: "percent", value: 10, startMonth: 2, recurring: false },
    ]);
    // 10% of a $1,000 limit = $100, which uses the whole month-2 budget on this account
    expect(r.months[1].accounts[0].totalPaid).toBeCloseTo(100);
  });

  it("warns when the budget doesn't cover minimums", () => {
    const r = simulate([card({ minPayment: 100 })], settings({ monthlyBudget: 50 }));
    expect(r.warnings.length).toBeGreaterThan(0);
    expect(r.months[0].shortfall).toBeGreaterThan(0);
  });

  it("schedules payment two days before the statement date", () => {
    const r = simulate([card({ statementDay: 15 })], settings({ months: 1 }));
    expect(r.months[0].accounts[0].payBy).toBe("2026-12-13");
  });
});

describe("helpers", () => {
  it("totals minimum payments capped at balance", () => {
    expect(totalMinimums([card({ minPayment: 25 }), card({ minPayment: 50, balance: 10 })])).toBe(35);
  });

  it("calculates paydown needed to reach a target utilization", () => {
    expect(paydownToTarget([card({ balance: 500, limit: 1000 })], 0.3)).toBe(200);
  });

  it("exports a CSV with a header and one row per account per month", () => {
    const csv = planToCsv(simulate([card({}), card({ id: "b" })], settings({ months: 3 })));
    expect(csv.split("\n")).toHaveLength(1 + 2 * 3);
  });
});
