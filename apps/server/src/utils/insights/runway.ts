// Emergency runway: how long savings last if income stopped today.
// Four cases: current spending or essentials only, each with or without EI.
//
// EI regular benefits (2024): 55% of average insurable weekly earnings, capped
// at $668/week (55% of $63,200 ÷ 52), after a one-week waiting period, for 14
// to 45 weeks depending on hours worked and the regional unemployment rate.
// Benefits are taxable; the amounts here are before tax.
import { EI } from "../payroll";

export const EI_REPLACEMENT = 0.55;
export const EI_MAX_WEEKLY = 668;
const WEEKS_PER_MONTH = 52 / 12;

export interface RunwayInput {
  savings: number;            // money you could use: cash, plus TFSA if chosen
  monthlySpending: number;    // everything except money moved to savings
  monthlyEssentials: number;  // home, living, work and debt payments only
  grossAnnual: number;        // employment income before tax, for the EI estimate
  eiWeeks: number;            // weeks of EI you'd qualify for (14–45)
  horizonMonths?: number;
}

export interface RunwayCase { label: string; months: number | null; withEi: boolean; essentialsOnly: boolean; }
export interface RunwayResult {
  eiWeekly: number;
  eiMonthly: number;
  eiMonths: number;
  cases: RunwayCase[];           // months is null when savings outlast the horizon
  timeline: { month: number; spending: number; spendingEi: number; essentials: number; essentialsEi: number }[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function eiWeeklyBenefit(grossAnnual: number): number {
  const insurableWeekly = Math.min(grossAnnual, EI.maxInsurable) / 52;
  return Math.min(EI_REPLACEMENT * insurableWeekly, EI_MAX_WEEKLY);
}

/** Months until the balance runs out, to the tenth; null if it lasts past the horizon. */
function project(savings: number, outflow: number, eiMonthly: number, eiMonths: number, horizon: number) {
  const balances: number[] = [];
  let bal = savings;
  let runOut: number | null = null;
  // One-week waiting period: the first month gets 3.33 weeks of EI, not 4.33.
  const waitShare = (WEEKS_PER_MONTH - 1) / WEEKS_PER_MONTH;
  for (let m = 1; m <= horizon; m++) {
    const ei = m <= Math.ceil(eiMonths) ? eiMonthly * (m === 1 ? waitShare : 1) * Math.min(1, eiMonths - (m - 1)) : 0;
    const net = outflow - ei;
    if (runOut === null && net > 0 && bal - net < 0) runOut = round2(m - 1 + bal / net);
    bal -= net;
    balances.push(round2(bal));
  }
  return { balances, runOut };
}

export function buildRunway({ savings, monthlySpending, monthlyEssentials, grossAnnual, eiWeeks, horizonMonths = 36 }: RunwayInput): RunwayResult {
  const eiWeekly = grossAnnual > 0 ? eiWeeklyBenefit(grossAnnual) : 0;
  const eiMonthly = eiWeekly * WEEKS_PER_MONTH;
  const eiMonths = eiWeeks / WEEKS_PER_MONTH;
  const s = Math.max(0, savings);

  const runs = {
    spending: project(s, monthlySpending, 0, 0, horizonMonths),
    spendingEi: project(s, monthlySpending, eiMonthly, eiMonths, horizonMonths),
    essentials: project(s, monthlyEssentials, 0, 0, horizonMonths),
    essentialsEi: project(s, monthlyEssentials, eiMonthly, eiMonths, horizonMonths),
  };
  const already = (r: { runOut: number | null }) => (s <= 0 ? 0 : r.runOut);

  return {
    eiWeekly: round2(eiWeekly),
    eiMonthly: round2(eiMonthly),
    eiMonths: round2(eiMonths),
    cases: [
      { label: "Current spending", months: already(runs.spending), withEi: false, essentialsOnly: false },
      { label: "Current spending + EI", months: already(runs.spendingEi), withEi: true, essentialsOnly: false },
      { label: "Essentials only", months: already(runs.essentials), withEi: false, essentialsOnly: true },
      { label: "Essentials only + EI", months: already(runs.essentialsEi), withEi: true, essentialsOnly: true },
    ],
    timeline: Array.from({ length: horizonMonths + 1 }, (_, i) => ({
      month: i,
      spending: i === 0 ? s : runs.spending.balances[i - 1],
      spendingEi: i === 0 ? s : runs.spendingEi.balances[i - 1],
      essentials: i === 0 ? s : runs.essentials.balances[i - 1],
      essentialsEi: i === 0 ? s : runs.essentialsEi.balances[i - 1],
    })),
  };
}
