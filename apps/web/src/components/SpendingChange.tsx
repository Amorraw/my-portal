// "Why did spending change?" Last month against your usual month, per
// category, with each change split into more/fewer purchases and
// bigger/smaller purchases, plus when a lasting rise began.
import { useState } from "react";
import { api } from "../api";
import ExplainNumber from "./ExplainNumber";
import { fmtCAD, fmtMonth } from "../utils/formatters";
import "../pages/Insights.css";

interface CategoryChange {
  category: string; thisMonth: number; usual: number; change: number; changePct: number | null;
  count: number; usualCount: number; avgSize: number; usualAvgSize: number;
  frequencyEffect: number; sizeEffect: number; since: string | null; explanation: string;
}
interface SpendingChangeResult {
  month: string; baselineFrom: string; baselineTo: string;
  totalThisMonth: number; totalUsual: number; changes: CategoryChange[];
}

const signed = (n: number) => `${n >= 0 ? "+" : "−"}${fmtCAD(Math.abs(n))}`;

// Two stacked bars in one row: the purchases part and the purchase-size part.
function SplitBar({ c, scale }: { c: CategoryChange; scale: number }) {
  const w = (v: number) => `${(Math.abs(v) / scale) * 100}%`;
  const color = (v: number) => (v >= 0 ? "#EF4444" : "#10B981"); // spending up = red
  return (
    <div style={{ display: "flex", height: 8, gap: 2, marginTop: 4 }} aria-hidden>
      <div title="More or fewer purchases" style={{ width: w(c.frequencyEffect), background: color(c.frequencyEffect), opacity: 0.9, borderRadius: 2 }} />
      <div title="Bigger or smaller purchases" style={{ width: w(c.sizeEffect), background: color(c.sizeEffect), opacity: 0.5, borderRadius: 2 }} />
    </div>
  );
}

export default function SpendingChange() {
  const [result, setResult] = useState<SpendingChangeResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try { setResult(await api("/insights/spending-change")); }
    catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  };

  const top = result?.changes.slice(0, 8) ?? [];
  const scale = Math.max(1, ...top.map(c => Math.abs(c.frequencyEffect) + Math.abs(c.sizeEffect)));
  const total = result ? result.totalThisMonth - result.totalUsual : 0;

  return (
    <div className="ml-section-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ display: "flex", alignItems: "center", margin: 0 }}>
            Why did spending change?
            {result && (
              <ExplainNumber id="sc-method" label="How each change is split"
                formula="Change = (purchases now − usual purchases) × usual purchase size + purchases now × (purchase size now − usual size). The two parts always add up to the change."
                note="'Usual' is your average month over the six months before. A lasting rise is marked when every month since then has been above your usual range." />
            )}
          </h2>
          <p className="ml-section-desc" style={{ margin: "4px 0 0" }}>
            Compares last month with your usual month and separates buying more often from paying more each time.
          </p>
        </div>
        <button className="ml-run-btn budget" onClick={run} disabled={loading}>{loading ? "Analyzing…" : "Explain changes"}</button>
      </div>

      {error && <p className="error-msg">{error}</p>}

      {result && (
        <>
          <p className="insight-note">
            {fmtMonth(result.month)} spending was {fmtCAD(result.totalThisMonth)} against a usual {fmtCAD(result.totalUsual)}{" "}
            ({fmtMonth(result.baselineFrom)} – {fmtMonth(result.baselineTo)} average): <strong style={{ color: total > 0 ? "var(--danger)" : "var(--success)" }}>{signed(total)}</strong>.
            Savings contributions and debt payments are left out.
          </p>
          {top.length === 0
            ? <p className="insight-note">No category moved by more than $20.</p>
            : (
              <div style={{ display: "grid", gap: 10 }}>
                {top.map(c => (
                  <div key={c.category} style={{ borderBottom: "1px solid var(--border)", paddingBottom: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: "0.78rem" }}>
                      <strong>{c.category}</strong>
                      <span style={{ fontVariantNumeric: "tabular-nums", color: c.change > 0 ? "var(--danger)" : "var(--success)", fontWeight: 600 }}>
                        {signed(c.change)}{c.changePct !== null ? ` (${c.changePct > 0 ? "+" : ""}${Math.round(c.changePct)}%)` : " (new)"}
                      </span>
                    </div>
                    <SplitBar c={c} scale={scale} />
                    <div style={{ fontSize: "0.72rem", color: "var(--text-light)", marginTop: 4 }}>{c.explanation}</div>
                  </div>
                ))}
              </div>
            )}
          <p className="insight-note">Darker bar: buying more or less often. Lighter bar: paying more or less each time. Red means spending went up.</p>
        </>
      )}
    </div>
  );
}
