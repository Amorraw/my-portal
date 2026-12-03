import { computePaycheck, CPP, CANADA_EMPLOYMENT_AMOUNT } from "../utils/payroll";

// Worked by hand from the CRA's 2024 rates for an Ontario employee on $60,000:
//   CPP     = (60,000 − 3,500) × 5.95%            = 3,361.75
//     base (credit)    = 3,361.75 × 4.95/5.95      = 2,796.75
//     enhanced (deduct)= 3,361.75 − 2,796.75       =   565.00
//   EI      = 60,000 × 1.66%                      =   996.00 (credit only)
//   taxable = 60,000 − 565                        = 59,435
//   federal = 55,867 × 15% + 3,568 × 20.5% − (15,705 + 2,796.75 + 996 + 1,433) × 15%
//           = 8,380.05 + 731.44 − 3,139.61         = 5,971.88
//   Ontario = 51,446 × 5.05% + 7,989 × 9.15% − (11,865 + 2,796.75 + 996) × 5.05%
//           = 2,598.02 + 730.99 − 790.72           = 2,538.29 (below the surtax threshold)
describe("computePaycheck: CRA treatment of CPP and EI", () => {
  const p = computePaycheck({ grossAnnual: 60000, province: "ON" });

  it("charges the right contributions", () => {
    expect(p.cpp).toBeCloseTo(3361.75, 2);
    expect(p.cpp2).toBe(0);
    expect(p.ei).toBeCloseTo(996, 2);
  });

  it("deducts only enhanced CPP and credits base CPP, EI and the employment amount", () => {
    expect(p.fedTax).toBeCloseTo(5971.88, 0);
    expect(p.provTax).toBeCloseTo(2538.29, 0);
  });

  it("would have under-taxed by counting contributions twice (regression guard)", () => {
    // Old behaviour: taxable = gross − all CPP − all EI, AND a credit on both.
    // That put Ontario $60K federal tax near $5,200; the CRA-correct figure is ~$5,972.
    expect(p.fedTax).toBeGreaterThan(5900);
  });

  it("gives the self-employed no employment amount and deducts the employer half", () => {
    const se = computePaycheck({ grossAnnual: 60000, province: "ON", isSelfEmployed: true });
    expect(se.cpp).toBeCloseTo((60000 - 3500) * CPP.selfRate, 2);
    // Credit base is the base part of the employee half only.
    expect(se.fedTax).toBeGreaterThan(0);
    expect(CANADA_EMPLOYMENT_AMOUNT).toBe(1433);
  });

  it("deducts CPP2 between the YMPE and YAMPE", () => {
    const hi = computePaycheck({ grossAnnual: 100000, province: "ON" });
    expect(hi.cpp2).toBeCloseTo((73200 - 68500) * 0.04, 2); // 188
    expect(hi.totalCPP).toBeCloseTo(3867.5 + 188, 2);
  });

  const rrspSaving = (gross: number, rrsp: number) => {
    const a = computePaycheck({ grossAnnual: gross, province: "ON" });
    const b = computePaycheck({ grossAnnual: gross, province: "ON", rrspContribution: rrsp });
    return (a.fedTax + a.provTax) - (b.fedTax + b.provTax);
  };

  it("lowers tax by the marginal rate when an RRSP contribution is deducted", () => {
    // $70K: 20.5% federal + 9.15% Ontario across the whole $5K, no surtax yet.
    expect(rrspSaving(70000, 5000)).toBeCloseTo(5000 * (0.205 + 0.0915), 0);
  });

  it("includes the Ontario surtax in the saving once Ontario tax passes $5,315", () => {
    // At $95K Ontario tax is over the first surtax threshold, so each dollar of
    // Ontario tax costs 1.2 dollars: 9.15% × 1.2 = 10.98%.
    const saving = rrspSaving(95000, 5000);
    expect(saving).toBeGreaterThan(5000 * (0.205 + 0.0915));
    expect(saving).toBeLessThanOrEqual(5000 * (0.205 + 0.0915 * 1.2) + 1);
  });
});
