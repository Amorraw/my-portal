// Cash-flow figures derived from a single signed monthly cash-flow number.
//
// Keeping this in one place prevents the class of bug where one screen floors a
// negative cash flow to zero and calls it "your surplus" while another screen
// shows the true negative figure. Display code must use `monthlyCashFlow`;
// allocation math (goals, extra debt payments) must use `allocatableSurplus`.

export interface CashFlowFigures {
  /** Signed month-to-date cash flow. Negative means a deficit. For display. */
  monthlyCashFlow: number;
  /** Cash flow floored at zero: what can actually be allocated. For math. */
  allocatableSurplus: number;
  /** True when expenses exceed income. */
  isNegative: boolean;
  /** Absolute size of the deficit (0 when not in deficit). For display. */
  deficit: number;
}

export function deriveCashFlowFigures(monthlyCashFlow: number | null | undefined): CashFlowFigures {
  const value = typeof monthlyCashFlow === "number" && isFinite(monthlyCashFlow) ? monthlyCashFlow : 0;
  return {
    monthlyCashFlow: value,
    allocatableSurplus: Math.max(0, value),
    isNegative: value < 0,
    deficit: value < 0 ? Math.abs(value) : 0,
  };
}
