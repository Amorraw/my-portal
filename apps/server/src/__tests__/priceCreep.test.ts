import { findPriceChanges } from "../utils/insights/priceCreep";
import { detectRecurring } from "../utils/recurringDetect";

const monthly = (name: string, amounts: number[], category = "Phone") =>
  amounts.map((amount, i) => ({ type: "expense", amount, description: name, category, date: new Date(2026, i, 20) }));

describe("findPriceChanges", () => {
  it("flags a bill whose price went up and stayed up", () => {
    const series = detectRecurring(monthly("Rogers Wireless", [85, 85, 85, 85, 85, 95, 95, 95]));
    const [c] = findPriceChanges(series);
    expect(c).toMatchObject({ name: "Rogers Wireless", oldPrice: 85, newPrice: 95, increase: 10, yearlyImpact: 120 });
    expect(c.increasePct).toBeCloseTo(11.76, 1);
    expect(new Date(c.since).getMonth()).toBe(5); // June: the first charge at $95
  });

  it("ignores a one-off higher charge", () => {
    expect(findPriceChanges(detectRecurring(monthly("Netflix", [16.49, 16.49, 16.49, 16.49, 16.49, 22, 16.49])))).toEqual([]);
  });

  it("ignores small wobbles under $1 or 3%", () => {
    expect(findPriceChanges(detectRecurring(monthly("Hydro", [80, 80, 80, 80, 80.6, 80.6])))).toEqual([]);
  });

  it("ignores price drops and income", () => {
    expect(findPriceChanges(detectRecurring(monthly("Spotify", [12.99, 12.99, 12.99, 10.99, 10.99])))).toEqual([]);
    const pay = monthly("ACME PAYROLL", [3000, 3000, 3000, 3200, 3200]).map(t => ({ ...t, type: "income" }));
    expect(findPriceChanges(detectRecurring(pay))).toEqual([]);
  });

  it("ranks by the extra cost per year", () => {
    const series = detectRecurring([
      ...monthly("Netflix", [16.49, 16.49, 16.49, 18.99, 18.99], "Streaming"),
      ...monthly("Car insurance", [180, 180, 180, 205, 205], "Insurance"),
    ]);
    expect(findPriceChanges(series).map(c => c.name)).toEqual(["Car insurance", "Netflix"]);
  });
});
