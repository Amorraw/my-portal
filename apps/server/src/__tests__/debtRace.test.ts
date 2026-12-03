import { buildDebtRace } from "../utils/insights/debtRace";

// A high-rate small card, a low-rate big loan: the classic case where the two
// strategies target different debts first.
const debts = [
  { _id: "card", name: "Visa", type: "credit-card", currentBalance: 3000, interestRate: 21.99, minimumPayment: 90 },
  { _id: "loan", name: "Car loan", type: "auto-loan", currentBalance: 1500, interestRate: 6.9, minimumPayment: 60 },
  { _id: "loc", name: "Line of credit", type: "line-of-credit", currentBalance: 8000, interestRate: 9.5, minimumPayment: 120 },
];

describe("buildDebtRace", () => {
  const race = buildDebtRace(debts as any, 300);

  it("targets the highest rate first for avalanche and the smallest balance for snowball", () => {
    expect(race.avalanche.order[0]).toBe("card");
    expect(race.snowball.order[0]).toBe("loan");
  });

  it("never lets avalanche pay more interest than snowball", () => {
    expect(race.avalanche.totalInterest).toBeLessThanOrEqual(race.snowball.totalInterest);
    expect(race.winner).toBe("avalanche");
    expect(race.interestSaved).toBeCloseTo(race.snowball.totalInterest - race.avalanche.totalInterest, 2);
  });

  it("starts every lane at today's balances and ends with everything at zero", () => {
    for (const lane of [race.avalanche, race.snowball]) {
      expect(lane.frames[0]).toMatchObject({ month: 0, balances: { card: 3000, loan: 1500, loc: 8000 } });
      const last = lane.frames[lane.frames.length - 1];
      expect(last.month).toBe(lane.months);
      expect(Object.values(last.balances).every(b => b === 0)).toBe(true);
      expect(last.interestPaid).toBe(lane.totalInterest);
    }
  });

  it("records the month each debt is cleared, the first target first", () => {
    const a = race.avalanche.payoffMonth, s = race.snowball.payoffMonth;
    expect(a.card).toBeLessThan(a.loc);
    expect(s.loan).toBeLessThan(s.card);
    for (const lane of [race.avalanche, race.snowball]) {
      Object.values(lane.payoffMonth).forEach(m => expect(m).toBeLessThanOrEqual(lane.months));
    }
  });

  it("only balances decrease or stay flat month to month once payments exceed interest", () => {
    const f = race.avalanche.frames;
    for (let i = 1; i < f.length; i++) {
      const total = (fr: typeof f[number]) => Object.values(fr.balances).reduce((x, y) => x + y, 0);
      expect(total(f[i])).toBeLessThanOrEqual(total(f[i - 1]) + 0.01);
    }
  });

  it("ignores debts that are already paid off", () => {
    const r = buildDebtRace([...debts, { _id: "done", name: "Old card", type: "credit-card", currentBalance: 0, interestRate: 19, minimumPayment: 0 }] as any, 300);
    expect(r.debts.map(d => d.id)).toEqual(["card", "loan", "loc"]);
  });
});
