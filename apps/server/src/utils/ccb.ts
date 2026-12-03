// Canada Child Benefit, July 2026 – June 2027 payment period (based on 2025
// adjusted family net income). Source: CRA, "How we calculate your CCB"
// https://www.canada.ca/en/revenue-agency/services/child-family-benefits/canada-child-benefit-overview/canada-child-benefit-we-calculate-your-ccb.html
//
// The benefit phases out in two steps: a reduction rate (by number of
// children) on income between the two thresholds, then a fixed amount plus a
// lower rate on income above the second threshold.
export const CCB = {
  period: "July 2026 – June 2027",
  maxUnder6: 8157,
  max6to17: 6883,
  threshold1: 38237,
  threshold2: 82847,
  // index = number of children, capped at 4
  rate1: [0, 0.07, 0.135, 0.19, 0.23],
  base2: [0, 3123, 6022, 8476, 10260],
  rate2: [0, 0.032, 0.057, 0.08, 0.095],
};

export interface CcbResult {
  maxAnnual: number;
  reduction: number;
  annual: number;
  monthly: number;
  under6: number;
  age6to17: number;
  totalChildren: number;
}

export function calcCcb(familyNetIncome: number, childAges: number[]): CcbResult {
  const under6 = childAges.filter(a => a >= 0 && a < 6).length;
  const age6to17 = childAges.filter(a => a >= 6 && a <= 17).length;
  const n = under6 + age6to17;
  const maxAnnual = under6 * CCB.maxUnder6 + age6to17 * CCB.max6to17;
  const k = Math.min(n, 4);
  const income = Math.max(0, familyNetIncome);
  let reduction = 0;
  if (n > 0 && income > CCB.threshold1) {
    reduction = income <= CCB.threshold2
      ? (income - CCB.threshold1) * CCB.rate1[k]
      : CCB.base2[k] + (income - CCB.threshold2) * CCB.rate2[k];
  }
  const annual = Math.max(0, maxAnnual - reduction);
  const r2 = (x: number) => Math.round(x * 100) / 100;
  return { maxAnnual, reduction: r2(Math.min(reduction, maxAnnual)), annual: r2(annual), monthly: r2(annual / 12), under6, age6to17, totalChildren: n };
}
