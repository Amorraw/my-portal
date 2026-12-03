import { spendingGroup, isInternalTransferIncome } from "../utils/insights/spendingGroups";
import { buildMoneyFlow, flowWindow, type FlowTxn } from "../utils/insights/moneyFlow";
import { computePaycheck } from "../utils/payroll";

describe("spendingGroup", () => {
  it.each([
    ["Rent", "home"],
    ["First Mortgage", "home"],
    ["Hydro / Power", "home"],
    ["Internet", "home"],
    ["utilities", "home"],
    ["Groceries", "living"],
    ["Gas", "living"],               // bare "Gas" is fuel, not the utility
    ["Natural gas", "home"],
    ["Insurance", "living"],
    ["Daycare", "work"],
    ["Business Expenses", "work"],
    ["Restaurants", "lifestyle"],
    ["Eating Out", "lifestyle"],
    ["Kids Activities", "lifestyle"],
    ["Debt Payment", "debt"],
    ["debt-payoff", "debt"],
    ["Secured Debt Payment", "debt"],
    ["TFSA Contribution", "savings"],
    ["RRSP / TFSA", "savings"],
    ["emergency-fund", "savings"],
    ["Investment Contribution", "savings"],
    ["Income Tax Repayment", "tax"],
    ["Something unheard of", "other"],
    ["", "other"],
  ])("puts %p in %p", (category, group) => {
    expect(spendingGroup(category)).toBe(group);
  });

  it("matches whole words, so a stem does not catch an unrelated word", () => {
    expect(spendingGroup("Groceries")).toBe("living");   // stem "grocer" still matches
    expect(spendingGroup("Card collecting")).toBe("other"); // "car" must not match "card"
  });

  it("treats the receiving side of savings and debt transfers as internal", () => {
    expect(isInternalTransferIncome("TFSA Contribution")).toBe(true);
    expect(isInternalTransferIncome("Debt Payment")).toBe(true);
    expect(isInternalTransferIncome("Employment Income")).toBe(false);
    expect(isInternalTransferIncome("Tax Refund")).toBe(false);
  });
});

describe("flowWindow", () => {
  it("covers the complete months before the current one", () => {
    const w = flowWindow(new Date(2026, 9, 20), 3); // Oct 20, 2026
    expect(w.startKey).toBe("2026-07");
    expect(w.endKey).toBe("2026-09");
    expect(w.end).toEqual(new Date(2026, 9, 1));
  });

  it("crosses a year boundary", () => {
    expect(flowWindow(new Date(2026, 0, 15), 2).startKey).toBe("2025-11");
  });
});

describe("buildMoneyFlow", () => {
  const now = new Date(2026, 9, 20);
  const t = (type: FlowTxn["type"], amount: number, category: string, month: number, day = 5): FlowTxn =>
    ({ type, amount, category, date: new Date(2026, month, day) });

  // Three months (Jul–Sep) of the same pattern: $5,000 pay, $2,000 rent,
  // $600 groceries, $500 into a TFSA (recorded on both sides).
  const base: FlowTxn[] = [];
  for (const m of [6, 7, 8]) {
    base.push(
      t("income", 5000, "Employment Income", m),
      t("expense", 2000, "Rent", m),
      t("expense", 600, "Groceries", m),
      t("expense", 500, "TFSA Contribution", m),
      t("income", 500, "TFSA Contribution", m), // receiving side of the transfer
    );
  }

  it("averages per month and leaves internal transfers out of income", () => {
    const f = buildMoneyFlow(base, now, 3);
    expect(f.totalIncome).toBe(5000);
    expect(f.incomeSources).toEqual([{ name: "Employment Income", monthly: 5000 }]);
    expect(f.totalOutflow).toBe(3100);
    expect(f.unallocated).toBe(1900);
    expect(f.shortfall).toBe(0);
    expect(f.savingsRate).toBe(10);
  });

  it("orders groups from must-pay to chose-to, with savings last", () => {
    const f = buildMoneyFlow(base, now, 3);
    expect(f.groups.map(g => g.key)).toEqual(["home", "living", "savings"]);
    expect(f.groups[0]).toMatchObject({ label: "Home & utilities", monthly: 2000 });
  });

  it("ignores the current, incomplete month and anything older than the window", () => {
    const f = buildMoneyFlow([...base, t("expense", 9999, "Rent", 9, 2), t("expense", 9999, "Rent", 5)], now, 3);
    expect(f.groups.find(g => g.key === "home")!.monthly).toBe(2000);
  });

  it("reports a shortfall when spending is larger than income", () => {
    const f = buildMoneyFlow([t("income", 1000, "Employment Income", 8), t("expense", 1600, "Rent", 8)], now, 1);
    expect(f.shortfall).toBe(600);
    expect(f.unallocated).toBe(0);
  });

  it("keeps the four largest categories per group and folds the rest into one", () => {
    const many = ["Restaurants", "Shopping", "Travel", "Entertainment", "Coffee", "Fitness"]
      .map((c, i) => t("expense", 100 * (6 - i), c, 8));
    const f = buildMoneyFlow(many, now, 1);
    const life = f.groups.find(g => g.key === "lifestyle")!;
    expect(life.categories.map(c => c.name)).toEqual(["Restaurants", "Shopping", "Travel", "Entertainment", "Other lifestyle"]);
    expect(life.categories[4].monthly).toBe(300); // Coffee 200 + Fitness 100
    expect(life.monthly).toBe(2100);
  });

  it("returns an empty flow when there is no data", () => {
    const f = buildMoneyFlow([], now, 3);
    expect(f).toMatchObject({ totalIncome: 0, totalOutflow: 0, groups: [], savingsRate: 0 });
  });
});

describe("computePaycheck (moved out of the route unchanged)", () => {
  it("matches the CRA-based figures the paycheck route returned", () => {
    const p = computePaycheck({ grossAnnual: 160000, province: "ON" });
    expect(p.marginalFed).toBe(0.26);
    expect(p.totalCPP).toBeCloseTo(3867.5 + 188, 2);
    expect(p.totalEI).toBeCloseTo(1049.12, 2);
    expect(p.netAnnual).toBeLessThan(p.gross);
  });
});
