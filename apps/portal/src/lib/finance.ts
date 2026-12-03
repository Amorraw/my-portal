// Reads the Personal Finance API (apps/server). The portal reaches it at /api on its own
// origin (a proxy in development), so the finance session cookie is sent and you sign in once.
import { useEffect, useState } from "react";

export type FinanceResult<T> =
  | { status: "loading" }
  | { status: "ok"; data: T }
  | { status: "signed-out" }
  | { status: "offline" }
  | { status: "error"; message: string };

export async function financeGet<T>(path: string, signal?: AbortSignal): Promise<FinanceResult<T>> {
  try {
    const res = await fetch(`/api${path}`, { credentials: "include", headers: { Accept: "application/json" }, signal });
    if (res.status === 401 || res.status === 403) return { status: "signed-out" };
    // The dev proxy answers 500/502/504 with an empty or HTML body when the server is not running.
    const type = res.headers.get("content-type") || "";
    if (!type.includes("application/json")) return { status: "offline" };
    const body = await res.json();
    if (!res.ok) return { status: "error", message: body?.message || `HTTP ${res.status}` };
    return { status: "ok", data: body as T };
  } catch (e) {
    if ((e as Error).name === "AbortError") return { status: "loading" };
    return { status: "offline" };
  }
}

export function useFinance<T>(path: string): FinanceResult<T> {
  const [r, setR] = useState<FinanceResult<T>>({ status: "loading" });
  useEffect(() => {
    const ac = new AbortController();
    setR({ status: "loading" });
    financeGet<T>(path, ac.signal).then(x => { if (!ac.signal.aborted) setR(x); });
    return () => ac.abort();
  }, [path]);
  return r;
}

// Response shapes of the endpoints the widgets use (apps/server/src/routes).
export interface Overview {
  totalBalance: number; totalDebt: number; netWorth: number;
  monthlyIncome: number; monthlyExpenses: number; monthlySavings: number; savingsRate: number;
  accountsCount: number; debtsCount: number;
}
export interface BudgetSummary {
  cycle: string; periodStart: string; periodEnd: string;
  totals: { totalBudgeted: number; totalEffectiveBudget: number; totalSpent: number; totalRemaining: number; percentUsed: number };
  majorSummaries: { majorCategoryKey: string; majorCategoryName: string; totalSpent: number; totalEffectiveBudget: number; percentUsed: number }[];
}
export interface BillsSummary {
  summary: { totalMonthly: number; totalBills: number; upcomingBills: { _id: string; name: string; amount: number; nextPaymentDate: string; category?: string }[] };
}
export interface GoalProgress { name: string; category: string; target: number; current: number; pct: number; daysLeft: number; monthlyNeeded: number; priority?: string }
export interface CategorySpend { categories: { category: string; amount: number }[]; totalSpending: number }
export interface Me { user: { firstName?: string; email?: string } | null }
