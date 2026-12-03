import { goalOdds, monthsUntil } from "../utils/insights/goalOdds";
import { monthlySurpluses } from "../utils/insights/surplus";

const now = new Date(2026, 9, 20);
const goal = (over: Partial<Parameters<typeof goalOdds>[0]> = {}) => ({
  id: "g1", name: "FHSA down payment", category: "home",
  targetAmount: 20000, currentAmount: 8000, targetDate: new Date(2028, 5, 1), ...over,
});

describe("goalOdds", () => {
  it("counts the months to the target date", () => {
    expect(monthsUntil(new Date(2028, 5, 1), now)).toBe(20);
  });

  it("is near-certain when the contribution easily covers the gap and surplus is always there", () => {
    const r = goalOdds(goal({ monthlyContribution: 800 }), Array(12).fill(2000), now)!;
    expect(r.probability).toBe(100);
    expect(r.extraFor90).toBe(0);
    expect(r.contributionSource).toBe("set");
  });

  it("drops when some months have no surplus to contribute from", () => {
    const steady = goalOdds(goal({ monthlyContribution: 600 }), Array(12).fill(2000), now)!;
    const lumpy = goalOdds(goal({ monthlyContribution: 600 }), [2000, 2000, -300, 2000, -500, 2000, 100, 2000, -200, 2000, 2000, 50], now)!;
    expect(lumpy.probability).toBeLessThan(steady.probability);
    expect(lumpy.extraFor90).toBeGreaterThan(0);
  });

  it("uses the recommended amount when none is set", () => {
    const r = goalOdds(goal({ monthlyContribution: null }), Array(12).fill(5000), now)!;
    expect(r.contributionSource).toBe("recommended");
    expect(r.contribution).toBe(Math.ceil(12000 / 20));
  });

  it("gives investment goals a spread of outcomes and savings goals almost none", () => {
    const save = goalOdds(goal({ monthlyContribution: 600 }), Array(12).fill(5000), now)!;
    const inv = goalOdds(goal({ category: "investment", monthlyContribution: 600 }), Array(12).fill(5000), now)!;
    expect(save.p90AtTarget - save.p10AtTarget).toBeLessThan(1);
    expect(inv.p90AtTarget - inv.p10AtTarget).toBeGreaterThan(500);
    expect(inv.growth).toBe("market");
  });

  it("returns an ordered fan ending at the target month", () => {
    const r = goalOdds(goal({ monthlyContribution: 500 }), Array(12).fill(1000), now)!;
    r.fan.forEach(p => { expect(p.p10).toBeLessThanOrEqual(p.p50); expect(p.p50).toBeLessThanOrEqual(p.p90); });
    expect(r.fan[r.fan.length - 1].month).toBe(r.months);
  });

  it("skips goals whose date has passed", () => {
    expect(goalOdds(goal({ targetDate: new Date(2026, 8, 1) }), [1000], now)).toBeNull();
  });
});

describe("monthlySurpluses", () => {
  it("nets income against spending, ignoring transfers into savings on both sides", () => {
    const t = [
      { type: "income", amount: 5000, category: "Employment Income", date: new Date(2026, 8, 15) },
      { type: "income", amount: 500, category: "TFSA Contribution", date: new Date(2026, 8, 5) },  // receiving side
      { type: "expense", amount: 500, category: "TFSA Contribution", date: new Date(2026, 8, 5) }, // allocation, not spending
      { type: "expense", amount: 3000, category: "Rent", date: new Date(2026, 8, 1) },
      { type: "expense", amount: 400, category: "Debt Payment", date: new Date(2026, 8, 27) },     // obligation, counts
    ];
    expect(monthlySurpluses(t, new Date(2026, 8, 1), 1)).toEqual([1600]);
  });
});
