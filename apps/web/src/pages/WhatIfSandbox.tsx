// What-If Sandbox: change your salary, province, children, RRSP contribution
// or spending and see take-home pay, tax, the Canada Child Benefit, surplus
// and ten years of savings recalculated side by side with today.
import { useEffect, useState } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { api } from "../api";
import ExplainNumber from "../components/ExplainNumber";
import { fmtCAD, fmtCADShort } from "../utils/formatters";
import { PROVINCES } from "../utils/profile";
import "./Insights.css";

interface Household { grossAnnual: number; province: string; childAges: number[]; rrspAnnual: number; monthlySpending: number; }
interface Result {
  grossAnnual: number; incomeTax: number; cppEi: number; rrsp: number; takeHome: number; ccb: number;
  spending: number; surplus: number; saved: number; marginalRate: number; tenYearSavings: number;
}
interface Comparison { baseline: Result; scenario: Result; delta: Result; projection: { year: number; baseline: number; scenario: number }[]; }

const RRSP_MAX_2024 = 31560;
const ROWS: { key: keyof Result; label: string; goodWhenUp: boolean; pct?: boolean }[] = [
  { key: "grossAnnual", label: "Gross income", goodWhenUp: true },
  { key: "incomeTax", label: "Income tax", goodWhenUp: false },
  { key: "cppEi", label: "CPP/QPP and EI", goodWhenUp: false },
  { key: "rrsp", label: "RRSP contribution", goodWhenUp: true },
  { key: "takeHome", label: "Take-home pay", goodWhenUp: true },
  { key: "ccb", label: "Canada Child Benefit", goodWhenUp: true },
  { key: "spending", label: "Spending", goodWhenUp: false },
  { key: "surplus", label: "Surplus after spending", goodWhenUp: true },
  { key: "saved", label: "Saved per year (surplus + RRSP)", goodWhenUp: true },
  { key: "marginalRate", label: "Marginal tax rate", goodWhenUp: false, pct: true },
];

const money = (v: number, pct?: boolean) => (pct ? `${v.toFixed(1)}%` : fmtCAD(v));
const signed = (v: number, pct?: boolean) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${pct ? `${Math.abs(v).toFixed(1)} pts` : fmtCAD(Math.abs(v))}`;

export default function WhatIfSandbox() {
  const [baseline, setBaseline] = useState<Household | null>(null);
  const [scenario, setScenario] = useState<Household | null>(null);
  const [cmp, setCmp] = useState<Comparison | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api("/insights/what-if/baseline")
      .then((b: Household) => { setBaseline(b); setScenario(b); })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!baseline || !scenario) return;
    const t = setTimeout(() => {
      api("/insights/what-if", { method: "POST", body: JSON.stringify({ baseline, scenario }) })
        .then((c: Comparison) => { setCmp(c); setError(null); })
        .catch((e: Error) => setError(e.message));
    }, 200);
    return () => clearTimeout(t);
  }, [baseline, scenario]);

  if (!baseline || !scenario) return <div className="page-container"><p className="insight-note">{error ?? "Loading your household…"}</p></div>;

  const setS = (patch: Partial<Household>) => setScenario(s => s && { ...s, ...patch });
  const setB = (patch: Partial<Household>) => setBaseline(b => b && { ...b, ...patch });
  const rrspCap = Math.min(RRSP_MAX_2024, Math.round(scenario.grossAnnual * 0.18 / 500) * 500);

  const presets: { label: string; apply: () => void }[] = [
    { label: "10% raise", apply: () => setS({ grossAnnual: Math.round(baseline.grossAnnual * 1.1) }) },
    { label: "New baby", apply: () => setS({ childAges: [...scenario.childAges, 0] }) },
    { label: "Max out RRSP", apply: () => setS({ rrspAnnual: Math.min(RRSP_MAX_2024, Math.round(scenario.grossAnnual * 0.18)) }) },
    { label: "Spend 10% less", apply: () => setS({ monthlySpending: Math.round(baseline.monthlySpending * 0.9) }) },
    { label: "Reset", apply: () => setScenario(baseline) },
  ];

  return (
    <div className="page-container">
      <div className="page-header"><h1>What-If Sandbox</h1></div>
      <p className="insight-intro">
        Try a change before you make it. The left side is your household today (estimated from your transactions;
        adjust it if it's off). Change the right side and every number recalculates with the CRA's tax and Canada Child
        Benefit rules.
      </p>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <div className="section-card" style={{ flex: "1 1 280px", minWidth: 0 }}>
          <h2 className="insight-section-title">Today</h2>
          <div className="insight-controls" style={{ marginBottom: 0 }}>
            <div className="form-group"><label htmlFor="wi-b-gross">Gross salary</label>
              <input id="wi-b-gross" inputMode="decimal" value={baseline.grossAnnual} onChange={e => { const v = Number(e.target.value) || 0; setB({ grossAnnual: v }); setS({ grossAnnual: v }); }} /></div>
            <div className="form-group"><label htmlFor="wi-b-spend">Spending / month</label>
              <input id="wi-b-spend" inputMode="decimal" value={baseline.monthlySpending} onChange={e => { const v = Number(e.target.value) || 0; setB({ monthlySpending: v }); setS({ monthlySpending: v }); }} /></div>
            <div className="form-group"><label htmlFor="wi-b-kids">Children's ages</label>
              <input id="wi-b-kids" placeholder="e.g. 3, 8" value={baseline.childAges.join(", ")}
                onChange={e => { const ages = e.target.value.split(/[,\s]+/).filter(Boolean).map(Number).filter(n => Number.isFinite(n)); setB({ childAges: ages }); setS({ childAges: ages }); }} /></div>
          </div>
          <p className="insight-note">Province {PROVINCES.find(p => p.code === baseline.province)?.name ?? baseline.province}; RRSP {fmtCAD(baseline.rrspAnnual)}/year from your contributions.</p>
        </div>

        <div className="section-card" style={{ flex: "2 1 420px", minWidth: 0 }}>
          <h2 className="insight-section-title">What if…</h2>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
            {presets.map(p => <button key={p.label} type="button" className="btn btn-secondary" style={{ fontSize: "0.7rem", padding: "3px 10px" }} onClick={p.apply}>{p.label}</button>)}
          </div>
          <div className="insight-controls" style={{ marginBottom: 0 }}>
            <div className="form-group" style={{ flex: "1 1 220px" }}>
              <label htmlFor="wi-gross">Gross salary: {fmtCAD(scenario.grossAnnual)}</label>
              <input id="wi-gross" type="range" min={0} max={Math.max(300000, baseline.grossAnnual * 2)} step={1000} value={scenario.grossAnnual} onChange={e => setS({ grossAnnual: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label htmlFor="wi-prov">Province</label>
              <select id="wi-prov" value={scenario.province} onChange={e => setS({ province: e.target.value })}>
                {PROVINCES.map(p => <option key={p.code} value={p.code}>{p.name}</option>)}
              </select>
            </div>
            <div className="form-group" style={{ flex: "1 1 200px" }}>
              <label htmlFor="wi-rrsp">RRSP / year: {fmtCAD(Math.min(scenario.rrspAnnual, rrspCap))}</label>
              <input id="wi-rrsp" type="range" min={0} max={Math.max(rrspCap, 0)} step={500} value={Math.min(scenario.rrspAnnual, rrspCap)} onChange={e => setS({ rrspAnnual: Number(e.target.value) })} />
            </div>
            <div className="form-group" style={{ flex: "1 1 200px" }}>
              <label htmlFor="wi-spend">Spending / month: {fmtCAD(scenario.monthlySpending)}</label>
              <input id="wi-spend" type="range" min={0} max={Math.max(15000, baseline.monthlySpending * 2)} step={50} value={scenario.monthlySpending} onChange={e => setS({ monthlySpending: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label htmlFor="wi-kids">Children's ages</label>
              <input id="wi-kids" placeholder="e.g. 0, 3" value={scenario.childAges.join(", ")}
                onChange={e => setS({ childAges: e.target.value.split(/[,\s]+/).filter(Boolean).map(Number).filter(n => Number.isFinite(n)) })} />
            </div>
          </div>
        </div>
      </div>

      {error && <p className="error-msg">{error}</p>}

      {cmp && (
        <>
          <div className="section-card">
            <h2 className="insight-section-title" style={{ display: "flex", alignItems: "center" }}>
              Today vs what-if (per year)
              <ExplainNumber id="wi-method" label="How the comparison is calculated"
                formula="Take-home = gross − income tax − CPP/EI − RRSP. Surplus = take-home + Canada Child Benefit − spending. Saved = surplus (if positive) + RRSP."
                note="Tax uses the CRA's 2024 brackets and credits; the Canada Child Benefit uses the July 2026 – June 2027 table, with family income taken as this salary less the RRSP deduction (one earner)."
                sources={["craTaxRates", "craPayrollFormulas"]} />
            </h2>
            <div className="table-responsive">
              <table className="insight-table">
                <thead><tr><th /><th className="num">Today</th><th className="num">What-if</th><th className="num">Change</th></tr></thead>
                <tbody>
                  {ROWS.map(r => {
                    const d = cmp.delta[r.key];
                    const good = d === 0 ? null : (d > 0) === r.goodWhenUp;
                    return (
                      <tr key={r.key} style={r.key === "saved" ? { fontWeight: 600 } : undefined}>
                        <td>{r.label}</td>
                        <td className="num">{money(cmp.baseline[r.key], r.pct)}</td>
                        <td className="num">{money(cmp.scenario[r.key], r.pct)}</td>
                        <td className="num" style={{ color: good === null ? "var(--text-light)" : good ? "var(--success)" : "var(--danger)" }}>{d === 0 ? "—" : signed(d, r.pct)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="section-card">
            <h2 className="insight-section-title">Savings over ten years</h2>
            <div style={{ width: "100%", minWidth: 0 }}>
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={cmp.projection} margin={{ top: 10, right: 16, bottom: 4, left: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="year" tickFormatter={y => `Yr ${y}`} tick={{ fontSize: 10, fill: "var(--text-light)" }} />
                  <YAxis tickFormatter={fmtCADShort} tick={{ fontSize: 10, fill: "var(--text-light)" }} width={56} />
                  <Tooltip formatter={(v: any) => fmtCAD(Number(v))} labelFormatter={(y: any) => `Year ${y}`} contentStyle={{ background: "var(--bg-card)", border: "1px solid var(--border)", fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line dataKey="baseline" name="Today" stroke="#9CA3AF" strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line dataKey="scenario" name="What-if" stroke="#4f6396" strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="insight-note">
              What you save each year, invested at 5%. After ten years: {fmtCAD(cmp.baseline.tenYearSavings)} today vs{" "}
              {fmtCAD(cmp.scenario.tenYearSavings)} with the change ({signed(cmp.delta.tenYearSavings)}).
            </p>
          </div>
        </>
      )}
    </div>
  );
}
