// Canadian tax planning: RRSP/TFSA room, capital gains, marginal rates, withdrawal sequencing
import { ITaxAccount } from "../models/TaxAccount";
import { IInvestment } from "../models/Investment";

// 2024 Canadian tax limits
export const TAX_LIMITS = {
  RRSP_ANNUAL_MAX: 31560,
  RRSP_PERCENTAGE: 0.18, // 18% of prior year income
  TFSA_ANNUAL_LIMIT: 7000,
  // 50% on all capital gains. The June 2024 budget's proposed 2/3 rate above
  // $250K/year was cancelled on March 21, 2025 and never took effect.
  CAPITAL_GAINS_INCLUSION_RATE: 0.5,
  DIVIDEND_TAX_CREDIT: 0.38, // Approximate for Canadian dividends
};

// ── RRSP ─────────────────────────────────────────────────────────────────────

// Calculate remaining RRSP room: 18% of prior income + unused room − contributions
export function calculateRRSPRoom(
  priorYearIncome: number,
  currentYearContributions: number,
  lifetimeUnusedRoom: number
): number {
  const annualRoom = Math.min(
    priorYearIncome * TAX_LIMITS.RRSP_PERCENTAGE,
    TAX_LIMITS.RRSP_ANNUAL_MAX
  );
  
  const totalAvailableRoom = lifetimeUnusedRoom + annualRoom;
  const remainingRoom = Math.max(0, totalAvailableRoom - currentYearContributions);
  
  return remainingRoom;
}

// Official CRA TFSA annual dollar limits by year
export const TFSA_ANNUAL_LIMITS: Record<number, number> = {
  2009: 5000, 2010: 5000, 2011: 5000, 2012: 5000,
  2013: 5500, 2014: 5500,
  2015: 10000,                                   // one-time increase
  2016: 5500, 2017: 5500, 2018: 5500,
  2019: 6000, 2020: 6000, 2021: 6000, 2022: 6000,
  2023: 6500,
  2024: 7000, 2025: 7000, 2026: 7000,            // 2025/2026 confirmed/projected
};

export interface TFSARoomYear {
  year: number;
  annualLimit: number;
  cumulativeRoom: number;
  eligible: boolean; // true when person is 18+ in that year
}

// ── TFSA ─────────────────────────────────────────────────────────────────────

// Build year-by-year TFSA room schedule from birth year to asOfYear
export function calculateTFSALifetimeRoomSchedule(
  birthYear: number,
  asOfYear: number = new Date().getFullYear()
): TFSARoomYear[] {
  const schedule: TFSARoomYear[] = [];
  let cumulative = 0;
  const firstEligibleYear = Math.max(2009, birthYear + 18);

  for (let year = 2009; year <= Math.min(asOfYear, 2026); year++) {
    const limit = TFSA_ANNUAL_LIMITS[year] ?? 7000;
    const eligible = year >= firstEligibleYear;
    if (eligible) cumulative += limit;
    schedule.push({ year, annualLimit: limit, cumulativeRoom: cumulative, eligible });
  }
  return schedule;
}

// Quick TFSA room check given pre-computed lifetime room and current-year activity
export function calculateTFSARoom(
  lifetimeUnusedRoom: number,
  currentYearContributions: number,
  currentYearWithdrawals: number = 0
): number {
  const totalAvailableRoom = lifetimeUnusedRoom + currentYearWithdrawals;
  return Math.max(0, totalAvailableRoom - currentYearContributions);
}

// Full TFSA room calculation including over-contribution penalty from birth year
export function calculateTFSARoomFromBirthYear(
  birthYear: number,
  totalContributionsEver: number,
  totalWithdrawalsPriorYears: number = 0,
  asOfYear: number = new Date().getFullYear()
): {
  lifetimeRoom: number;
  remainingRoom: number;
  overContribution: number;
  monthlyPenalty: number;
  schedule: TFSARoomYear[];
} {
  const schedule = calculateTFSALifetimeRoomSchedule(birthYear, asOfYear);
  const lifetimeRoom = schedule[schedule.length - 1]?.cumulativeRoom ?? 0;

  // Withdrawals made in prior years re-add to room
  const adjustedRoom = lifetimeRoom + totalWithdrawalsPriorYears;
  const remainingRoom = adjustedRoom - totalContributionsEver;
  const overContribution = Math.max(0, -remainingRoom);
  const monthlyPenalty = overContribution * 0.01; // 1% per month

  return {
    lifetimeRoom,
    remainingRoom: Math.max(0, remainingRoom),
    overContribution,
    monthlyPenalty,
    schedule,
  };
}

// ── Investments & Capital Gains ──────────────────────────────────────────────

// Return non-registered holdings with unrealized losses > $50 eligible for harvesting
export function identifyTaxLossHarvestingOpportunities(
  investments: IInvestment[],
  accountType: string
): IInvestment[] {
  if (accountType !== "non-registered") {
    return []; // Only applicable to non-registered accounts
  }
  
  return investments.filter(
    (inv) => inv.unrealizedGain < -50 && !inv.soldDate // Loss > $50
  );
}

// Calculate immediate tax savings and estimated future withdrawal tax for an RRSP contribution
export interface RRSPContributionTaxSavings {
  contribution: number;
  marginalTaxRate: number; // 20%, 30%, 40%, 50%+
  taxSavings: number;
  netContribution: number; // After tax savings
  futureWithdrawalTax: number; // Estimated tax on withdrawal
}

// Compute tax refund now and projected tax cost at withdrawal
export function calculateRRSPTaxSavings(
  contributionAmount: number,
  marginalTaxRate: number,
  futureWithdrawalTaxRate: number = marginalTaxRate
): RRSPContributionTaxSavings {
  const taxSavings = contributionAmount * (marginalTaxRate / 100);
  const netContribution = contributionAmount - taxSavings;
  const futureWithdrawalTax = contributionAmount * (futureWithdrawalTaxRate / 100);
  
  return {
    contribution: contributionAmount,
    marginalTaxRate,
    taxSavings,
    netContribution,
    futureWithdrawalTax,
  };
}

// ── Marginal Tax Rates ───────────────────────────────────────────────────────

// 2024 federal tax brackets (indexed annually). Source: CRA "Tax rates and
// income brackets for individuals – all years". Also used by the paycheck
// calculator (routes/income.ts) so the two can't disagree.
export const FEDERAL_BRACKETS_2024 = [
  { limit: 55867,   rate: 15   },
  { limit: 111733,  rate: 20.5 },
  { limit: 173205,  rate: 26   },
  { limit: 246752,  rate: 29   },
  { limit: Infinity, rate: 33  },
];

// 2024 provincial/territorial tax brackets for all 13 jurisdictions
export const PROVINCIAL_BRACKETS_2024: Record<string, Array<{ limit: number; rate: number }>> = {
  AB: [
    { limit: 148269,  rate: 10   },
    { limit: 177922,  rate: 12   },
    { limit: 237230,  rate: 13   },
    { limit: 355845,  rate: 14   },
    { limit: Infinity, rate: 15  },
  ],
  BC: [
    { limit: 47937,   rate: 5.06  },
    { limit: 95875,   rate: 7.70  },
    { limit: 110076,  rate: 10.50 },
    { limit: 133664,  rate: 12.29 },
    { limit: 181232,  rate: 14.70 },
    { limit: 252752,  rate: 16.80 },
    { limit: Infinity, rate: 20.50 },
  ],
  MB: [
    { limit: 47000,   rate: 10.8  },
    { limit: 100000,  rate: 12.75 },
    { limit: Infinity, rate: 17.4  },
  ],
  NB: [
    { limit: 49958,   rate: 9.40  },
    { limit: 99916,   rate: 14.00 },
    { limit: 185064,  rate: 16.00 },
    { limit: Infinity, rate: 19.50 },
  ],
  NL: [
    { limit: 43198,   rate: 8.7   },
    { limit: 86395,   rate: 14.5  },
    { limit: 154244,  rate: 15.8  },
    { limit: 215943,  rate: 17.8  },
    { limit: 275870,  rate: 19.8  },
    { limit: 551739,  rate: 20.8  },
    { limit: 1103478, rate: 21.3  },
    { limit: Infinity, rate: 21.8  },
  ],
  NS: [
    { limit: 29590,   rate: 8.79  },
    { limit: 59180,   rate: 14.95 },
    { limit: 93000,   rate: 16.67 },
    { limit: 150000,  rate: 17.50 },
    { limit: Infinity, rate: 21.00 },
  ],
  NT: [
    { limit: 50597,   rate: 5.9   },
    { limit: 101198,  rate: 8.6   },
    { limit: 164525,  rate: 12.2  },
    { limit: Infinity, rate: 14.05 },
  ],
  NU: [
    { limit: 53268,   rate: 4    },
    { limit: 106537,  rate: 7    },
    { limit: 173205,  rate: 9    },
    { limit: Infinity, rate: 11.5 },
  ],
  ON: [
    { limit: 51446,   rate: 5.05  },
    { limit: 102894,  rate: 9.15  },
    { limit: 150000,  rate: 11.16 },
    { limit: 220000,  rate: 12.16 },
    { limit: Infinity, rate: 13.16 },
  ],
  PE: [
    { limit: 32656,   rate: 9.65  },
    { limit: 64313,   rate: 13.63 },
    { limit: 105000,  rate: 16.65 },
    { limit: 140000,  rate: 18.00 },
    { limit: Infinity, rate: 18.75 },
  ],
  QC: [
    { limit: 51780,   rate: 14    },
    { limit: 103545,  rate: 19    },
    { limit: 126000,  rate: 24    },
    { limit: Infinity, rate: 25.75 },
  ],
  SK: [
    { limit: 52057,   rate: 10.5  },
    { limit: 148734,  rate: 12.5  },
    { limit: Infinity, rate: 14.5  },
  ],
  YT: [
    { limit: 55867,   rate: 6.4   },
    { limit: 111733,  rate: 9.0   },
    { limit: 173205,  rate: 10.9  },
    { limit: 500000,  rate: 12.8  },
    { limit: Infinity, rate: 15.0  },
  ],
};

export const PROVINCE_NAMES: Record<string, string> = {
  AB: "Alberta",
  BC: "British Columbia",
  MB: "Manitoba",
  NB: "New Brunswick",
  NL: "Newfoundland and Labrador",
  NS: "Nova Scotia",
  NT: "Northwest Territories",
  NU: "Nunavut",
  ON: "Ontario",
  PE: "Prince Edward Island",
  QC: "Quebec",
  SK: "Saskatchewan",
  YT: "Yukon",
};

export interface MarginalTaxRateResult {
  income: number;
  province: string;
  provinceName: string;
  federalRate: number;
  provincialRate: number;
  combinedRate: number;
  federalBracket: string;
  provincialBracket: string;
}

// Look up federal and provincial bracket rates for income and province
export function getMarginalTaxRateDetailed(
  income: number,
  province: string = "ON"
): MarginalTaxRateResult {
  const prov = province.toUpperCase();
  const fedBracket = FEDERAL_BRACKETS_2024.find((b) => income <= b.limit) ?? FEDERAL_BRACKETS_2024[FEDERAL_BRACKETS_2024.length - 1];
  const provBrackets = PROVINCIAL_BRACKETS_2024[prov] ?? PROVINCIAL_BRACKETS_2024["ON"];
  const provBracket = provBrackets.find((b) => income <= b.limit) ?? provBrackets[provBrackets.length - 1];

  return {
    income,
    province: prov,
    provinceName: PROVINCE_NAMES[prov] ?? prov,
    federalRate: fedBracket.rate,
    provincialRate: provBracket.rate,
    combinedRate: fedBracket.rate + provBracket.rate,
    federalBracket: fedBracket.limit === Infinity
      ? `Over $${(246752).toLocaleString()}`
      : `Up to $${fedBracket.limit.toLocaleString()}`,
    provincialBracket: provBracket.limit === Infinity
      ? "Top bracket"
      : `Up to $${provBracket.limit.toLocaleString()}`,
  };
}

// Return combined federal + provincial marginal rate as a single percentage
export function getMarginalTaxRate(
  income: number,
  province: string = "ON"
): number {
  return getMarginalTaxRateDetailed(income, province).combinedRate;
}

// Tax owing on a capital gain: 50% of the gain is taxable at the marginal rate
export interface CapitalGainsTax {
  unrealizedGain: number;
  inclusionRate: number;
  taxableGain: number;
  taxOwed: number;
  breakdown: string;
}

// Apply the inclusion rate, then the marginal rate, to the gain
export function calculateCapitalGainsTax(
  unrealizedGain: number,
  marginalTaxRate: number
): CapitalGainsTax {
  const inclusionRate = TAX_LIMITS.CAPITAL_GAINS_INCLUSION_RATE;
  const taxableGain = unrealizedGain * inclusionRate;
  const taxOwed = taxableGain * (marginalTaxRate / 100);

  return {
    unrealizedGain,
    inclusionRate,
    taxableGain,
    taxOwed,
    breakdown: `$${unrealizedGain.toFixed(0)} gain × 50% inclusion = $${taxableGain.toFixed(0)} taxable at ${marginalTaxRate}%`,
  };
}

// ── Account Optimization ─────────────────────────────────────────────────────

// Suitability score and recommendation for holding dividends in each account type
export interface DividendOptimization {
  accountType: string;
  suitability: string;
  taxEfficiency: number; // 0-100%
  recommendation: string;
}

// Return pre-built tax-efficiency guidance for TFSA, RRSP, or non-registered accounts
export function optimizeDividendAccounts(
  taxAccountType: string
): DividendOptimization {
  const scenarios: { [key: string]: DividendOptimization } = {
    tfsa: {
      accountType: "TFSA",
      suitability: "Excellent for any investments",
      taxEfficiency: 100,
      recommendation:
        "Hold highest-growth investments here. All gains and dividends are tax-free.",
    },
    rrsp: {
      accountType: "RRSP",
      suitability: "Good for bonds and GICs",
      taxEfficiency: 90,
      recommendation:
        "Best for interest-bearing investments. Dividends don't benefit from dividend tax credit.",
    },
    "non-registered": {
      accountType: "Non-Registered",
      suitability: "Best for dividend stocks",
      taxEfficiency: 75,
      recommendation:
        "Hold Canadian dividend stocks here. Dividend tax credit saves 30-40% vs interest income.",
    },
  };
  
  return scenarios[taxAccountType] || scenarios["non-registered"];
}

// Recommend spousal RRSP contribution to equalise retirement income between partners
export interface SpousalRRSPRecommendation {
  highEarnerIncome: number;
  lowEarnerIncome: number;
  recommendedSpousalContribution: number;
  taxSavingsHighEarner: number;
  futureIncomeSplitting: string;
}

// Size spousal RRSP contribution to close the income gap and quantify tax savings
export function recommendSpousalRRSP(
  highEarnerIncome: number,
  lowEarnerIncome: number,
  highEarnerMarginalRate: number,
  lowEarnerMarginalRate: number
): SpousalRRSPRecommendation {
  const incomeGap = highEarnerIncome - lowEarnerIncome;
  const recommendedContribution = Math.min(
    incomeGap * 0.25, // Contribute 25% of gap
    (highEarnerIncome * 0.18)
  );
  
  const taxSavings = recommendedContribution * (highEarnerMarginalRate / 100);
  
  return {
    highEarnerIncome,
    lowEarnerIncome,
    recommendedSpousalContribution: recommendedContribution,
    taxSavingsHighEarner: taxSavings,
    futureIncomeSplitting:
      `When retired, spouse withdraws from spousal RRSP at potentially lower rate (${lowEarnerMarginalRate}%), ` +
      `saving ${(recommendedContribution * (highEarnerMarginalRate - lowEarnerMarginalRate)) / 100} in taxes`,
  };
}

// ── Retirement Withdrawal ────────────────────────────────────────────────────

// Sequence withdrawals to minimise tax: non-registered first, then TFSA, then RRSP
export interface OptimalWithdrawalSequence {
  amount: number;
  withdrawalOrder: string[];
  reasoning: string;
  estimatedTax: number;
}

// Draw from each account in the lowest-to-highest tax cost order
export function calculateOptimalWithdrawalSequence(
  neededAmount: number,
  nonRegisteredBalance: number,
  tfsaBalance: number,
  rrspBalance: number,
  marginalTaxRate: number
): OptimalWithdrawalSequence {
  let remaining = neededAmount;
  const withdrawalOrder: string[] = [];
  let estimatedTax = 0;
  
  // 1. Withdraw from non-registered first (only capital gains taxed)
  if (remaining > 0 && nonRegisteredBalance > 0) {
    const nonRegAmount = Math.min(remaining, nonRegisteredBalance);
    withdrawalOrder.push(
      `Non-Registered: $${nonRegAmount.toFixed(2)} (minimal tax)`
    );
    remaining -= nonRegAmount;
  }
  
  // 2. Withdraw from TFSA (no tax)
  if (remaining > 0 && tfsaBalance > 0) {
    const tfsaAmount = Math.min(remaining, tfsaBalance);
    withdrawalOrder.push(`TFSA: $${tfsaAmount.toFixed(2)} (no tax)`);
    remaining -= tfsaAmount;
  }
  
  // 3. Withdraw from RRSP (fully taxed)
  if (remaining > 0 && rrspBalance > 0) {
    const rrspAmount = Math.min(remaining, rrspBalance);
    estimatedTax = rrspAmount * (marginalTaxRate / 100);
    withdrawalOrder.push(
      `RRSP: $${rrspAmount.toFixed(2)} (estimated tax: $${estimatedTax.toFixed(2)})`
    );
    remaining -= rrspAmount;
  }
  
  return {
    amount: neededAmount,
    withdrawalOrder,
    reasoning:
      "Withdraw from non-registered first (lowest tax), then TFSA (no tax), then RRSP (fully taxed)",
    estimatedTax,
  };
}
