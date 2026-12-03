// Debt payoff calculators: avalanche, snowball, hybrid, consolidation, and mortgage acceleration
import { IDebt } from "../models/Debt";

export interface DebtForCalculation {
  _id: any;
  name: string;
  type: string;
  currentBalance: number;
  interestRate: number;
  minimumPayment: number;
  [key: string]: any;
}

/**
 * Spreading a live Mongoose document with `{...doc}` does NOT copy its schema
 * fields — it copies Mongoose's internal `$__`/`_doc` structure instead, so
 * every field silently becomes `undefined` and downstream math turns to NaN.
 * Callers that build a new object from a debt (rather than reading its fields
 * directly) must normalize through this first.
 */
function toPlainDebt<T extends Record<string, any>>(d: T): T {
  return typeof (d as any)?.toObject === "function" ? (d as any).toObject() : d;
}

export interface PayoffPlan {
  strategy: string;
  totalDebt: number;
  totalInterest: number;
  payoffMonths: number;
  monthlyPayment: number;
  payoffDate: Date;
  priorityOrder: PriorityDebt[];
  monthlyBreakdown: MonthlyPayment[];
}

export interface PriorityDebt {
  debtId: string;
  debtName: string;
  currentBalance: number;
  interestRate: number;
  priority: number;
  recommendedPayment: number;
}

export interface MonthlyPayment {
  month: number;
  date: Date;
  payments: {
    debtId: string;
    debtName: string;
    principalPayment: number;
    interestPayment: number;
    balance: number;
  }[];
  totalPayment: number;
  totalInterest: number;
  remainingDebt: number;
}

// ── Payoff Strategies ────────────────────────────────────────────────────────

// Sort by highest interest rate and run payoff simulation
export function calculateAvalancheStrategy(
  debts: DebtForCalculation[],
  monthlyExtraPayment: number = 0,
  months: number = 360 // 30 years
): PayoffPlan {
  // Sort by interest rate (highest first)
  const sorted = [...debts].sort(
    (a, b) => b.interestRate - a.interestRate
  );

  return calculatePayoffPlan(
    sorted,
    monthlyExtraPayment,
    "avalanche",
    months
  );
}

// Sort by lowest balance first for quicker psychological wins
export function calculateSnowballStrategy(
  debts: DebtForCalculation[],
  monthlyExtraPayment: number = 0,
  months: number = 360
): PayoffPlan {
  // Sort by balance (lowest first)
  const sorted = [...debts].sort(
    (a, b) => a.currentBalance - b.currentBalance
  );

  return calculatePayoffPlan(
    sorted,
    monthlyExtraPayment,
    "snowball",
    months
  );
}

// Blend avalanche and snowball via a 0–100 weighting (50 = balanced)
export function calculateHybridStrategy(
  debts: DebtForCalculation[],
  monthlyExtraPayment: number = 0,
  weighting: number = 50, // 0-100
  months: number = 360
): PayoffPlan {
  // Calculate weighted score for each debt
  const maxBalance = Math.max(...debts.map((d) => d.currentBalance));
  const withScores = debts.map((debt) => {
    const plain = toPlainDebt(debt);

    // Normalize interest rate (0-5% → 0-1)
    const normalizedRate = Math.min(plain.interestRate / 5, 1);

    // Normalize balance (relative to max)
    const normalizedBalance = plain.currentBalance / maxBalance;

    // Combine normalized interest and balance scores with user-supplied weighting
    const avalancheWeight = (weighting / 100) * normalizedRate;
    const snowballWeight = ((100 - weighting) / 100) * normalizedBalance;

    return {
      ...plain,
      hybridScore: avalancheWeight + snowballWeight,
    };
  });

  // Sort by hybrid score (highest first = pay first)
  const sorted = withScores.sort((a, b) => b.hybridScore - a.hybridScore);

  return calculatePayoffPlan(
    sorted as any[],
    monthlyExtraPayment,
    `hybrid-${weighting}`,
    months
  );
}

// ── Consolidation & Mortgage ─────────────────────────────────────────────────

// Compare total interest of keeping individual debts vs a single consolidated loan
export function analyzeConsolidation(
  debts: DebtForCalculation[],
  consolidationRate: number, // Interest rate if consolidated
  consolidationFee: number = 0, // One-time fee
  monthlyExtraPayment: number = 0
): {
  currentStrategy: PayoffPlan;
  consolidatedStrategy: PayoffPlan;
  interestSavings: number;
  timeSavings: number;
  recommendation: string;
  consolidatedMonthlyPayment: number;
} {
  // Current strategy (avalanche)
  const current = calculateAvalancheStrategy(debts, monthlyExtraPayment);

  // Create a single consolidated "debt"
  const totalDebt = debts.reduce((sum, d) => sum + d.currentBalance, 0);
  const consolidatedDebt: DebtForCalculation = {
    name: "Consolidated Debt",
    type: "personal-loan",
    principal: totalDebt,
    currentBalance: totalDebt + consolidationFee,
    interestRate: consolidationRate,
    minimumPayment: 0,
    createdAt: new Date(),
  } as any;

  const consolidated = calculatePayoffPlan(
    [consolidatedDebt],
    monthlyExtraPayment,
    "consolidation",
    360
  );

  const interestSavings = current.totalInterest - consolidated.totalInterest;
  const timeSavings = current.payoffMonths - consolidated.payoffMonths;

  let recommendation = "";
  if (interestSavings > 5000) {
    recommendation = `✅ Consolidate! You'll save $${interestSavings.toFixed(
      2
    )} and pay off ${timeSavings} months faster.`;
  } else if (interestSavings > 0) {
    recommendation = `⚠️ Consolidation saves $${interestSavings.toFixed(
      2
    )}, but may not be worth the hassle. Keep current strategy.`;
  } else {
    recommendation = `❌ Don't consolidate. You'll pay MORE interest. Keep individual debts.`;
  }

  return {
    currentStrategy: current,
    consolidatedStrategy: consolidated,
    interestSavings,
    timeSavings,
    recommendation,
    consolidatedMonthlyPayment: consolidated.monthlyPayment,
  };
}

// Model bi-weekly, lump-sum, or increased payment mortgage acceleration
export function calculateMortgageAcceleration(
  mortgage: DebtForCalculation,
  accelerationMethod: "biweekly" | "lump-sum" | "increased-payment",
  accelerationAmount: number = 0 // Extra monthly payment or annual lump sum
): {
  standard: PayoffPlan;
  accelerated: PayoffPlan;
  interestSavings: number;
  yearsSaved: number;
} {
  // Standard mortgage payment plan
  const standard = calculatePayoffPlan([mortgage], 0, "standard", 360);

  let accelerated: PayoffPlan;

  if (accelerationMethod === "biweekly") {
    // 26 bi-weekly payments equal 13 monthly payments, adding one extra per year
    accelerated = calculatePayoffPlan(
      [mortgage],
      mortgage.minimumPayment / 2,
      "mortgage-acceleration-biweekly",
      360
    );
  } else if (accelerationMethod === "lump-sum") {
    // Annual lump sum payment (bonus, tax refund, etc)
    accelerated = calculateLumpSumPayoff(
      mortgage,
      accelerationAmount // Annual lump sum
    );
  } else {
    // Increased monthly payment
    accelerated = calculatePayoffPlan(
      [mortgage],
      accelerationAmount,
      "mortgage-acceleration-increased",
      360
    );
  }

  const interestSavings = standard.totalInterest - accelerated.totalInterest;
  const yearsSaved = (standard.payoffMonths - accelerated.payoffMonths) / 12;

  return {
    standard,
    accelerated,
    interestSavings,
    yearsSaved,
  };
}

// Recommend which debt to hit with a lump sum for maximum interest savings
export function optimizeLumpSumPayment(
  debts: DebtForCalculation[],
  lumpSumAmount: number
): {
  highestInterestFirst: number; // Interest saved by paying highest interest debt
  lowestBalanceFirst: number; // Interest saved by paying lowest balance
  recommendation: string;
  targetDebt: DebtForCalculation | null;
} {
  if (debts.length === 0) {
    return {
      highestInterestFirst: 0,
      lowestBalanceFirst: 0,
      recommendation: "No debts to analyze",
      targetDebt: null,
    };
  }

  // Apply to highest interest
  const highestInterestDebt = debts.reduce((prev, current) =>
    prev.interestRate > current.interestRate ? prev : current
  );
  const savingsHighestInterest =
    ((highestInterestDebt.interestRate / 100) * lumpSumAmount) / 12; // Monthly interest saved

  // Apply to lowest balance
  const lowestBalanceDebt = debts.reduce((prev, current) =>
    prev.currentBalance < current.currentBalance ? prev : current
  );
  const savingsLowestBalance =
    ((lowestBalanceDebt.interestRate / 100) * lumpSumAmount) / 12;

  let recommendation = "";
  let targetDebt: DebtForCalculation | null = null;

  if (
    highestInterestDebt.interestRate >
    lowestBalanceDebt.interestRate + 5
  ) {
    // Gap > 5 pp means interest savings outweigh psychological benefit of clearing a balance
    recommendation = `Apply lump sum to "${highestInterestDebt.name}" (${highestInterestDebt.interestRate}%). Saves $${(
      savingsHighestInterest * 12
    ).toFixed(2)}/year in interest.`;
    targetDebt = highestInterestDebt;
  } else {
    // Otherwise balance wins
    recommendation = `Apply lump sum to "${lowestBalanceDebt.name}". Psychological win + eliminates debt faster.`;
    targetDebt = lowestBalanceDebt;
  }

  return {
    highestInterestFirst: savingsHighestInterest * 12,
    lowestBalanceFirst: savingsLowestBalance * 12,
    recommendation,
    targetDebt,
  };
}

// ── Utilities ────────────────────────────────────────────────────────────────

// Show months and interest saved by adding an extra monthly payment
export function calculateEarlyPayoff(
  debt: DebtForCalculation,
  extraMonthlyPayment: number
): {
  standardMonths: number;
  earlyMonths: number;
  monthsSaved: number;
  interestSaved: number;
  newPayoffDate: Date;
} {
  const standardPlan = calculatePayoffPlan([debt], 0, "standard", 360);
  const earlyPlan = calculatePayoffPlan([debt], extraMonthlyPayment, "early", 360);

  const monthsSaved = standardPlan.payoffMonths - earlyPlan.payoffMonths;
  const interestSaved = standardPlan.totalInterest - earlyPlan.totalInterest;

  const newPayoffDate = new Date();
  newPayoffDate.setMonth(
    newPayoffDate.getMonth() + earlyPlan.payoffMonths
  );

  return {
    standardMonths: standardPlan.payoffMonths,
    earlyMonths: earlyPlan.payoffMonths,
    monthsSaved,
    interestSaved,
    newPayoffDate,
  };
}

// Month-by-month payoff simulation used by all strategy functions
function calculatePayoffPlan(
  debts: DebtForCalculation[],
  monthlyExtraPayment: number,
  strategyName: string,
  maxMonths: number
): PayoffPlan {
  const debtsState = debts.map((d) => ({ ...toPlainDebt(d) }));

  const priorityOrder: PriorityDebt[] = debts.map((d, idx) => ({
    debtId: d._id?.toString() || `debt-${idx}`,
    debtName: d.name,
    currentBalance: d.currentBalance,
    interestRate: d.interestRate,
    priority: idx + 1,
    recommendedPayment: d.minimumPayment,
  }));

  let totalInterest = 0;
  let month = 0;
  const monthlyBreakdown: MonthlyPayment[] = [];

  while (month < maxMonths) {
    month++;
    const monthDate = new Date();
    monthDate.setMonth(monthDate.getMonth() + month);

    // Calculate interest for this month
    const monthInterestByDebt = debtsState.map((d) => ({
      ...d,
      monthlyInterest: (d.currentBalance * d.interestRate) / 100 / 12,
    }));

    const totalMonthlyInterest = monthInterestByDebt.reduce(
      (sum, d) => sum + d.monthlyInterest,
      0
    );

    // Total minimum payments
    const totalMinimumPayment = debtsState.reduce(
      (sum, d) => sum + d.minimumPayment,
      0
    );

    // Available for extra payments
    const availableExtra = Math.max(
      monthlyExtraPayment,
      totalMonthlyInterest * 0.1
    ); // At least cover interest

    const monthPayments: MonthlyPayment["payments"] = [];
    // The whole budget includes the minimums of already-paid debts, so a cleared
    // debt's minimum "rolls" into the surplus aimed at the next target.
    let budget = totalMinimumPayment + availableExtra;

    // Interest accrues on every open debt before any payment lands
    const open = debtsState
      .map((debt, i) => ({
        debt,
        i,
        interest: (debt.currentBalance * debt.interestRate) / 100 / 12,
        paid: 0,
      }))
      .filter((o) => o.debt.currentBalance > 0);

    // Pass 1: every open debt receives its own minimum first
    for (const o of open) {
      const owed = o.debt.currentBalance + o.interest;
      const pay = Math.min(o.debt.minimumPayment, owed, budget);
      o.paid += pay;
      budget -= pay;
    }

    // Pass 2: pour the surplus into open debts in priority order, so the target
    // moves to the next unpaid debt as soon as the current one is cleared
    for (const o of open) {
      if (budget <= 0) break;
      const owed = o.debt.currentBalance + o.interest - o.paid;
      const pay = Math.min(owed, budget);
      if (pay > 0) {
        o.paid += pay;
        budget -= pay;
      }
    }

    for (const o of open) {
      const principal = o.paid - o.interest;
      const newBalance = o.debt.currentBalance - principal;
      o.debt.currentBalance = newBalance < 0.005 ? 0 : newBalance;
      totalInterest += o.interest;

      monthPayments.push({
        debtId: o.debt._id?.toString() || `debt-${o.i}`,
        debtName: o.debt.name,
        principalPayment: Math.max(0, principal),
        interestPayment: o.interest,
        balance: o.debt.currentBalance,
      });
    }

    // Check if all debts paid off
    if (debtsState.every((d) => d.currentBalance <= 0)) {
      break;
    }

    monthlyBreakdown.push({
      month,
      date: monthDate,
      payments: monthPayments,
      totalPayment: totalMinimumPayment + availableExtra,
      totalInterest,
      remainingDebt: debtsState.reduce((sum, d) => sum + d.currentBalance, 0),
    });
  }

  const payoffDate = new Date();
  payoffDate.setMonth(payoffDate.getMonth() + month);

  return {
    strategy: strategyName,
    totalDebt: debts.reduce((sum, d) => sum + d.principal, 0),
    totalInterest: Math.round(totalInterest * 100) / 100,
    payoffMonths: month,
    monthlyPayment: Math.round(
      (debts.reduce((sum, d) => sum + d.minimumPayment, 0) +
        monthlyExtraPayment) * 100
    ) / 100,
    payoffDate,
    priorityOrder,
    monthlyBreakdown,
  };
}

// Simulate mortgage payoff with an annual lump-sum applied each December
function calculateLumpSumPayoff(
  mortgage: DebtForCalculation,
  annualLumpSum: number
): PayoffPlan {
  let balance = mortgage.currentBalance;
  let totalInterest = 0;
  let month = 0;
  const maxMonths = 360;

  while (balance > 0 && month < maxMonths) {
    month++;
    const monthlyInterest = (balance * mortgage.interestRate) / 100 / 12;
    const monthlyPayment = mortgage.minimumPayment;

    // Apply annual lump sum
    const lumpSumThisMonth = month % 12 === 0 ? annualLumpSum : 0;

    const totalPayment = monthlyPayment + lumpSumThisMonth;
    const principal = totalPayment - monthlyInterest;

    balance -= principal;
    totalInterest += monthlyInterest;
  }

  const payoffDate = new Date();
  payoffDate.setMonth(payoffDate.getMonth() + month);

  return {
    strategy: "mortgage-acceleration-lump-sum",
    totalDebt: mortgage.currentBalance,
    totalInterest: Math.round(totalInterest * 100) / 100,
    payoffMonths: month,
    monthlyPayment: mortgage.minimumPayment,
    payoffDate,
    priorityOrder: [
      {
        debtId: mortgage._id?.toString() || "mortgage",
        debtName: mortgage.name,
        currentBalance: mortgage.currentBalance,
        interestRate: mortgage.interestRate,
        priority: 1,
        recommendedPayment: mortgage.minimumPayment,
      },
    ],
    monthlyBreakdown: [],
  };
}

// Generate human-readable payoff recommendations based on debt profile and income
export function getDebtRecommendations(
  debts: DebtForCalculation[],
  avalanchePlan: PayoffPlan,
  snowballPlan: PayoffPlan,
  userIncome: number = 0
): string[] {
  const recommendations: string[] = [];

  // Interest analysis
  const avgInterestRate =
    debts.reduce((sum, d) => sum + d.interestRate, 0) / debts.length;

  if (avgInterestRate > 10) {
    recommendations.push(
      `⚠️ Average interest rate is ${avgInterestRate.toFixed(1)}% - very high! Prioritize paying down high-interest debt first.`
    );
  }

  // High-interest credit cards
  const creditCards = debts.filter((d) =>
    ["credit-card"].includes(d.type)
  );
  if (creditCards.length > 0) {
    const maxCCRate = Math.max(...creditCards.map((cc) => cc.interestRate));
    if (maxCCRate > 15) {
      recommendations.push(
        `💳 Your credit card rate (${maxCCRate}%) is very high. Consider: (1) Balance transfer, (2) Negotiating lower rate, or (3) Paying it off ASAP with Avalanche strategy.`
      );
    }
  }

  // Avalanche vs Snowball savings
  const savings = avalanchePlan.totalInterest - snowballPlan.totalInterest;
  if (Math.abs(savings) > 1000) {
    if (savings > 0) {
      recommendations.push(
        `💰 Avalanche saves $${savings.toFixed(2)} vs Snowball! Small sacrifice of psychology for ${(savings / avalanchePlan.totalInterest * 100).toFixed(1)}% less interest.`
      );
    }
  }

  // Total debt to income ratio
  const totalDebt = debts.reduce((sum, d) => sum + d.currentBalance, 0);
  if (userIncome > 0) {
    const debtToIncomeRatio = totalDebt / userIncome;
    if (debtToIncomeRatio > 0.36) {
      recommendations.push(
        `📊 Debt-to-income ratio is ${(debtToIncomeRatio * 100).toFixed(1)}% (ideal: <36%). Focus on increasing income or accelerating payoff.`
      );
    }
  }

  // Payoff timeline
  if (avalanchePlan.payoffMonths > 120) {
    recommendations.push(
      `⏰ At current pace, you'll be debt-free in ${Math.ceil(avalanchePlan.payoffMonths / 12)} years. Consider increasing monthly payments to accelerate.`
    );
  }

  recommendations.push(
    `✅ Use Avalanche strategy for maximum savings, or Hybrid (60/40) if you need psychological wins with most savings.`
  );

  return recommendations;
}
