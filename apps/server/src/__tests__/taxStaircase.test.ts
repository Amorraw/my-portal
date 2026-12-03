import { buildSteps, buildStaircase, incomeTax } from "../utils/insights/taxStaircase";

describe("buildSteps", () => {
  it("merges federal and Ontario limits into combined steps", () => {
    const steps = buildSteps("ON", 250000);
    expect(steps[0]).toEqual({ from: 0, to: 51446, federal: 15, provincial: 5.05, combined: 20.05 });
    expect(steps[1]).toMatchObject({ from: 51446, to: 55867, combined: 15 + 9.15 });
    expect(steps[2]).toMatchObject({ from: 55867, to: 102894, combined: 20.5 + 9.15 });
    expect(steps[steps.length - 1]).toMatchObject({ from: 246752, to: 250000, combined: 33 + 13.16 });
  });

  it("covers 0 to max with no gaps", () => {
    const steps = buildSteps("BC", 250000);
    steps.forEach((s, i) => { if (i > 0) expect(s.from).toBe(steps[i - 1].to); });
    expect(steps[0].from).toBe(0);
    expect(steps[steps.length - 1].to).toBe(250000);
  });

  it("uses BC's corrected 14.7% bracket", () => {
    expect(buildSteps("BC", 250000).find(s => s.from === 133664)).toMatchObject({ provincial: 14.7 });
  });
});

describe("buildStaircase", () => {
  it("reports the RRSP saving and the rate it was saved at", () => {
    const s = buildStaircase("ON", 70000, 5000);
    expect(s.selected.rrspSaving).toBeCloseTo(5000 * 0.2965, 0);
    expect(s.selected.rrspSavingRate).toBeCloseTo(29.65, 1);
    expect(s.selected.statutoryMarginal).toEqual({ federal: 20.5, provincial: 9.15, combined: 29.65 });
    expect(s.selected.taxAfterRrsp).toBeCloseTo(s.selected.tax - s.selected.rrspSaving, 1);
  });

  it("never lets a contribution exceed income", () => {
    const s = buildStaircase("ON", 3000, 10000);
    expect(s.selected.rrsp).toBe(3000);
  });

  it("has an average rate that rises with income and stays below the top marginal rate", () => {
    const { curve } = buildStaircase("AB", 100000, 0);
    for (let i = 1; i < curve.length; i++) expect(curve[i].averageRate).toBeGreaterThanOrEqual(curve[i - 1].averageRate);
    expect(curve[curve.length - 1].averageRate).toBeLessThan(48);
  });

  it("charges no income tax below the basic personal amounts", () => {
    expect(incomeTax(10000, "ON")).toBe(0);
  });

  it("rejects an unknown province", () => {
    expect(() => buildStaircase("ZZ", 50000, 0)).toThrow(/Unknown province/);
  });
});
