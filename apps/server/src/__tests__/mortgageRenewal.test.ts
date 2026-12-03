import { monthlyRate, payment, balanceAfter, amortizationMonths, buildRenewal } from "../utils/insights/mortgageRenewal";

describe("Canadian mortgage maths (semi-annual compounding)", () => {
  it("converts a quoted rate to its monthly equivalent", () => {
    // 5% compounded semi-annually = 0.4124% a month, not 5/12 = 0.4167%.
    expect(monthlyRate(5) * 100).toBeCloseTo(0.41239, 4);
  });

  it("matches the standard payment for $400,000 at 5% over 25 years", () => {
    // Known figure from Canadian mortgage calculators: $2,326.42/month.
    expect(payment(400000, 5, 300)).toBeCloseTo(2326.42, 1);
  });

  it("pays a mortgage off exactly at the end of its amortization", () => {
    const pmt = payment(300000, 4, 240);
    expect(balanceAfter(300000, 4, pmt, 240)).toBeLessThan(0.01);
    expect(amortizationMonths(300000, 4, pmt)).toBe(240);
  });

  it("returns null amortization when the payment doesn't cover interest", () => {
    expect(amortizationMonths(300000, 6, 1000)).toBeNull();
  });
});

describe("buildRenewal", () => {
  // Took out $500K at 1.9% over 25 years, renewing in 3 months with 20 years left after.
  const base = { balance: 420000, currentRate: 1.9, amortMonths: 243, monthsToRenewal: 3, renewalRate: 4.5, monthlySurplus: 800 };

  it("raises the payment when the renewal rate is higher", () => {
    const r = buildRenewal(base);
    expect(r.newPayment).toBeGreaterThan(r.currentPayment);
    expect(r.change).toBeCloseTo(r.newPayment - r.currentPayment, 1);
    expect(r.surplusAfter).toBeCloseTo(800 - r.change, 1);
    expect(r.amortAtRenewalMonths).toBe(240);
    expect(r.interestNextTermNew).toBeGreaterThan(r.interestNextTermCurrent);
  });

  it("uses the qualifying (stress-test) rate: the higher of 5.25% and rate + 2", () => {
    expect(buildRenewal(base).stressRate).toBe(6.5);
    expect(buildRenewal({ ...base, renewalRate: 2.5 }).stressRate).toBe(5.25);
  });

  it("works out how long an amortization keeps today's payment", () => {
    const r = buildRenewal(base);
    expect(r.keepPaymentAmortMonths).toBeGreaterThan(240);
    expect(payment(r.balanceAtRenewal, 4.5, r.keepPaymentAmortMonths!)).toBeLessThanOrEqual(r.currentPayment + 1);
  });

  it("plots a rising payment-vs-rate curve that passes through the chosen rate", () => {
    const r = buildRenewal(base);
    for (let i = 1; i < r.curve.length; i++) expect(r.curve[i].payment).toBeGreaterThan(r.curve[i - 1].payment);
    expect(r.curve.find(c => c.rate === 4.5)!.payment).toBeCloseTo(r.newPayment, 1);
  });

  it("shows no shock when renewing at the same rate", () => {
    const r = buildRenewal({ ...base, renewalRate: 1.9 });
    expect(Math.abs(r.change)).toBeLessThan(0.5);
    expect(r.keepPaymentAmortMonths).toBeNull();
  });
});
