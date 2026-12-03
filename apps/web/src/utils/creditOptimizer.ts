// Credit Score Optimizer engine — pure functions, no React.
//
// Simulates month-by-month paydown of revolving accounts (credit cards, lines of
// credit) and installment loans, allocating a monthly budget so that the
// utilization factors that drive TransUnion CreditVision-style scores improve as
// efficiently as possible.
//
// IMPORTANT: CreditVision's formula is proprietary. The score figures produced
// here are a directional estimate based on publicly documented factors
// (per-account and overall revolving utilization, installment balance vs
// original amount, balance trend, and paying more than the minimum). They are
// not a prediction of an actual bureau score.

export type AccountKind = "credit-card" | "line-of-credit" | "loan";

export interface CreditAccount {
  id: string;
  name: string;
  kind: AccountKind;
  /** Credit limit for revolving accounts; original amount borrowed for loans */
  limit: number;
  balance: number;
  /** Annual percentage rate, e.g. 19.99 */
  apr: number;
  minPayment: number;
  /** Day of month the statement closes (1–31). Balance on this date is what gets reported. */
  statementDay: number;
  /** New purchases/draws expected each month (revolving only) */
  monthlySpend: number;
  /** Id of the Debt record this was imported from, if any */
  sourceDebtId?: string;
}

export type Strategy = "score" | "balanced" | "avalanche" | "minimums";

/** One-off or recurring targeted paydown: lower selected accounts by $ or % of limit */
export interface Adjustment {
  id: string;
  accountIds: string[];
  mode: "amount" | "percent";
  /** Dollars (amount mode) or percentage points of each account's limit (percent mode) */
  value: number;
  /** 1-based month in which it applies */
  startMonth: number;
  /** If true, repeats every month from startMonth */
  recurring: boolean;
}

export interface OptimizerSettings {
  /** Total available each month for ALL debt payments, including minimums */
  monthlyBudget: number;
  strategy: Strategy;
  /** Projection length in months (3–18, multiples of 3) */
  months: number;
  /** Optional current CreditVision score used as the projection baseline */
  currentScore: number;
  /** Simulation start (first statement month). Defaults to next month. */
  startDate?: Date;
}

export interface AccountMonth {
  id: string;
  name: string;
  kind: AccountKind;
  startBalance: number;
  interest: number;
  newSpend: number;
  minimumPaid: number;
  extraPaid: number;
  totalPaid: number;
  endBalance: number;
  /** Utilization (revolving) or balance/original (loan) at statement date, 0–1+ */
  utilization: number;
  /** ISO date to pay by (2 days before statement) */
  payBy: string;
}

export interface MonthResult {
  month: number;
  label: string; // YYYY-MM
  accounts: AccountMonth[];
  totalPaid: number;
  totalInterest: number;
  revolvingBalance: number;
  revolvingLimit: number;
  overallUtilization: number;
  maxCardUtilization: number;
  totalDebt: number;
  estimatedScore: number;
  unspentBudget: number;
  shortfall: number; // budget below required minimums
}

export interface SimulationResult {
  strategy: Strategy;
  months: MonthResult[];
  startUtilization: number;
  startScore: number;
  totalInterest: number;
  totalPaid: number;
  endScore: number;
  endUtilization: number;
  endDebt: number;
  warnings: string[];
}

// ── Utilization scoring model ───────────────────────────────────────────────

/** Overall revolving utilization thresholds (upper bounds) and penalty points */
const OVERALL_BANDS: { max: number; penalty: number }[] = [
  { max: 0.0001, penalty: 3 },   // exactly 0% reports slightly worse than 1–9%
  { max: 0.0999, penalty: 0 },
  { max: 0.2999, penalty: 18 },
  { max: 0.4999, penalty: 40 },
  { max: 0.7499, penalty: 62 },
  { max: 0.8999, penalty: 80 },
  { max: Infinity, penalty: 100 },
];

/** Per-account revolving utilization penalty (applied to each card, worst weighs most) */
const CARD_BANDS: { max: number; penalty: number }[] = [
  { max: 0.0999, penalty: 0 },
  { max: 0.2999, penalty: 4 },
  { max: 0.4999, penalty: 9 },
  { max: 0.7499, penalty: 15 },
  { max: 0.8999, penalty: 22 },
  { max: Infinity, penalty: 30 },
];

/** Thresholds a card/aggregate can be pushed under, highest first */
export const UTIL_THRESHOLDS = [0.9, 0.75, 0.5, 0.3, 0.1];

/** Points of estimated score per penalty point */
const POINTS_PER_PENALTY = 0.8;

export const isRevolving = (k: AccountKind) => k === "credit-card" || k === "line-of-credit";

function band(bands: { max: number; penalty: number }[], u: number): number {
  for (const b of bands) if (u <= b.max) return b.penalty;
  return bands[bands.length - 1].penalty;
}

interface BalanceView { kind: AccountKind; limit: number; balance: number; }

/** Utilization penalty for a set of balances. Lower is better. */
export function utilizationPenalty(accts: BalanceView[]): number {
  const rev = accts.filter((a) => isRevolving(a.kind) && a.limit > 0);
  let penalty = 0;
  if (rev.length) {
    const bal = rev.reduce((s, a) => s + Math.max(0, a.balance), 0);
    const lim = rev.reduce((s, a) => s + a.limit, 0);
    penalty += band(OVERALL_BANDS, lim > 0 ? bal / lim : 0);
    const cardPens = rev.map((a) => band(CARD_BANDS, Math.max(0, a.balance) / a.limit)).sort((a, b) => b - a);
    // Worst card counts fully, others decay — mirrors "max utilization" + "count of high-util trades"
    cardPens.forEach((p, i) => { penalty += p * (i === 0 ? 1 : 0.5 / i); });
    // Number of revolving accounts carrying a balance
    const withBal = rev.filter((a) => a.balance > 0.5).length;
    penalty += Math.max(0, withBal - 2) * 1.5;
  }
  const loans = accts.filter((a) => a.kind === "loan" && a.limit > 0);
  if (loans.length) {
    const bal = loans.reduce((s, a) => s + Math.max(0, a.balance), 0);
    const orig = loans.reduce((s, a) => s + a.limit, 0);
    const r = orig > 0 ? bal / orig : 0;
    penalty += r > 0.9 ? 8 : r > 0.65 ? 5 : r > 0.3 ? 2 : 0;
  }
  return penalty;
}

export function overallUtilization(accts: BalanceView[]): number {
  const rev = accts.filter((a) => isRevolving(a.kind) && a.limit > 0);
  const lim = rev.reduce((s, a) => s + a.limit, 0);
  return lim > 0 ? rev.reduce((s, a) => s + Math.max(0, a.balance), 0) / lim : 0;
}

// ── Allocation ───────────────────────────────────────────────────────────────

interface Working extends CreditAccount { paidThisMonth: number; }

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Pay up to `amount` toward an account; returns amount actually applied */
function pay(a: Working, amount: number): number {
  const applied = Math.max(0, Math.min(amount, a.balance));
  a.balance = round2(a.balance - applied);
  a.paidThisMonth = round2(a.paidThisMonth + applied);
  return applied;
}

/** Highest APR first, then smallest balance */
function avalancheOrder(accts: Working[]): Working[] {
  return accts.filter((a) => a.balance > 0).sort((a, b) => b.apr - a.apr || a.balance - b.balance);
}

function allocateAvalanche(accts: Working[], budget: number): number {
  let left = budget;
  for (const a of avalancheOrder(accts)) {
    if (left <= 0) break;
    left -= pay(a, left);
  }
  return left;
}

/**
 * Greedy threshold allocator: repeatedly picks the payment that buys the most
 * estimated-score improvement per dollar — pushing an individual card below its
 * next utilization band, or pushing overall utilization below its next band.
 * `floorUtil` stops paying a card once it reaches that utilization (balanced mode).
 */
function allocateScore(accts: Working[], budget: number, floorUtil = 0.09): number {
  let left = budget;
  const rev = () => accts.filter((a) => isRevolving(a.kind) && a.limit > 0);
  for (let guard = 0; guard < 200 && left > 0.005; guard++) {
    const base = utilizationPenalty(accts);
    let best: { acct: Working; cost: number; ratio: number } | null = null;

    const consider = (acct: Working, targetBal: number) => {
      const floorBal = floorUtil * acct.limit;
      const target = Math.max(targetBal, Math.min(floorBal, acct.balance));
      const cost = round2(acct.balance - target);
      if (cost <= 0.005) return;
      const saved = acct.balance;
      acct.balance = target;
      const gain = base - utilizationPenalty(accts);
      acct.balance = saved;
      if (gain <= 0) return;
      // Tie-break toward higher APR so score-equal choices also save interest
      const ratio = gain / cost + acct.apr * 1e-7;
      if (!best || ratio > best.ratio) best = { acct, cost, ratio };
    };

    const revAccts = rev();
    const totalLim = revAccts.reduce((s, a) => s + a.limit, 0);
    const totalBal = revAccts.reduce((s, a) => s + a.balance, 0);
    for (const a of revAccts) {
      if (a.balance <= 0) continue;
      const u = a.balance / a.limit;
      for (const t of UTIL_THRESHOLDS) {
        if (u >= t) consider(a, Math.floor(t * a.limit - 1));
      }
      // Overall-band candidates achievable through this one account
      const ou = totalLim > 0 ? totalBal / totalLim : 0;
      for (const t of UTIL_THRESHOLDS) {
        if (ou >= t) {
          const needed = totalBal - (t * totalLim - 1);
          if (needed > 0 && needed <= a.balance) consider(a, a.balance - needed);
        }
      }
    }

    if (!best) break;
    const chosen: { acct: Working; cost: number } = best;
    if (chosen.cost <= left) {
      left -= pay(chosen.acct, chosen.cost);
    } else {
      // Can't fully reach the band this month — make progress toward it (trend counts)
      left -= pay(chosen.acct, left);
    }
  }
  return left;
}

// ── Score estimate ─────────────────────────────────────────────────────────

function clampScore(n: number) { return Math.max(300, Math.min(900, Math.round(n))); }

// ── Simulation ─────────────────────────────────────────────────────────────

function monthDate(start: Date, offset: number, day: number): Date {
  const y = start.getFullYear();
  const m = start.getMonth() + offset;
  const last = new Date(y, m + 1, 0).getDate();
  return new Date(y, m, Math.min(Math.max(1, day), last));
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function adjustmentAmount(adj: Adjustment, acct: CreditAccount): number {
  return adj.mode === "amount" ? adj.value : (adj.value / 100) * acct.limit;
}

export function simulate(
  accounts: CreditAccount[],
  settings: OptimizerSettings,
  adjustments: Adjustment[] = [],
): SimulationResult {
  const months = Math.max(1, Math.min(18, Math.round(settings.months)));
  const start = settings.startDate ?? (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 1); })();
  const warnings: string[] = [];
  const work: Working[] = accounts.map((a) => ({ ...a, balance: Math.max(0, a.balance), paidThisMonth: 0 }));

  const startPenalty = utilizationPenalty(work);
  const startUtil = overallUtilization(work);
  const startScore = settings.currentScore;

  const results: MonthResult[] = [];
  let prevRevBal = work.filter((a) => isRevolving(a.kind)).reduce((s, a) => s + a.balance, 0);
  let declineStreak = 0;
  let aboveMinStreak = 0;
  let totalInterest = 0;
  let totalPaid = 0;

  for (let m = 1; m <= months; m++) {
    const startBal = new Map(work.map((a) => [a.id, a.balance]));
    const interest = new Map<string, number>();
    const spend = new Map<string, number>();

    // 1. Interest accrues and new purchases post during the cycle
    for (const a of work) {
      a.paidThisMonth = 0;
      const i = a.balance > 0 ? round2((a.balance * a.apr) / 100 / 12) : 0;
      const s = isRevolving(a.kind) ? Math.max(0, a.monthlySpend) : 0;
      a.balance = round2(a.balance + i + s);
      interest.set(a.id, i);
      spend.set(a.id, s);
    }

    let budget = Math.max(0, settings.monthlyBudget);

    // 2. Minimum payments always come first (missing one hurts far more than utilization helps)
    const minPaid = new Map<string, number>();
    let shortfall = 0;
    for (const a of work) {
      const due = Math.min(a.minPayment, a.balance);
      const paid = pay(a, Math.min(due, budget));
      budget -= paid;
      minPaid.set(a.id, paid);
      if (paid < due - 0.005) shortfall += due - paid;
    }

    if (settings.strategy !== "minimums") {
      // 3. User-defined targeted reductions
      for (const adj of adjustments) {
        const applies = adj.recurring ? m >= adj.startMonth : m === adj.startMonth;
        if (!applies) continue;
        for (const id of adj.accountIds) {
          const a = work.find((w) => w.id === id);
          if (!a || budget <= 0) continue;
          budget -= pay(a, Math.min(budget, adjustmentAmount(adj, a)));
        }
      }

      // 4. Remaining budget by strategy
      if (settings.strategy === "score") {
        budget = allocateScore(work, budget, 0.09);
        budget = allocateAvalanche(work, budget);
      } else if (settings.strategy === "balanced") {
        budget = allocateScore(work, budget, 0.29);
        budget = allocateAvalanche(work, budget);
      } else {
        budget = allocateAvalanche(work, budget);
      }
    }

    // 5. Statement closes — record what gets reported
    const rev = work.filter((a) => isRevolving(a.kind) && a.limit > 0);
    const revBal = rev.reduce((s, a) => s + a.balance, 0);
    const revLim = rev.reduce((s, a) => s + a.limit, 0);
    const util = revLim > 0 ? revBal / revLim : 0;
    const maxCard = rev.reduce((mx, a) => Math.max(mx, a.balance / a.limit), 0);

    declineStreak = revBal < prevRevBal - 1 ? declineStreak + 1 : revBal > prevRevBal + 1 ? 0 : declineStreak;
    prevRevBal = revBal;
    const paidAboveMin = work.some((a) => a.paidThisMonth > (minPaid.get(a.id) ?? 0) + 0.5);
    aboveMinStreak = paidAboveMin ? aboveMinStreak + 1 : 0;

    const penaltyGain = startPenalty - utilizationPenalty(work);
    const trendBonus = Math.min(6, declineStreak * 0.75) + Math.min(3, aboveMinStreak * 0.4);
    const shortfallHit = shortfall > 0 ? -60 : 0;
    const estimatedScore = clampScore(startScore + penaltyGain * POINTS_PER_PENALTY + trendBonus + shortfallHit);

    const accountsOut: AccountMonth[] = work.map((a) => {
      const stmt = monthDate(start, m - 1, a.statementDay);
      const payBy = new Date(stmt); payBy.setDate(payBy.getDate() - 2);
      const mp = minPaid.get(a.id) ?? 0;
      return {
        id: a.id,
        name: a.name,
        kind: a.kind,
        startBalance: startBal.get(a.id) ?? 0,
        interest: interest.get(a.id) ?? 0,
        newSpend: spend.get(a.id) ?? 0,
        minimumPaid: mp,
        extraPaid: round2(a.paidThisMonth - mp),
        totalPaid: a.paidThisMonth,
        endBalance: a.balance,
        utilization: a.limit > 0 ? a.balance / a.limit : 0,
        payBy: iso(payBy),
      };
    });

    const monthPaid = round2(accountsOut.reduce((s, a) => s + a.totalPaid, 0));
    const monthInterest = round2(accountsOut.reduce((s, a) => s + a.interest, 0));
    totalPaid += monthPaid;
    totalInterest += monthInterest;

    const labelDate = monthDate(start, m - 1, 1);
    results.push({
      month: m,
      label: `${labelDate.getFullYear()}-${String(labelDate.getMonth() + 1).padStart(2, "0")}`,
      accounts: accountsOut,
      totalPaid: monthPaid,
      totalInterest: monthInterest,
      revolvingBalance: round2(revBal),
      revolvingLimit: revLim,
      overallUtilization: util,
      maxCardUtilization: maxCard,
      totalDebt: round2(work.reduce((s, a) => s + a.balance, 0)),
      estimatedScore,
      unspentBudget: round2(Math.max(0, budget)),
      shortfall: round2(shortfall),
    });
  }

  if (results.some((r) => r.shortfall > 0)) {
    warnings.push("Your monthly budget doesn't cover all minimum payments. A missed payment hurts your score far more than high utilization — raise the budget first.");
  }
  const growing = work.filter((a) => isRevolving(a.kind) && a.limit > 0 && a.balance > (accounts.find((x) => x.id === a.id)?.balance ?? 0) + 1);
  if (growing.length) {
    warnings.push(`Balance grows over the projection on: ${growing.map((a) => a.name).join(", ")}. New monthly spending exceeds what's being paid.`);
  }

  const last = results[results.length - 1];
  return {
    strategy: settings.strategy,
    months: results,
    startUtilization: startUtil,
    startScore,
    totalInterest: round2(totalInterest),
    totalPaid: round2(totalPaid),
    endScore: last?.estimatedScore ?? startScore,
    endUtilization: last?.overallUtilization ?? startUtil,
    endDebt: last?.totalDebt ?? 0,
    warnings,
  };
}

/** Sum of minimum payments — the floor for a workable budget */
export function totalMinimums(accounts: CreditAccount[]): number {
  return round2(accounts.reduce((s, a) => s + Math.min(a.minPayment, a.balance), 0));
}

/** Dollars needed today to bring every revolving account (and the total) under `target` */
export function paydownToTarget(accounts: CreditAccount[], target: number): number {
  return round2(
    accounts
      .filter((a) => isRevolving(a.kind) && a.limit > 0)
      .reduce((s, a) => s + Math.max(0, a.balance - target * a.limit), 0),
  );
}

/** Build a CSV of the monthly plan */
export function planToCsv(result: SimulationResult): string {
  const rows = [[
    "Month", "Account", "Type", "Pay by", "Start balance", "Interest", "New spend",
    "Minimum paid", "Extra paid", "Total paid", "End balance", "Utilization %",
    "Overall utilization %", "Estimated score",
  ]];
  for (const m of result.months) {
    for (const a of m.accounts) {
      rows.push([
        m.label, a.name, a.kind, a.payBy,
        a.startBalance.toFixed(2), a.interest.toFixed(2), a.newSpend.toFixed(2),
        a.minimumPaid.toFixed(2), a.extraPaid.toFixed(2), a.totalPaid.toFixed(2),
        a.endBalance.toFixed(2), (a.utilization * 100).toFixed(1),
        (m.overallUtilization * 100).toFixed(1), String(m.estimatedScore),
      ]);
    }
  }
  return rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",")).join("\n");
}
