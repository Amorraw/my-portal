// The tax "staircase": federal + provincial bracket rates as steps, the
// average rate as a smooth curve under them, and what an RRSP deduction saves
// at a chosen income. Rates come from taxPlanner's CRA tables; tax owed comes
// from the same payroll maths as the paycheck calculator.
import { FEDERAL_BRACKETS_2024, PROVINCIAL_BRACKETS_2024 } from "../taxPlanner";
import { computePaycheck } from "../payroll";

export interface StairStep { from: number; to: number; federal: number; provincial: number; combined: number; }
export interface CurvePoint { income: number; averageRate: number; }

export interface Staircase {
  province: string;
  steps: StairStep[];       // statutory bracket rates, % (surtaxes and credits not included)
  curve: CurvePoint[];      // average income-tax rate after basic credits, %
  selected: {
    income: number;
    rrsp: number;
    tax: number;            // federal + provincial income tax
    averageRate: number;    // %
    statutoryMarginal: { federal: number; provincial: number; combined: number };
    taxAfterRrsp: number;
    rrspSaving: number;
    rrspSavingRate: number; // saving ÷ contribution, % (the effective marginal rate over that range)
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function incomeTax(income: number, province: string, rrsp = 0): number {
  if (income <= 0) return 0;
  const p = computePaycheck({ grossAnnual: income, province, rrspContribution: Math.min(rrsp, income) });
  return p.fedTax + p.provTax;
}

function rateAt(table: { limit: number; rate: number }[], income: number): number {
  return (table.find(b => income <= b.limit) ?? table[table.length - 1]).rate;
}

export function buildSteps(province: string, max: number): StairStep[] {
  const prov = PROVINCIAL_BRACKETS_2024[province];
  const cuts = [...new Set([...FEDERAL_BRACKETS_2024, ...prov].map(b => b.limit).filter(l => l < max))].sort((a, b) => a - b);
  const edges = [0, ...cuts, max];
  const steps: StairStep[] = [];
  for (let i = 0; i < edges.length - 1; i++) {
    // Sample just inside the segment so a bracket limit belongs to the step below it.
    const probe = edges[i] + 0.01;
    const federal = rateAt(FEDERAL_BRACKETS_2024, probe);
    const provincial = rateAt(prov, probe);
    steps.push({ from: edges[i], to: edges[i + 1], federal, provincial, combined: round2(federal + provincial) });
  }
  return steps;
}

export function buildStaircase(province: string, income: number, rrsp: number, max = 250000, step = 2500): Staircase {
  if (!PROVINCIAL_BRACKETS_2024[province]) throw new Error(`Unknown province code: ${province}`);
  const curve: CurvePoint[] = [];
  for (let x = step; x <= max; x += step) {
    curve.push({ income: x, averageRate: round2((incomeTax(x, province) / x) * 100) });
  }
  const contribution = Math.max(0, Math.min(rrsp, income));
  const tax = incomeTax(income, province);
  const taxAfterRrsp = incomeTax(income, province, contribution);
  const saving = tax - taxAfterRrsp;
  const federal = rateAt(FEDERAL_BRACKETS_2024, income);
  const provincial = rateAt(PROVINCIAL_BRACKETS_2024[province], income);
  return {
    province,
    steps: buildSteps(province, max),
    curve,
    selected: {
      income,
      rrsp: contribution,
      tax: round2(tax),
      averageRate: income > 0 ? round2((tax / income) * 100) : 0,
      statutoryMarginal: { federal, provincial, combined: round2(federal + provincial) },
      taxAfterRrsp: round2(taxAfterRrsp),
      rrspSaving: round2(saving),
      rrspSavingRate: contribution > 0 ? round2((saving / contribution) * 100) : 0,
    },
  };
}
