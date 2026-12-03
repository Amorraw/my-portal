import { buildRunway, eiWeeklyBenefit } from "../utils/insights/runway";

describe("eiWeeklyBenefit", () => {
  it("pays 55% of weekly insurable earnings", () => {
    expect(eiWeeklyBenefit(52000)).toBeCloseTo(550, 2);
  });
  it("caps at $668 a week (the 2024 maximum)", () => {
    expect(eiWeeklyBenefit(120000)).toBe(668);
  });
});

describe("buildRunway", () => {
  const base = { savings: 12000, monthlySpending: 4000, monthlyEssentials: 3000, grossAnnual: 70000, eiWeeks: 26 };

  it("divides savings by spending when there's no other income", () => {
    const r = buildRunway(base);
    expect(r.cases[0]).toMatchObject({ label: "Current spending", months: 3 });
    expect(r.cases[2]).toMatchObject({ label: "Essentials only", months: 4 });
  });

  it("stretches the runway with EI, and further on essentials", () => {
    const m = Object.fromEntries(buildRunway(base).cases.map(c => [c.label, c.months]));
    expect(m["Current spending + EI"]).toBeGreaterThan(m["Current spending"]!);
    expect(m["Essentials only + EI"]).toBeGreaterThan(m["Essentials only"]!);
    expect(m["Essentials only + EI"]).toBeGreaterThan(m["Current spending + EI"]!);
  });

  it("reports savings that outlast the horizon as null", () => {
    const r = buildRunway({ ...base, savings: 1e6, horizonMonths: 24 });
    expect(r.cases.every(c => c.months === null)).toBe(true);
  });

  it("reports zero runway with no savings", () => {
    expect(buildRunway({ ...base, savings: -500 }).cases.every(c => c.months === 0)).toBe(true);
  });

  it("starts the timeline at today's savings and applies the one-week EI wait", () => {
    const r = buildRunway(base);
    expect(r.timeline[0]).toMatchObject({ month: 0, spending: 12000, essentialsEi: 12000 });
    expect(r.eiMonthly).toBeCloseTo(668 * 52 / 12, 1);
    const firstMonthEi = 12000 - 4000 - r.timeline[1].spendingEi;
    expect(-firstMonthEi).toBeCloseTo(r.eiMonthly * (1 - 12 / 52), 0);
  });
});
