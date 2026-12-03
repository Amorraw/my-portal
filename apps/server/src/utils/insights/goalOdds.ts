// Chance of reaching each goal: a Monte Carlo of the months until its target
// date. Each simulated month:
//  - the planned contribution is made in full if that month's surplus allows,
//    partly if the surplus is smaller, not at all if there's a deficit; the
//    month's surplus is drawn at random from your own last 12 months;
//  - the balance grows at a savings-account rate, or, for investment and
//    education goals, at a market-like return with ups and downs.
// Reports the share of futures that hit the target, a p10/p50/p90 fan, and the
// smallest extra monthly amount that lifts the chance to 90%.
import { seededRandom } from "./cashFlowForecast";

export interface GoalInput {
  id: string;
  name: string;
  category: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: Date | string;
  monthlyContribution?: number | null;
}

export interface GoalOdds {
  id: string;
  name: string;
  months: number;
  contribution: number;           // planned monthly amount used
  contributionSource: "set" | "recommended";
  probability: number;            // % of futures reaching the target by the date
  medianAtTarget: number;
  p10AtTarget: number;
  p90AtTarget: number;
  extraFor90: number | null;      // extra per month for a 90% chance (0 if already there, null if > cap)
  fan: { month: number; p10: number; p50: number; p90: number }[];
  growth: "savings" | "market";
}

const SAVINGS_RATE = 0.03;                  // a typical high-interest savings account
const MARKET_RETURN = 0.06, MARKET_VOL = 0.12; // a balanced ETF portfolio, roughly
const MARKET_GOALS = new Set(["investment", "education"]);
const RUNS = 1000;
const EXTRA_STEP = 25, EXTRA_CAP = 5000;
const round2 = (n: number) => Math.round(n * 100) / 100;

export function monthsUntil(date: Date | string, now: Date): number {
  const d = new Date(date);
  return (d.getFullYear() - now.getFullYear()) * 12 + (d.getMonth() - now.getMonth());
}

function normal(rand: () => number): number {
  // Box–Muller
  const u = Math.max(rand(), 1e-12), v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function simulate(goal: GoalInput, months: number, contribution: number, surpluses: number[], seed: number, keepPaths: boolean) {
  const rand = seededRandom(seed);
  const market = MARKET_GOALS.has(goal.category);
  const finals: number[] = [];
  const byMonth: number[][] = keepPaths ? Array.from({ length: months }, () => []) : [];
  for (let r = 0; r < RUNS; r++) {
    let bal = goal.currentAmount;
    for (let m = 0; m < months; m++) {
      const rate = market ? MARKET_RETURN / 12 + (MARKET_VOL / Math.sqrt(12)) * normal(rand) : SAVINGS_RATE / 12;
      bal *= 1 + rate;
      const room = surpluses.length ? surpluses[Math.floor(rand() * surpluses.length)] : Infinity;
      bal += Math.max(0, Math.min(contribution, room));
      if (keepPaths) byMonth[m].push(bal);
    }
    finals.push(bal);
  }
  return { finals, byMonth };
}

const pct = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))))];

export function goalOdds(goal: GoalInput, surpluses: number[], now: Date, seed = 7): GoalOdds | null {
  const months = monthsUntil(goal.targetDate, now);
  if (months <= 0 || goal.targetAmount <= 0) return null;
  const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
  const set = goal.monthlyContribution && goal.monthlyContribution > 0 ? goal.monthlyContribution : null;
  const contribution = set ?? Math.ceil(remaining / months);

  const { finals, byMonth } = simulate(goal, months, contribution, surpluses, seed, true);
  const reach = (vals: number[]) => (vals.filter(v => v >= goal.targetAmount - 0.005).length / vals.length) * 100;
  const sorted = [...finals].sort((a, b) => a - b);
  const probability = round2(reach(finals));

  let extraFor90: number | null = probability >= 90 ? 0 : null;
  for (let extra = EXTRA_STEP; extraFor90 === null && extra <= EXTRA_CAP; extra += EXTRA_STEP) {
    if (reach(simulate(goal, months, contribution + extra, surpluses, seed, false).finals) >= 90) extraFor90 = extra;
  }

  // Keep the fan to ~40 points so long goals stay light.
  const stride = Math.max(1, Math.ceil(months / 40));
  const fan = byMonth
    .map((vals, i) => ({ i, vals }))
    .filter(({ i }) => i % stride === 0 || i === months - 1)
    .map(({ i, vals }) => {
      const s = [...vals].sort((a, b) => a - b);
      return { month: i + 1, p10: round2(pct(s, 10)), p50: round2(pct(s, 50)), p90: round2(pct(s, 90)) };
    });

  return {
    id: goal.id,
    name: goal.name,
    months,
    contribution,
    contributionSource: set ? "set" : "recommended",
    probability,
    medianAtTarget: round2(pct(sorted, 50)),
    p10AtTarget: round2(pct(sorted, 10)),
    p90AtTarget: round2(pct(sorted, 90)),
    extraFor90,
    fan,
    growth: MARKET_GOALS.has(goal.category) ? "market" : "savings",
  };
}
