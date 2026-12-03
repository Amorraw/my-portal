import { calcCcb, CCB } from "../utils/ccb";

// Worked from the CRA's July 2026 – June 2027 table.
describe("calcCcb", () => {
  it("pays the full amount below the first threshold", () => {
    expect(calcCcb(30000, [3, 8])).toMatchObject({ maxAnnual: 8157 + 6883, annual: 15040, reduction: 0 });
  });

  it("reduces by the per-children rate between the thresholds", () => {
    // 2 children, $60,000: (60,000 − 38,237) × 13.5% = 2,938.01
    const r = calcCcb(60000, [3, 8]);
    expect(r.reduction).toBeCloseTo(2938.01, 2);
    expect(r.annual).toBeCloseTo(15040 - 2938.01, 1);
  });

  it("uses the fixed amount plus the lower rate above the second threshold", () => {
    // 1 child under 6, $100,000: 3,123 + (100,000 − 82,847) × 3.2% = 3,671.90
    const r = calcCcb(100000, [2]);
    expect(r.reduction).toBeCloseTo(3671.9, 2);
    expect(r.annual).toBeCloseTo(8157 - 3671.9, 2);
  });

  it("is continuous at the second threshold (the fixed amounts are rate × the gap)", () => {
    for (let k = 1; k <= 4; k++) {
      expect(CCB.base2[k]).toBeCloseTo(CCB.rate1[k] * (CCB.threshold2 - CCB.threshold1), -1);
    }
  });

  it("caps the rate band at four children and ignores those 18 and over", () => {
    const five = calcCcb(70000, [1, 2, 3, 4, 5]);
    expect(five.reduction).toBeCloseTo((70000 - 38237) * 0.23, 2);
    expect(calcCcb(50000, [18, 21]).maxAnnual).toBe(0);
  });

  it("never goes below zero", () => {
    expect(calcCcb(500000, [10]).annual).toBe(0);
  });
});
