// Canadian payroll maths (2024): CPP/QPP, EI/QPIP, and federal + provincial
// income tax on employment income. Shared by the paycheck calculator
// (routes/income.ts) and the analytics features (money flow, tax staircase,
// what-if sandbox) so every page computes take-home pay the same way.
import { FEDERAL_BRACKETS_2024, PROVINCIAL_BRACKETS_2024 } from "./taxPlanner";

// ── 2024 federal payroll constants ──────────────────────────────────────────
// baseRate: the part of the employee rate that earns a tax credit; the rest
// (1 percentage point, the "enhanced" CPP/QPP) is deducted from income.
export const CPP = { employeeRate: 0.0595, baseRate: 0.0495, selfRate: 0.119, exemption: 3500, ympe: 68500, yampe: 73200, cpp2Rate: 0.04, maxEmployee: 3867.50, maxCpp2: 188 };
export const QPP = { employeeRate: 0.0640, baseRate: 0.0540, selfRate: 0.128,  exemption: 3500, ympe: 68500, yampe: 73200, qpp2Rate: 0.04, maxEmployee: 4160, maxQpp2: 188 };
export const EI  = { employeeRate: 0.0166, quebecRate: 0.0132, maxInsurable: 63200, maxPremium: 1049.12 };
export const QPIP = { employeeRate: 0.00494, maxInsurable: 94000 };

// Brackets come from taxPlanner's tables (the single source of truth), turned
// from { limit, rate% } into the { min, max, rate } shape applyBrackets uses.
export type Bracket = { min: number; max: number; rate: number };
function toBrackets(table: Array<{ limit: number; rate: number }>): Bracket[] {
  return table.map((b, i) => ({ min: i === 0 ? 0 : table[i - 1].limit, max: b.limit, rate: b.rate / 100 }));
}

export const FEDERAL_BRACKETS = toBrackets(FEDERAL_BRACKETS_2024);
export const FEDERAL_BPA = 15705;

// ── Provincial BPA (2024) + brackets ────────────────────────────────────────
const PROV_EXTRAS: Record<string, { bpa: number; surtax?: any; abatement?: number }> = {
  AB: { bpa: 21003 },
  BC: { bpa: 11981 },
  MB: { bpa: 15780 },
  NB: { bpa: 12458 },
  NL: { bpa: 10818 },
  NS: { bpa:  8481 },
  NT: { bpa: 16593 },
  NU: { bpa: 17925 },
  ON: { bpa: 11865, surtax: { t1: 5315, r1: .20, t2: 6802, r2: .36 } },
  PE: { bpa: 12000 },
  QC: { bpa: 17183, abatement: 0.165 },
  SK: { bpa: 17661 },
  YT: { bpa: 15705 },
};
export const PROV: Record<string, { bpa: number; brackets: Bracket[]; surtax?: any; abatement?: number }> =
  Object.fromEntries(Object.entries(PROV_EXTRAS).map(([code, extras]) =>
    [code, { ...extras, brackets: toBrackets(PROVINCIAL_BRACKETS_2024[code]) }]));

export function applyBrackets(income: number, brackets: { min: number; max: number; rate: number }[]): number {
  let tax = 0;
  for (const b of brackets) {
    if (income <= b.min) break;
    tax += (Math.min(income, b.max) - b.min) * b.rate;
  }
  return tax;
}

// Canada Employment Amount (2024): a federal credit for employees, not the self-employed.
export const CANADA_EMPLOYMENT_AMOUNT = 1433;

/**
 * `cpp` and `ei` here are the CREDITABLE amounts: the base portion of CPP/QPP
 * and all of EI/QPIP. The enhanced CPP portion and CPP2 are deductions from
 * income instead (see computePaycheck), so they must not be credited as well.
 */
export function calcFederal(taxableIncome: number, cpp: number, ei: number, isQC: boolean, employmentAmount = 0): number {
  const gross = applyBrackets(taxableIncome, FEDERAL_BRACKETS);
  const credits = (FEDERAL_BPA + cpp + ei + employmentAmount) * 0.15;
  const base = Math.max(0, gross - credits);
  return isQC ? base * (1 - 0.165) : base; // Quebec 16.5% abatement
}

export function calcProvincial(taxableIncome: number, province: string, cpp: number, ei: number): number {
  const p = PROV[province] ?? PROV.ON;
  const gross = applyBrackets(taxableIncome, p.brackets);
  const baseRate = p.brackets[0].rate;
  const credits = (p.bpa + cpp + ei) * baseRate;
  let tax = Math.max(0, gross - credits);
  if (p.surtax) {
    const s = p.surtax;
    tax += Math.max(0, tax - s.t1) * s.r1 + Math.max(0, tax - s.t2) * s.r2;
  }
  return tax;
}

export interface PaycheckInput {
  grossAnnual: number;
  province?: string;
  payFrequency?: number;
  isSelfEmployed?: boolean;
  rrspContribution?: number;
  pensionContribution?: number;
  unionDues?: number;
}

// Net pay after CPP/QPP, EI/QPIP, and federal + provincial income tax.
export function computePaycheck(input: PaycheckInput) {
  const {
    grossAnnual, province = "ON", payFrequency = 26,
    isSelfEmployed = false, rrspContribution = 0,
    pensionContribution = 0, unionDues = 0,
  } = input;

  const gross = Number(grossAnnual);
  const isQC = province === "QC";
  const extraDeductions = Number(rrspContribution) + Number(pensionContribution) + Number(unionDues);

  // CPP / QPP
  const plan = isQC ? QPP : CPP;
  const cppable = Math.max(0, Math.min(gross, plan.ympe) - plan.exemption);
  const rate = isSelfEmployed ? plan.selfRate : plan.employeeRate;
  const maxMain = isSelfEmployed ? plan.maxEmployee * 2 : plan.maxEmployee;
  const cpp = Math.min(cppable * rate, maxMain);
  const cpp2 = Math.max(0, Math.min(gross, plan.yampe) - plan.ympe) * (isQC ? QPP.qpp2Rate : CPP.cpp2Rate);
  const totalCPP = cpp + cpp2;

  // EI / QPIP
  const eiRate = isQC ? EI.quebecRate : EI.employeeRate;
  const ei = Math.min(gross, EI.maxInsurable) * eiRate;
  const qpip = isQC ? Math.min(gross, QPIP.maxInsurable) * QPIP.employeeRate : 0;
  const totalEI = ei + qpip;

  // Taxes. CRA treatment of contributions (T4127):
  //  - base CPP/QPP (4.95% of the 5.95%, or 5.4% of QPP's 6.4%) and all of
  //    EI/QPIP earn a non-refundable CREDIT;
  //  - enhanced CPP/QPP (the extra 1%) and CPP2/QPP2 are DEDUCTED from income;
  //  - a self-employed person also deducts the employer half of the base.
  // Deducting everything and crediting everything too would count it twice.
  const employeeShare = isSelfEmployed ? cpp / 2 : cpp;
  const baseCredit = employeeShare * (plan.baseRate / plan.employeeRate);
  const cppDeduction = (cpp - baseCredit) + cpp2; // enhanced part (+ employer half if self-employed) + CPP2
  const taxable = Math.max(0, gross - cppDeduction - extraDeductions);
  const employmentAmount = isSelfEmployed ? 0 : Math.min(CANADA_EMPLOYMENT_AMOUNT, gross);
  const fedTax = calcFederal(taxable, baseCredit, totalEI, isQC, employmentAmount);
  const provTax = calcProvincial(taxable, province, baseCredit, totalEI);

  const totalDeductions = totalCPP + totalEI + fedTax + provTax + extraDeductions;
  const netAnnual = gross - totalDeductions;
  const periods = Number(payFrequency);
  const effectiveRate = gross > 0 ? (fedTax + provTax) / gross : 0;

  // Find marginal federal bracket
  const marginalFed = FEDERAL_BRACKETS.find(b => taxable > b.min && taxable <= b.max)?.rate ?? FEDERAL_BRACKETS[FEDERAL_BRACKETS.length - 1].rate;
  const prov = PROV[province] ?? PROV.ON;
  const marginalProv = prov.brackets.find(b => taxable > b.min && taxable <= b.max)?.rate ?? prov.brackets[prov.brackets.length - 1].rate;

  const periodLabel = periods === 52 ? "Weekly" : periods === 26 ? "Biweekly" : periods === 24 ? "Semi-monthly" : "Monthly";

  return {
    gross, grossPeriod: gross / periods,
    cpp, cpp2, totalCPP, cppPeriod: totalCPP / periods,
    ei, qpip, totalEI, eiPeriod: totalEI / periods,
    fedTax, fedPeriod: fedTax / periods,
    provTax, provPeriod: provTax / periods,
    extraDeductions, extraPeriod: extraDeductions / periods,
    totalDeductions, deductionsPeriod: totalDeductions / periods,
    netAnnual, netPeriod: netAnnual / periods,
    effectiveRate, marginalFed, marginalProv,
    periodLabel, periods, isQC, isSelfEmployed,
  };
}
