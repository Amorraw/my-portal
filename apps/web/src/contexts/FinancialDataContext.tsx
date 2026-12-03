import { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import type { ReactNode } from "react";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import type { Debt, Goal, FinancialSnapshot, NetWorthCurrent } from "../types";
import { HIGH_INTEREST_DEBT_APR, emergencyFundStatus, type EmergencyFundStatus } from "../utils/financeRules";
import { deriveCashFlowFigures } from "../utils/cashFlow";
import { isSnapshotStale, shouldRefreshOnFocus } from "../utils/staleness";

interface FinancialDataContextType {
  snapshot: FinancialSnapshot | null;
  netWorth: NetWorthCurrent | null;
  debts: Debt[];
  goals: Goal[];
  loading: boolean;
  error: string | null;
  /** Force a re-fetch. Call after a mutation this page made. */
  refresh: () => Promise<void>;
  /**
   * Re-fetch only if the cached snapshot has aged out. Safe to call on every
   * mount — concurrent callers share one in-flight request, so N consumers
   * mounting together produce one round of API calls, not N.
   */
  ensureFresh: () => Promise<void>;
  /** When the snapshot was last loaded, or null before the first load. */
  lastUpdatedAt: number | null;
  // derived
  /**
   * Signed month-to-date cash flow — the truth, negative when spending exceeds
   * income. Use this for anything DISPLAYED to the user.
   */
  monthlyCashFlow: number;
  /**
   * Cash flow floored at zero: what is actually available to allocate to goals
   * or extra debt payments. Use this for MATH only, never for display — showing
   * it as "your surplus" reports $0 to a user who is running a deficit and
   * contradicts the dashboard.
   */
  monthlySurplus: number;
  /** True when month-to-date expenses exceed month-to-date income. */
  isCashFlowNegative: boolean;
  emergencyFundMonths: number;
  emergencyFundStatus: EmergencyFundStatus;
  hasHighInterestDebt: boolean;
  highInterestDebts: Debt[];
  totalDebtBalance: number;
  totalRecommendedMonthlyGoals: number;
  goalsOverCapacity: boolean;
}

const FinancialDataContext = createContext<FinancialDataContextType | undefined>(undefined);

export function FinancialDataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<FinancialSnapshot | null>(null);
  const [netWorth, setNetWorth] = useState<NetWorthCurrent | null>(null);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [goalsCapacity, setGoalsCapacity] = useState({ totalRecommendedMonthly: 0, overCapacity: false });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  // Shared between concurrent callers so a burst of ensureFresh() on mount
  // collapses into a single round of requests.
  const inFlight = useRef<Promise<void> | null>(null);
  // Mirrors lastUpdatedAt so ensureFresh can read the current value without
  // taking it as a dependency. A changing ensureFresh identity would re-run
  // every mount effect that depends on it, re-fetching the page's own data.
  const lastUpdatedRef = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    if (inFlight.current) return inFlight.current;
    const run = (async () => {
      setLoading(true);
      setError(null);
      try {
        const [snapshotData, netWorthData, debtsData, goalsData] = await Promise.all([
          api("/analytics/financial-snapshot"),
          api("/net-worth/current"),
          api("/debts"),
          api("/goals"),
        ]);
        setSnapshot(snapshotData);
        setNetWorth(netWorthData);
        setDebts(debtsData);
        setGoals(goalsData.goals ?? []);
        setGoalsCapacity({
          totalRecommendedMonthly: goalsData.totalRecommendedMonthly ?? 0,
          overCapacity: goalsData.overCapacity ?? false,
        });
        lastUpdatedRef.current = Date.now();
        setLastUpdatedAt(lastUpdatedRef.current);
      } catch (err: any) {
        setError(err.message || "Failed to load financial data");
        // Deliberately leaves lastUpdatedAt alone: a failed refresh must not mark
        // the data fresh, or a transient error would freeze a stale snapshot in
        // place until the next mutation.
      } finally {
        setLoading(false);
      }
    })();
    inFlight.current = run.finally(() => { inFlight.current = null; });
    return inFlight.current;
  }, []);

  const ensureFresh = useCallback(async () => {
    if (inFlight.current) return inFlight.current;
    if (!isSnapshotStale(lastUpdatedRef.current, Date.now())) return;
    return refresh();
  }, [refresh]);

  useEffect(() => {
    if (user) {
      refresh();
    } else {
      setSnapshot(null);
      setNetWorth(null);
      setDebts([]);
      setGoals([]);
      setGoalsCapacity({ totalRecommendedMonthly: 0, overCapacity: false });
      setError(null);
      lastUpdatedRef.current = null;
      setLastUpdatedAt(null);
    }
  }, [user, refresh]);

  // Returning to a backgrounded tab re-checks freshness: the data may have been
  // changed in another tab, or the month may have rolled over, making
  // month-to-date cash flow wrong.
  useEffect(() => {
    if (!user) return;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (shouldRefreshOnFocus(lastUpdatedRef.current, Date.now())) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
    // Reads freshness from the ref, so these listeners are attached once per
    // session rather than re-bound on every refresh.
  }, [user, refresh]);

  const highInterestDebts = debts.filter((d) => d.interestRate >= HIGH_INTEREST_DEBT_APR);
  const totalDebtBalance = debts.reduce((s, d) => s + d.currentBalance, 0);
  const emergencyFundMonths = snapshot?.emergencyFundMonths ?? 0;
  const cashFlow = deriveCashFlowFigures(snapshot?.monthlyCashFlow);

  const value: FinancialDataContextType = {
    snapshot,
    netWorth,
    debts,
    goals,
    loading,
    error,
    refresh,
    ensureFresh,
    lastUpdatedAt,
    monthlyCashFlow: cashFlow.monthlyCashFlow,
    monthlySurplus: cashFlow.allocatableSurplus,
    isCashFlowNegative: cashFlow.isNegative,
    emergencyFundMonths,
    emergencyFundStatus: emergencyFundStatus(emergencyFundMonths),
    hasHighInterestDebt: highInterestDebts.length > 0,
    highInterestDebts,
    totalDebtBalance,
    totalRecommendedMonthlyGoals: goalsCapacity.totalRecommendedMonthly,
    goalsOverCapacity: goalsCapacity.overCapacity,
  };

  return <FinancialDataContext.Provider value={value}>{children}</FinancialDataContext.Provider>;
}

export function useFinancialData() {
  const context = useContext(FinancialDataContext);
  if (!context) {
    throw new Error("useFinancialData must be used within FinancialDataProvider");
  }
  return context;
}
