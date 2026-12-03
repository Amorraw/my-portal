import { buildCashFlowForecast, seededRandom, semiMonthlyDays } from "../utils/insights/cashFlowForecast";
import { detectRecurring } from "../utils/recurringDetect";

// Six months of a simple chequing account: pay on the 15th and last day,
// rent on the 1st, a phone bill on the 20th, and small everyday purchases.
function history(now: Date, opts: { pay?: number; rent?: number; everyday?: number } = {}) {
  const { pay = 2000, rent = 1800, everyday = 25 } = opts;
  const txns: any[] = [];
  for (let m = 6; m >= 1; m--) {
    const y = now.getFullYear(), mo = now.getMonth() - m;
    txns.push({ type: "income", amount: pay, description: "ACME PAYROLL", category: "Employment Income", date: new Date(y, mo, 15) });
    txns.push({ type: "income", amount: pay, description: "ACME PAYROLL", category: "Employment Income", date: new Date(y, mo + 1, 0) });
    txns.push({ type: "expense", amount: rent, description: "Interac e-Transfer Landlord", category: "Rent", date: new Date(y, mo, 1) });
    txns.push({ type: "expense", amount: 85, description: "Rogers Wireless", category: "Phone", date: new Date(y, mo, 20) });
  }
  for (let d = 1; d <= 120; d++) {
    if (d % 2) txns.push({ type: "expense", amount: everyday + (d % 7), description: `Shop ${d % 5}`, category: "Groceries", date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - d) });
  }
  return txns;
}

describe("seededRandom", () => {
  it("is repeatable and in [0, 1)", () => {
    const a = seededRandom(7), b = seededRandom(7);
    const xs = Array.from({ length: 50 }, () => a());
    expect(xs).toEqual(Array.from({ length: 50 }, () => b()));
    xs.forEach(x => { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(1); });
  });
});

describe("buildCashFlowForecast", () => {
  const now = new Date(2026, 9, 20); // Oct 20, 2026

  it("schedules detected pay and bills on their next dates", () => {
    const f = buildCashFlowForecast({ startBalance: 1500, txns: history(now), now, horizonDays: 45 });
    const names = new Set(f.scheduled.map(e => e.name));
    expect(names).toEqual(new Set(["ACME PAYROLL", "Interac e-Transfer Landlord", "Rogers Wireless"]));
    expect(f.scheduled.find(e => e.name === "Interac e-Transfer Landlord")!.date).toBe("2026-11-01");
    expect(f.nextPayday).toBe("2026-10-31");
    // Recurring items are not double-counted as everyday spending.
    expect(f.everydaySpending.dailyAverage).toBeLessThan(25);
  });

  it("produces an ordered range for every day of the horizon", () => {
    const f = buildCashFlowForecast({ startBalance: 1500, txns: history(now), now, horizonDays: 30 });
    expect(f.days).toHaveLength(30);
    expect(f.days[0].date).toBe("2026-10-21");
    f.days.forEach(d => { expect(d.p10).toBeLessThanOrEqual(d.p50); expect(d.p50).toBeLessThanOrEqual(d.p90); });
  });

  it("flags a high overdraft risk when rent lands before pay on a thin balance", () => {
    const f = buildCashFlowForecast({ startBalance: 300, txns: history(now, { pay: 900 }), now, horizonDays: 30 });
    expect(f.overdraftProbability).toBeGreaterThan(50);
    expect(f.riskDriver?.name).toBe("Interac e-Transfer Landlord");
  });

  it("shows almost no risk with a comfortable cushion", () => {
    const f = buildCashFlowForecast({ startBalance: 20000, txns: history(now), now, horizonDays: 45 });
    expect(f.overdraftProbability).toBe(0);
  });

  it("is repeatable for the same data and seed", () => {
    const a = buildCashFlowForecast({ startBalance: 800, txns: history(now), now, seed: 9 });
    const b = buildCashFlowForecast({ startBalance: 800, txns: history(now), now, seed: 9 });
    expect(a.days).toEqual(b.days);
  });
});

describe("detectRecurring (shared with /recurring/detect)", () => {
  it("finds monthly and twice-monthly items and keeps their history", () => {
    const s = detectRecurring(history(new Date(2026, 9, 20)));
    const rent = s.find(x => x.name === "Interac e-Transfer Landlord")!;
    expect(rent.frequency).toBe("monthly");
    expect(rent.history).toHaveLength(6);
    expect(s.find(x => x.name === "ACME PAYROLL")!.frequency).toBe("biweekly");
  });
});

describe("semiMonthlyDays", () => {
  it("recognises the 15th and the last day of the month", () => {
    const dates = [new Date(2026, 6, 15), new Date(2026, 6, 31), new Date(2026, 7, 14), new Date(2026, 7, 31), new Date(2026, 8, 15), new Date(2026, 8, 30)];
    expect(semiMonthlyDays(dates)).toEqual([15, 31]);
  });
  it("returns null for a true every-14-days schedule", () => {
    const start = new Date(2026, 5, 5);
    const dates = Array.from({ length: 8 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + 14 * i));
    expect(semiMonthlyDays(dates)).toBeNull();
  });
});
