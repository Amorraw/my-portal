// Interactive tax staircase: drag income along the federal + provincial
// brackets and see the marginal rate (the step you're on), the average rate
// (the smooth curve underneath), and what an RRSP contribution saves.
import { useEffect, useMemo, useState } from "react";
import {
  ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ReferenceArea, ResponsiveContainer, Legend,
} from "recharts";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import ExplainNumber from "./ExplainNumber";
import { fmtCAD, fmtCADShort, fmtPct } from "../utils/formatters";
import { PROVINCES } from "../utils/profile";
import "../pages/Insights.css";

interface StairStep { from: number; to: number; federal: number; provincial: number; combined: number; }
interface Staircase {
  province: string;
  steps: StairStep[];
  curve: { income: number; averageRate: number }[];
  selected: {
    income: number; rrsp: number; tax: number; averageRate: number;
    statutoryMarginal: { federal: number; provincial: number; combined: number };
    taxAfterRrsp: number; rrspSaving: number; rrspSavingRate: number;
  };
}

const MAX_INCOME = 250000;
const RRSP_MAX_2024 = 31560;

export default function TaxStaircase() {
  const { user } = useAuth();
  const [province, setProvince] = useState(user?.province ?? "ON");
  const [income, setIncome] = useState(95000);
  const [rrsp, setRrsp] = useState(5000);
  const [data, setData] = useState<Staircase | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      api(`/insights/tax-staircase?province=${province}&income=${income}&rrsp=${rrsp}`)
        .then((d: Staircase) => { if (!cancelled) { setData(d); setError(null); } })
        .catch((e: Error) => { if (!cancelled) setError(e.message); });
    }, 150);
    return () => { cancelled = true; clearTimeout(t); };
  }, [province, income, rrsp]);

  // One row per x position: the step's combined rate (drawn as a stepped area)
  // plus the average-rate curve.
  const chartData = useMemo(() => {
    if (!data) return [];
    const rows = new Map<number, { income: number; marginal?: number; average?: number }>();
    for (const s of data.steps) {
      rows.set(s.from, { ...(rows.get(s.from) ?? { income: s.from }), marginal: s.combined });
    }
    const last = data.steps[data.steps.length - 1];
    rows.set(last.to, { ...(rows.get(last.to) ?? { income: last.to }), marginal: last.combined });
    for (const p of data.curve) rows.set(p.income, { ...(rows.get(p.income) ?? { income: p.income }), average: p.averageRate });
    return [...rows.values()].sort((a, b) => a.income - b.income);
  }, [data]);

  // 18% of income up to the annual dollar limit: a quick ceiling for the slider.
  const rrspCap = Math.min(RRSP_MAX_2024, Math.round(income * 0.18 / 500) * 500) || 0;
  const sel = data?.selected;
  const provName = PROVINCES.find(p => p.code === province)?.name ?? province;

  return (
    <section className="section-card" style={{ marginBottom: 16 }}>
      <h2 className="insight-section-title">Tax-bracket staircase</h2>
      <p className="insight-note" style={{ marginTop: 0, marginBottom: 10 }}>
        Each step is a tax bracket: income inside it is taxed at that combined federal + {provName} rate. Only the
        dollars inside a step pay its rate, so moving up a bracket never lowers your take-home pay. The curve is your
        average rate, what you pay across all your income after basic credits.
      </p>

      <div className="insight-controls">
        <div className="form-group" style={{ minWidth: 240, flex: "1 1 240px" }}>
          <label htmlFor="ts-income">Employment income: {fmtCAD(income)}</label>
          <input id="ts-income" type="range" min={0} max={MAX_INCOME} step={1000} value={income} onChange={e => setIncome(Number(e.target.value))} />
        </div>
        <div className="form-group" style={{ minWidth: 200, flex: "1 1 200px" }}>
          <label htmlFor="ts-rrsp">RRSP contribution: {fmtCAD(Math.min(rrsp, rrspCap))}</label>
          <input id="ts-rrsp" type="range" min={0} max={Math.max(rrspCap, 0)} step={500} value={Math.min(rrsp, rrspCap)} onChange={e => setRrsp(Number(e.target.value))} disabled={rrspCap === 0} />
        </div>
        <div className="form-group">
          <label htmlFor="ts-province">Province</label>
          <select id="ts-province" value={province} onChange={e => setProvince(e.target.value)}>
            {PROVINCES.map(p => <option key={p.code} value={p.code}>{p.name}</option>)}
          </select>
        </div>
      </div>

      {error && <p className="error-msg">Couldn't load the tax brackets: {error}</p>}

      {sel && (
        <>
          <div className="summary-grid" data-popover-boundary>
            <div className="summary-card">
              <span className="summary-label-row"><span className="summary-label">Marginal rate</span>
                <ExplainNumber id="ts-marginal" label="Marginal rate"
                  formula="Federal bracket rate + provincial bracket rate at this income. Your next dollar of income is taxed at this rate."
                  inputs={[
                    { label: "Federal", value: fmtPct(sel.statutoryMarginal.federal) },
                    { label: provName, value: fmtPct(sel.statutoryMarginal.provincial) },
                  ]}
                  note={province === "ON" ? "Ontario's surtax can raise the effective provincial rate on higher incomes; the RRSP saving below includes it." : undefined}
                  sources={["craTaxRates"]} />
              </span>
              <span className="summary-value">{fmtPct(sel.statutoryMarginal.combined)}</span>
            </div>
            <div className="summary-card">
              <span className="summary-label-row"><span className="summary-label">Average rate</span>
                <ExplainNumber id="ts-average" label="Average rate"
                  formula="Federal + provincial income tax ÷ income"
                  inputs={[{ label: "Income tax", value: fmtCAD(sel.tax) }, { label: "Income", value: fmtCAD(sel.income) }]}
                  note="After the basic personal amounts, CPP/EI credits and the Canada Employment Amount. CPP and EI themselves are not included."
                  sources={["craTaxRates", "craPayrollFormulas"]} />
              </span>
              <span className="summary-value">{fmtPct(sel.averageRate)}</span>
            </div>
            <div className="summary-card">
              <span className="summary-label">Income tax / year</span>
              <span className="summary-value">{fmtCAD(sel.tax)}</span>
            </div>
            <div className="summary-card">
              <span className="summary-label-row"><span className="summary-label">RRSP tax saving</span>
                <ExplainNumber id="ts-rrsp" label="RRSP tax saving"
                  formula="Tax on your income − tax on your income minus the contribution"
                  inputs={[
                    { label: "Tax without RRSP", value: fmtCAD(sel.tax) },
                    { label: "Tax with RRSP", value: fmtCAD(sel.taxAfterRrsp) },
                    { label: "Saved per dollar", value: fmtPct(sel.rrspSavingRate) },
                  ]}
                  note="The deduction comes off the top of your income, so it saves at your highest rates first. Room is 18% of last year's income, up to $31,560 for 2024."
                  sources={["craRrspLimits"]} />
              </span>
              <span className="summary-value" style={{ color: "var(--success)" }}>{fmtCAD(sel.rrspSaving)}</span>
            </div>
          </div>

          <div className="insight-chart-scroll">
            <div style={{ width: "100%", minWidth: 0 }}>
              <ResponsiveContainer width="100%" height={300}>
                <ComposedChart data={chartData} margin={{ top: 10, right: 16, bottom: 4, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="income" type="number" domain={[0, MAX_INCOME]} tickFormatter={fmtCADShort}
                    tick={{ fontSize: 10, fill: "var(--text-light)" }} ticks={[0, 50000, 100000, 150000, 200000, 250000]} />
                  <YAxis tickFormatter={v => `${v}%`} tick={{ fontSize: 10, fill: "var(--text-light)" }} domain={[0, 60]} width={40} />
                  <Tooltip
                    formatter={(v: any, name: any) => [fmtPct(Number(v)), name]}
                    labelFormatter={(l: any) => `Income ${fmtCAD(Number(l))}`}
                    contentStyle={{ background: "var(--bg-card)", border: "1px solid var(--border)", fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {sel.rrsp > 0 && (
                    <ReferenceArea x1={sel.income - sel.rrsp} x2={sel.income} fill="#10B981" fillOpacity={0.18}
                      label={{ value: "RRSP deduction", position: "insideBottomRight", fontSize: 10, fill: "var(--text-light)" }} />
                  )}
                  <Area type="stepAfter" dataKey="marginal" name="Marginal rate (bracket)" stroke="#4f6396" fill="#4f6396" fillOpacity={0.15} connectNulls isAnimationActive={false} />
                  <Line type="monotone" dataKey="average" name="Average rate" stroke="#F59E0B" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
                  <ReferenceLine x={sel.income} stroke="var(--text)" strokeDasharray="4 3"
                    label={{ value: "You", position: "top", fontSize: 10, fill: "var(--text)" }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
          <p className="insight-note">
            2024 brackets from the CRA. The shaded band is the slice of income the RRSP deduction removes from tax; it
            comes off the top step first.
          </p>
        </>
      )}
    </section>
  );
}
