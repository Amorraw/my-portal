import { compareWhatIf, evaluate, type Household } from "../utils/insights/whatIf";

const base: Household = { grossAnnual: 110000, province: "BC", childAges: [], rrspAnnual: 0, monthlySpending: 5000 };

describe("evaluate", () => {
  it("adds up: take-home = gross − tax − CPP/EI − RRSP, surplus = take-home + CCB − spending", () => {
    const r = evaluate({ ...base, rrspAnnual: 5000, childAges: [2] });
    expect(r.takeHome).toBeCloseTo(r.grossAnnual - r.incomeTax - r.cppEi - r.rrsp, 1);
    expect(r.surplus).toBeCloseTo(r.takeHome + r.ccb - r.spending, 1);
    expect(r.saved).toBeCloseTo(Math.max(0, r.surplus) + r.rrsp, 1);
  });

  it("rejects an unknown province", () => {
    expect(() => evaluate({ ...base, province: "XX" })).toThrow(/Unknown province/);
  });
});

describe("compareWhatIf", () => {
  it("shows a move from BC to Alberta at $110K costs more tax, not less", () => {
    // Alberta's flat 10% starts right above its basic amount; BC's 5.06% and
    // 7.7% brackets cover most of a $110K income, so BC is ~$1,700 cheaper here.
    const r = compareWhatIf(base, { ...base, province: "AB" });
    expect(r.delta.incomeTax).toBeGreaterThan(1500);
    expect(r.delta.incomeTax).toBeLessThan(2000);
    expect(r.delta.takeHome).toBeCloseTo(-r.delta.incomeTax, 1); // only tax changed
  });

  it("shows Alberta ahead of BC at a high income", () => {
    const rich = { ...base, grossAnnual: 300000 };
    expect(compareWhatIf(rich, { ...rich, province: "AB" }).delta.incomeTax).toBeLessThan(0);
  });

  it("adds the Canada Child Benefit for a new child", () => {
    const r = compareWhatIf({ ...base, grossAnnual: 70000 }, { ...base, grossAnnual: 70000, childAges: [0] });
    // One child under 6 at $70K: 8,157 − (70,000 − 38,237) × 7% = 5,933.59
    expect(r.scenario.ccb).toBeCloseTo(5933.59, 1);
    expect(r.delta.ccb).toBeCloseTo(5933.59, 1);
  });

  it("an RRSP contribution costs less take-home than it puts away (the tax refund)", () => {
    const r = compareWhatIf(base, { ...base, rrspAnnual: 10000 });
    expect(r.delta.rrsp).toBe(10000);
    expect(-r.delta.takeHome).toBeLessThan(10000);
    expect(r.delta.incomeTax).toBeLessThan(0);
  });

  it("a raise shows up after tax at the marginal rate", () => {
    const r = compareWhatIf(base, { ...base, grossAnnual: 120000 });
    expect(r.delta.takeHome).toBeGreaterThan(5000);
    expect(r.delta.takeHome).toBeLessThan(10000);
  });

  it("projects ten years of savings at 5%", () => {
    const r = compareWhatIf(base, { ...base, monthlySpending: 4500 });
    expect(r.projection).toHaveLength(11);
    expect(r.projection[0]).toEqual({ year: 0, baseline: 0, scenario: 0 });
    expect(r.projection[10].scenario).toBeGreaterThan(r.projection[10].baseline);
    expect(r.scenario.tenYearSavings).toBe(r.projection[10].scenario);
  });
});
