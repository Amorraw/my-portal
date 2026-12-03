import { buildSpendingChange, type ChangeTxn } from "../utils/insights/spendingChange";

const now = new Date(2026, 9, 20); // analyses September 2026 against Mar–Aug
const buy = (month: number, amount: number, category = "Eating Out", day = 10): ChangeTxn =>
  ({ type: "expense", amount, category, date: new Date(2026, month, day) });

describe("buildSpendingChange", () => {
  // Baseline: 4 restaurant visits a month at $30. September: 7 visits at $35.
  const txns: ChangeTxn[] = [];
  for (let m = 2; m <= 7; m++) for (let i = 0; i < 4; i++) txns.push(buy(m, 30, "Eating Out", 3 + i));
  for (let i = 0; i < 7; i++) txns.push(buy(8, 35, "Eating Out", 2 + i));

  it("splits the change exactly into more purchases and bigger purchases", () => {
    const r = buildSpendingChange(txns, now);
    const c = r.changes[0];
    expect(r.month).toBe("2026-09");
    expect(c).toMatchObject({ category: "Eating Out", thisMonth: 245, usual: 120, change: 125, count: 7, usualCount: 4 });
    expect(c.frequencyEffect).toBe(90);   // 3 more × $30
    expect(c.sizeEffect).toBe(35);        // 7 × $5 more each
    expect(c.frequencyEffect + c.sizeEffect).toBeCloseTo(c.change, 2);
    expect(c.explanation).toMatch(/Eating Out up \$125: 3 more purchases \(\+\$90\) and bigger purchases, \$35 vs \$30/);
  });

  it("dates a lasting rise to the month it started", () => {
    const t: ChangeTxn[] = [];
    [100, 100, 100, 100, 180, 190].forEach((v, i) => t.push(buy(2 + i, v, "Groceries")));
    t.push(buy(8, 200, "Groceries"));
    const c = buildSpendingChange(t, now).changes[0];
    expect(c.since).toBe("2026-07");
    expect(c.explanation).toMatch(/every month since Jul 2026/);
  });

  it("does not call a one-month spike a lasting shift", () => {
    const t: ChangeTxn[] = [];
    for (let m = 2; m <= 7; m++) t.push(buy(m, 100, "Groceries"));
    t.push(buy(8, 300, "Groceries"));
    expect(buildSpendingChange(t, now).changes[0].since).toBeNull();
  });

  it("leaves out transfers to savings and debt, and small changes", () => {
    const t = [buy(8, 500, "TFSA Contribution"), buy(8, 400, "Debt Payment"), buy(8, 10, "Coffee")];
    expect(buildSpendingChange(t, now).changes).toEqual([]);
  });

  it("treats a brand-new category as all frequency", () => {
    const c = buildSpendingChange([buy(8, 60, "Fitness"), buy(8, 60, "Fitness")], now).changes[0];
    expect(c).toMatchObject({ usual: 0, change: 120, frequencyEffect: 120, sizeEffect: 0, changePct: null });
  });

  it("orders by the size of the change, ups and downs alike", () => {
    const t: ChangeTxn[] = [];
    for (let m = 2; m <= 7; m++) { t.push(buy(m, 400, "Shopping")); t.push(buy(m, 50, "Coffee")); }
    t.push(buy(8, 100, "Shopping")); t.push(buy(8, 120, "Coffee"));
    expect(buildSpendingChange(t, now).changes.map(c => c.category)).toEqual(["Shopping", "Coffee"]);
  });
});
