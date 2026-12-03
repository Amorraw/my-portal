import { describe, it, expect } from "vitest";
import { buildWaterfallRows, fitDomain, type WaterfallEntry } from "../components/charts/WaterfallChart";

describe("buildWaterfallRows", () => {
  it("floats deltas from the running total", () => {
    const rows = buildWaterfallRows([
      { name: "Gross", value: 1000, type: "total" },
      { name: "Tax", value: -300 },
      { name: "Bonus", value: 100 },
      { name: "Net", value: 800, type: "total" },
    ]);
    expect(rows.map(r => r.range)).toEqual([[0, 1000], [700, 1000], [700, 800], [0, 800]]);
  });

  it("draws a negative total below the axis and resets the running total", () => {
    const rows = buildWaterfallRows([
      { name: "Start", value: -29606, type: "total" },
      { name: "Card paid", value: 195 },
      { name: "Now", value: -29411, type: "total" },
    ]);
    expect(rows[0].range).toEqual([-29606, 0]);
    expect(rows[1].range).toEqual([-29606, -29411]);
    expect(rows[2].range).toEqual([-29411, 0]);
  });

  it("colours by sign unless a colour is given", () => {
    const rows = buildWaterfallRows([{ name: "a", value: 5 }, { name: "b", value: -5 }, { name: "c", value: 1, color: "#123456" }]);
    expect(rows[0].fill).not.toBe(rows[1].fill);
    expect(rows[2].fill).toBe("#123456");
  });
});

describe("fitDomain", () => {
  const bridge: WaterfallEntry[] = [
    { name: "Start", value: -29606, type: "total" },
    { name: "Cash", value: 6 },
    { name: "Cards", value: 195 },
    { name: "Loans", value: 279 },
    { name: "Now", value: -29126, type: "total" },
  ];

  it("zooms to the running values so small changes are visible", () => {
    const [lo, hi] = fitDomain(bridge);
    expect(lo).toBeLessThan(-29606);
    expect(hi).toBeGreaterThan(-29126);
    expect(hi - lo).toBeLessThan(1000); // not 0 to −30K
  });

  it("draws totals from the bottom of the window when fitted", () => {
    const [lo] = fitDomain(bridge);
    const rows = buildWaterfallRows(bridge, lo);
    expect(rows[0].range).toEqual([lo, -29606]);
    expect(rows[4].range).toEqual([lo, -29126]);
  });
});
