// Single source of truth for all formatting helpers used across the app.
// Import from here instead of defining local variants in page files.

import { fmtCAD, fmtMoney } from "../components/charts/ChartTheme";

export { fmtCAD, fmtMoney, fmtCADShort, fmtPct, fmtMonth } from "../components/charts/ChartTheme";

/** Signed percentage with optional decimal precision: "+1.2%" / "-0.8%" */
export function fmtPctSigned(value: number, decimals = 1): string {
  const n = isFinite(value) ? value : 0;
  return `${n >= 0 ? "+" : ""}${n.toFixed(decimals)}%`;
}

/** Full date label: "Jun 8, 2026" */
export function fmtDate(value: string | Date): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return d.toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" });
}

/** Percentage from a decimal ratio — fmtPctRatio(0.26) → "26.00%" */
export function fmtPctRatio(value: number, decimals = 2): string {
  const n = isFinite(value) ? value : 0;
  return `${(n * 100).toFixed(decimals)}%`;
}

/**
 * Sign-correct display string for an account balance.
 *
 * The sign is derived from the *effective* amount, never from the account type
 * alone. Formatting the type's expected sign and then delegating to a currency
 * formatter (which emits its own "-" for negative input) is what produced
 * "+-$2,700" for an overdrawn chequing account.
 *
 * Rules:
 *  - A liability always reads as money owed, whichever way its balance happens
 *    to be stored (some import sources store liabilities negative, some positive).
 *  - An asset reads with its own sign, so an overdraft shows as negative.
 *  - Exactly zero carries no sign at all, which also removes the "−$0" artifact
 *    seen on fully-paid liability accounts.
 */
export function formatSignedBalance(
  balance: number,
  isLiability: boolean,
  /** Pass "cents" where the surrounding view shows two decimal places. */
  precision: "whole" | "cents" = "whole",
): { display: string; isNegative: boolean; isZero: boolean } {
  const n = isFinite(balance) ? balance : 0;
  const signed = isLiability ? -Math.abs(n) : n;
  const format = precision === "cents" ? fmtMoney : fmtCAD;
  const magnitude = format(Math.abs(signed));

  if (signed === 0) return { display: magnitude, isNegative: false, isZero: true };
  if (signed < 0)   return { display: `−${magnitude}`, isNegative: true,  isZero: false };
  return { display: `+${magnitude}`, isNegative: false, isZero: false };
}
