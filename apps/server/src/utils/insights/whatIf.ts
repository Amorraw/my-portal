// What-if sandbox: compares a baseline household with a changed one (a raise,
// a move to another province, a new child, a bigger RRSP contribution, a
// spending change). Uses the same payroll maths as the paycheck calculator and
// the CRA's current Canada Child Benefit table.
import { computePaycheck } from "../payroll";
import { calcCcb } from "../ccb";
import { PROVINCE_NAMES } from "../taxPlanner";

export interface Household {
  grossAnnual: number;
  province: string;
  childAges: number[];
  rrspAnnual: number;
  monthlySpending: number;
}

export interface HouseholdResult {
  grossAnnual: number;
  incomeTax: number;      // federal + provincial
  cppEi: number;          // CPP/QPP + EI/QPIP
  rrsp: number;
  takeHome: number;       // after tax, CPP/EI and the RRSP contribution
  ccb: number;            // Canada Child Benefit, tax-free
  spending: number;
  surplus: number;        // take-home + CCB − spending (per year)
  saved: number;          // surplus (if positive) + RRSP: money set aside per year
  marginalRate: number;   // %
  tenYearSavings: number; // `saved` invested each year at 5%
}

export interface WhatIfResult {
  baseline: HouseholdResult;
  scenario: HouseholdResult;
  delta: Record<keyof Omit<HouseholdResult, "marginalRate">, number> & { marginalRate: number };
  projection: { year: number; baseline: number; scenario: number }[];
}

const GROWTH = 0.05;
const round2 = (n: number) => Math.round(n * 100) / 100;

function grow(perYear: number, years: number): number[] {
  const out = [0];
  let bal = 0;
  for (let y = 1; y <= years; y++) { bal = bal * (1 + GROWTH) + perYear; out.push(round2(bal)); }
  return out;
}

export function evaluate(h: Household): HouseholdResult {
  if (!PROVINCE_NAMES[h.province]) throw new Error(`Unknown province code: ${h.province}`);
  const gross = Math.max(0, h.grossAnnual);
  const rrsp = Math.max(0, Math.min(h.rrspAnnual, gross));
  const p = computePaycheck({ grossAnnual: gross, province: h.province, rrspContribution: rrsp });
  // Family net income for the CCB: employment income less the RRSP deduction (one earner).
  const ccb = calcCcb(gross - rrsp, h.childAges).annual;
  const spending = Math.max(0, h.monthlySpending) * 12;
  const surplus = p.netAnnual + ccb - spending;
  const saved = Math.max(0, surplus) + rrsp;
  return {
    grossAnnual: round2(gross),
    incomeTax: round2(p.fedTax + p.provTax),
    cppEi: round2(p.totalCPP + p.totalEI),
    rrsp: round2(rrsp),
    takeHome: round2(p.netAnnual),
    ccb: round2(ccb),
    spending: round2(spending),
    surplus: round2(surplus),
    saved: round2(saved),
    marginalRate: round2((p.marginalFed + p.marginalProv) * 100),
    tenYearSavings: grow(round2(saved), 10)[10],
  };
}

export function compareWhatIf(baseline: Household, scenario: Household): WhatIfResult {
  const b = evaluate(baseline), s = evaluate(scenario);
  const keys = Object.keys(b) as (keyof HouseholdResult)[];
  const delta = Object.fromEntries(keys.map(k => [k, round2(s[k] - b[k])])) as WhatIfResult["delta"];
  const gb = grow(b.saved, 10), gs = grow(s.saved, 10);
  return { baseline: b, scenario: s, delta, projection: gb.map((v, year) => ({ year, baseline: v, scenario: gs[year] })) };
}
