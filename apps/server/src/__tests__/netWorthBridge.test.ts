import { buildBridge, pickSnapshots, type SnapshotLike } from "../utils/insights/netWorthBridge";

const snap = (date: string, a: Partial<Record<"cash" | "investments" | "realEstate" | "otherAssets", number>>, l: Partial<Record<"mortgages" | "creditCard" | "loans" | "otherLiabilities", number>>): SnapshotLike => {
  const assets = { cash: 0, investments: 0, realEstate: 0, otherAssets: 0, ...a };
  const liabilities = { mortgages: 0, creditCard: 0, loans: 0, otherLiabilities: 0, ...l };
  const sum = (o: Record<string, number>) => Object.values(o).reduce((s, v) => s + v, 0);
  return { snapshotDate: date, netWorth: sum(assets) - sum(liabilities), breakdown: { assets, liabilities } };
};

describe("buildBridge", () => {
  const start = snap("2026-08-31", { cash: 5000, investments: 20000, realEstate: 400000 }, { mortgages: 300000, creditCard: 2000 });
  const end = snap("2026-09-30", { cash: 5800, investments: 21310, realEstate: 400000 }, { mortgages: 299570, creditCard: 2300 });
  const txns = [
    { type: "expense", amount: 1000, category: "TFSA Contribution", date: "2026-09-05" },
    { type: "income", amount: 1000, category: "TFSA Contribution", date: "2026-09-05" }, // receiving side, ignored
    { type: "expense", amount: 300, category: "Groceries", date: "2026-09-10" },
    { type: "expense", amount: 999, category: "RRSP Contribution", date: "2026-08-15" }, // before the period
  ];

  it("splits the change into signed contributions that add up exactly", () => {
    const b = buildBridge(start, end, txns);
    expect(b.change).toBe(2240); // +800 cash, +1,310 investments, +430 mortgage paid, −300 more card debt
    expect(b.items.reduce((s, i) => s + i.value, 0)).toBeCloseTo(b.change, 2);
    const v = Object.fromEntries(b.items.map(i => [i.key, i.value]));
    expect(v).toEqual({ cash: 800, contributions: 1000, growth: 310, mortgages: 430, creditCard: -300 });
  });

  it("counts only investment contributions inside the period", () => {
    expect(buildBridge(start, end, txns).contributions).toBe(1000);
  });

  it("drops lines that did not move and adds an 'Other changes' line when totals and breakdowns disagree", () => {
    const off = { ...end, netWorth: end.netWorth + 25 };
    const b = buildBridge(start, off, txns);
    expect(b.items.find(i => i.key === "realEstate")).toBeUndefined();
    expect(b.items.find(i => i.key === "unexplained")?.value).toBe(25);
    expect(b.items.reduce((s, i) => s + i.value, 0)).toBeCloseTo(b.change, 2);
  });

  it("handles a negative net worth", () => {
    const s = snap("2026-08-31", { cash: 200 }, { creditCard: 9000 });
    const e = snap("2026-09-30", { cash: 100 }, { creditCard: 9500 });
    const b = buildBridge(s, e, []);
    expect(b.startNetWorth).toBe(-8800);
    expect(b.endNetWorth).toBe(-9400);
    expect(b.items.map(i => [i.key, i.value])).toEqual([["cash", -100], ["creditCard", -500]]);
  });
});

describe("pickSnapshots", () => {
  const snaps = ["2026-06-30", "2026-07-31", "2026-08-31", "2026-09-30"].map(d => snap(d, { cash: 1 }, {}));
  it("takes the latest snapshot at or before each end of the window", () => {
    const pair = pickSnapshots(snaps, new Date("2026-08-31T12:00:00Z"), new Date("2026-10-20"));
    expect(pair!.map(s => s.snapshotDate)).toEqual(["2026-08-31", "2026-09-30"]);
  });
  it("returns null when only one snapshot covers the window", () => {
    expect(pickSnapshots(snaps.slice(0, 1), new Date("2026-07-01"), new Date("2026-10-20"))).toBeNull();
  });
});
