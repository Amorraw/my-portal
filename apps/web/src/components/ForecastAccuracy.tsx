// "How far can I trust these forecasts?" The ML service hides your last six
// months, forecasts them with the same model, and compares with what actually
// happened, next to a simple recent-average benchmark.
import { useState } from "react";
import { ComposedChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { api } from "../api";
import ExplainNumber from "./ExplainNumber";
import { fmtCAD, fmtCADShort, fmtMonth } from "../utils/formatters";
import "../pages/Insights.css";

interface CategoryResult {
  category: string; monthsUsed: number;
  modelError: number; baselineError: number; beatBaseline: boolean;
  months: string[]; actual: number[]; forecast: number[];
}
interface BacktestResult {
  holdoutMonths: number; testedFrom: string; testedTo: string;
  overall: { modelError: number; baselineError: number } | null;
  categories: CategoryResult[];
}

const grade = (err: number) => err <= 10 ? { label: "Very reliable", color: "var(--success)" }
  : err <= 25 ? { label: "Reliable", color: "var(--success)" }
  : err <= 50 ? { label: "Rough guide", color: "var(--warning)" }
  : { label: "Unreliable", color: "var(--danger)" };

export default function ForecastAccuracy() {
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<string>("");

  const run = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const d: { result: BacktestResult | null; message?: string } = await api("/insights/forecast-accuracy?holdout=6");
      setResult(d.result);
      setSelected(d.result?.categories[0]?.category ?? "");
      if (!d.result) setMessage(d.message ?? "No result.");
      else if (!d.result.categories.length) setMessage("No category has the 18+ months of history needed to test a 6-month forecast.");
    } catch (e: any) {
      setMessage(e.status === 502 ? "The ML service is starting up or unreachable; try again in a minute." : e.message);
    } finally {
      setLoading(false);
    }
  };

  const cat = result?.categories.find(c => c.category === selected);
  const chart = cat ? cat.months.map((m, i) => ({ month: fmtMonth(m), Actual: cat.actual[i], Forecast: cat.forecast[i] })) : [];

  return (
    <div className="ml-section-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ display: "flex", alignItems: "center", margin: 0 }}>
            How accurate are the forecasts?
            {result?.overall && (
              <ExplainNumber id="fa-error" label="Forecast error"
                formula="Total of |forecast − actual| over the hidden months ÷ total actual spending (WAPE). Lower is better."
                inputs={[
                  { label: "Months hidden and forecast", value: String(result.holdoutMonths) },
                  { label: "Forecast model error", value: `${result.overall.modelError}%` },
                  { label: "Recent-average benchmark", value: `${result.overall.baselineError}%` },
                ]}
                note="The benchmark simply repeats the average of the three months before the test. A forecast worth using should beat it." />
            )}
          </h2>
          <p className="ml-section-desc" style={{ margin: "4px 0 0" }}>
            Hides your last six complete months, forecasts them with the same model, and checks the guesses against what you actually
            spent. Savings and debt payments are left out; fixed bills like rent are easy to forecast, so variable categories are the real test.
          </p>
        </div>
        <button className="ml-run-btn forecast" onClick={run} disabled={loading}>{loading ? "Testing…" : "Test accuracy"}</button>
      </div>

      {message && <p className="insight-note">{message}</p>}

      {result?.overall && (
        <>
          <p className={`insight-warning ${result.overall.modelError <= result.overall.baselineError ? "insight-good" : ""}`}>
            Across all categories, forecasts for {fmtMonth(result.testedFrom)} – {fmtMonth(result.testedTo)} were off by{" "}
            <strong>{result.overall.modelError}%</strong> of actual spending ({grade(result.overall.modelError).label.toLowerCase()}).{" "}
            {result.overall.modelError <= result.overall.baselineError
              ? <>That beats simply repeating your recent average ({result.overall.baselineError}% off).</>
              : <>Simply repeating your recent average did better ({result.overall.baselineError}% off), so treat these forecasts as a rough guide.</>}
          </p>

          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <div className="table-responsive" style={{ flex: "1 1 320px", minWidth: 0 }}>
              <table className="insight-table">
                <thead><tr><th>Category</th><th className="num">Forecast error</th><th className="num">Benchmark</th><th>Verdict</th></tr></thead>
                <tbody>
                  {result.categories.map(c => {
                    const g = grade(c.modelError);
                    return (
                      <tr key={c.category} onClick={() => setSelected(c.category)} style={{ cursor: "pointer", background: c.category === selected ? "color-mix(in srgb, var(--primary) 8%, transparent)" : undefined }}>
                        <td>{c.category}</td>
                        <td className="num" style={{ color: g.color, fontWeight: 600 }}>±{c.modelError}%</td>
                        <td className="num" style={{ color: "var(--text-light)" }}>±{c.baselineError}%</td>
                        <td>{g.label}{c.baselineError < c.modelError ? " · benchmark better" : ""}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {cat && (
              <div style={{ flex: "1 1 320px", minWidth: 0 }}>
                <p className="insight-note" style={{ marginTop: 0 }}>{cat.category}: forecast vs what happened (click a row to switch)</p>
                <div style={{ width: "100%", minWidth: 0 }}>
                  <ResponsiveContainer width="100%" height={200}>
                    <ComposedChart data={chart} margin={{ top: 6, right: 10, bottom: 0, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="month" tick={{ fontSize: 10, fill: "var(--text-light)" }} />
                      <YAxis tickFormatter={fmtCADShort} tick={{ fontSize: 10, fill: "var(--text-light)" }} width={50} />
                      <Tooltip formatter={(v: any) => fmtCAD(Number(v))} contentStyle={{ background: "var(--bg-card)", border: "1px solid var(--border)", fontSize: 12 }} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line type="monotone" dataKey="Actual" stroke="#4f6396" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
                      <Line type="monotone" dataKey="Forecast" stroke="#15803d" strokeWidth={2} strokeDasharray="6 3" dot={{ r: 3 }} isAnimationActive={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
