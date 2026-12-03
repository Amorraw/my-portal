// Avalanche vs snowball, month by month, for an animated "payoff race". Reuses
// the existing simulations in debtOptimizer.ts so the race and the Debt Payoff
// Plan page can never disagree.
import { calculateAvalancheStrategy, calculateSnowballStrategy, type DebtForCalculation, type PayoffPlan } from "../debtOptimizer";

export interface RaceDebt { id: string; name: string; rate: number; balance: number; minimum: number; }
export interface RaceFrame { month: number; balances: Record<string, number>; interestPaid: number; }
export interface RaceLane {
  strategy: "avalanche" | "snowball";
  months: number;
  totalInterest: number;
  order: string[];                    // debt ids in the order the strategy targets them
  payoffMonth: Record<string, number>; // debt id → month its balance reaches 0
  frames: RaceFrame[];                // month 0 (today) to the month the last debt is cleared
}
export interface DebtRace {
  debts: RaceDebt[];
  extraPayment: number;
  avalanche: RaceLane;
  snowball: RaceLane;
  winner: "avalanche" | "snowball" | "tie";
  interestSaved: number;  // by the winner, vs the other
  monthsSaved: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function toLane(strategy: "avalanche" | "snowball", plan: PayoffPlan, debts: RaceDebt[]): RaceLane {
  const start: RaceFrame = { month: 0, balances: Object.fromEntries(debts.map(d => [d.id, d.balance])), interestPaid: 0 };
  const frames: RaceFrame[] = [start];
  const payoffMonth: Record<string, number> = {};
  for (const m of plan.monthlyBreakdown) {
    const balances: Record<string, number> = {};
    for (const p of m.payments) {
      balances[p.debtId] = round2(p.balance);
      if (p.balance <= 0 && payoffMonth[p.debtId] === undefined) payoffMonth[p.debtId] = m.month;
    }
    // A debt already cleared is no longer listed in later months.
    for (const d of debts) if (balances[d.id] === undefined) balances[d.id] = 0;
    frames.push({ month: m.month, balances, interestPaid: round2(m.totalInterest) });
  }
  // The simulation stops before recording the month the last debt is cleared;
  // add that final all-zero frame so the race ends at the finish line.
  frames.push({ month: plan.payoffMonths, balances: Object.fromEntries(debts.map(d => [d.id, 0])), interestPaid: plan.totalInterest });
  for (const d of debts) if (payoffMonth[d.id] === undefined) payoffMonth[d.id] = plan.payoffMonths;
  return {
    strategy,
    months: plan.payoffMonths,
    totalInterest: plan.totalInterest,
    order: plan.priorityOrder.map(p => p.debtId),
    payoffMonth,
    frames,
  };
}

export function buildDebtRace(input: DebtForCalculation[], extraPayment: number): DebtRace {
  const open = input.filter(d => d.currentBalance > 0);
  const debts: RaceDebt[] = open.map((d, i) => ({
    id: d._id?.toString() || `debt-${i}`,
    name: d.name,
    rate: d.interestRate,
    balance: round2(d.currentBalance),
    minimum: d.minimumPayment,
  }));
  const avalanche = toLane("avalanche", calculateAvalancheStrategy(open, extraPayment), debts);
  const snowball = toLane("snowball", calculateSnowballStrategy(open, extraPayment), debts);
  const diff = round2(snowball.totalInterest - avalanche.totalInterest);
  const winner = Math.abs(diff) < 1 && avalanche.months === snowball.months ? "tie" : diff >= 0 ? "avalanche" : "snowball";
  return {
    debts,
    extraPayment,
    avalanche,
    snowball,
    winner,
    interestSaved: Math.abs(diff),
    monthsSaved: Math.abs(snowball.months - avalanche.months),
  };
}
