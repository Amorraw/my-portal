// Emergency Runway: how long your savings would last if your income stopped
// today, on current spending or essentials only, with or without EI.
import { useEffect, useState } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer, Legend } from "recharts";
import { api } from "../api";
import ExplainNumber from "../components/ExplainNumber";
import { fmtCAD, fmtCADShort } from "../utils/formatters";
import "./Insights.css";

interface RunwayCase { label: string; months: number | null; withEi: boolean; essentialsOnly: boolean; }
interface RunwayData {
  inputs: { savings: number; cash: number; tfsa: number; includeTfsa: boolean; monthlySpending: number; monthlyEssentials: number; gross: number; grossEstimated: boolean; eiWeeks: number };
  result: {
    eiWeekly: number; eiMonthly: number; eiMonths: number; cases: RunwayCase[];
    timeline: { month: number; spending: number; spendingEi: number; essentials: number; essentialsEi: number }[];
  };
}

const SERIES = [
  { key: "spending", label: "Current spending", color: "#EF4444", dash: "4 3" },
  { key: "spendingEi", label: "Current spending + EI", color: "#F59E0B", dash: undefined },
  { key: "essentials", label: "Essentials only", color: "#4f6396", dash: "4 3" },
  { key: "essentialsEi", label: "Essentials only + EI", color: "#10B981", dash: undefined },
] as const;

const fmtMonths = (m: number | null) => (m === null ? "3+ years" : m === 0 ? "None" : `${m.toFixed(1)} months`);

export default function EmergencyRunway() {
  const [gross, setGross] = useState<string | null>(null);
  const [eiWeeks, setEiWeeks] = useState(26);
  const [includeTfsa, setIncludeTfsa] = useState(false);
  const [data, setData] = useState<RunwayData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const q = `?eiWeeks=${eiWeeks}&includeTfsa=${includeTfsa}${gross !== null && gross !== "" ? `&gross=${Number(gross) || 0}` : ""}`;
    const t = setTimeout(() => {
      api(`/insights/runway${q}`)
        .then((d: RunwayData) => { setData(d); setError(null); if (gross === null) setGross(String(d.inputs.gross)); })
        .catch((e: Error) => setError(e.message));
    }, gross === null ? 0 : 300);
    return () => clearTimeout(t);
  }, [gross, eiWeeks, includeTfsa]);

  const best = data?.result.cases[3];
  const worst = data?.result.cases[0];
  // Cut the chart where the slowest-draining case runs out, so it isn't mostly empty months.
  const end = data ? Math.min(36, Math.ceil(Math.max(...data.result.cases.map(c => c.months ?? 36))) + 2) : 0;

  return (
    <div className="page-container">
      <div className="page-header"><h1>Emergency Runway</h1></div>
      <p className="insight-intro">
        If your income stopped today, how long would your savings last? Cutting back to essentials and claiming
        Employment Insurance both stretch it. Financial planners often suggest three to six months of essentials.
      </p>

      {error && <p className="error-msg">{error}</p>}

      {data && best && worst && (
        <>
          <div className="section-card insight-controls">
            <div className="form-group">
              <label htmlFor="er-gross">Gross salary for EI{data.inputs.grossEstimated ? " (estimated)" : ""}</label>
              <input id="er-gross" inputMode="decimal" value={gross ?? ""} onChange={e => setGross(e.target.value)} />
            </div>
            <div className="form-group" style={{ minWidth: 200 }}>
              <label htmlFor="er-weeks">Weeks of EI: {eiWeeks}</label>
              <input id="er-weeks" type="range" min={0} max={45} step={1} value={eiWeeks} onChange={e => setEiWeeks(Number(e.target.value))} />
            </div>
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: "0.74rem", whiteSpace: "nowrap", paddingBottom: 4 }}>
              <input type="checkbox" checked={includeTfsa} onChange={e => setIncludeTfsa(e.target.checked)} />
              Count my TFSA ({fmtCAD(data.inputs.tfsa)})
            </label>
            <p className="insight-note" style={{ flexBasis: "100%", margin: 0 }}>
              Regular EI lasts 14 to 45 weeks depending on your hours worked and where you live. TFSA withdrawals are tax-free
              and the room comes back next year, which makes a TFSA a reasonable emergency backstop.
            </p>
          </div>

          <div className="summary-grid" data-popover-boundary>
            <div className="summary-card">
              <span className="summary-label">Savings you could use</span>
              <span className="summary-value">{fmtCAD(data.inputs.savings)}</span>
              <span className="summary-change" style={{ color: "var(--text-light)" }}>
                Chequing and savings{data.inputs.includeTfsa ? " + TFSA" : ""}
              </span>
            </div>
            <div className="summary-card">
              <span className="summary-label-row"><span className="summary-label">Spending / month</span>
                <ExplainNumber id="er-spend" label="Monthly spending"
                  formula="Average of the last three complete months, not counting money moved into savings or credit-card payments for purchases already counted."
                  inputs={[{ label: "All spending", value: fmtCAD(data.inputs.monthlySpending) }, { label: "Essentials only", value: fmtCAD(data.inputs.monthlyEssentials) }]}
                  note="Essentials are home and utilities, everyday living, work and childcare, taxes and debt payments. Restaurants, shopping, travel and other lifestyle spending are left out." />
              </span>
              <span className="summary-value">{fmtCAD(data.inputs.monthlySpending)}</span>
              <span className="summary-change" style={{ color: "var(--text-light)" }}>{fmtCAD(data.inputs.monthlyEssentials)} essentials</span>
            </div>
            <div className="summary-card">
              <span className="summary-label-row"><span className="summary-label">EI benefit</span>
                <ExplainNumber id="er-ei" label="EI benefit"
                  formula="55% of your average weekly insurable earnings, up to $668 a week, after a one-week waiting period."
                  inputs={[
                    { label: "Gross salary used", value: fmtCAD(data.inputs.gross) },
                    { label: "Per week", value: fmtCAD(data.result.eiWeekly) },
                    { label: "Per month", value: fmtCAD(data.result.eiMonthly) },
                    { label: "For", value: `${data.inputs.eiWeeks} weeks` },
                  ]}
                  note="EI is taxable income, so you'd keep somewhat less. 2024 maximum insurable earnings: $63,200."
                  sources={["craEi"]} />
              </span>
              <span className="summary-value">{fmtCAD(data.result.eiMonthly)}<span style={{ fontSize: "0.7rem", fontWeight: 400 }}>/mo</span></span>
            </div>
            <div className="summary-card">
              <span className="summary-label">Runway</span>
              <span className="summary-value" style={{ color: (worst.months ?? 99) < 3 ? "var(--danger)" : "var(--success)" }}>{fmtMonths(worst.months)}</span>
              <span className="summary-change" style={{ color: "var(--text-light)" }}>{fmtMonths(best.months)} on essentials + EI</span>
            </div>
          </div>

          <div className="section-card">
            <h2 className="insight-section-title">Savings balance if income stopped today</h2>
            {data.inputs.savings <= 0
              ? <p className="insight-warning insight-danger">There are no savings to draw on right now, so any loss of income would mean borrowing from day one. Building even one month of essentials is the first step.</p>
              : (
                <>
                  <div style={{ width: "100%", minWidth: 0 }}>
                    <ResponsiveContainer width="100%" height={280}>
                      <LineChart data={data.result.timeline.slice(0, end + 1)} margin={{ top: 10, right: 16, bottom: 4, left: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="month" tickFormatter={m => `${m}m`} tick={{ fontSize: 10, fill: "var(--text-light)" }} />
                        <YAxis tickFormatter={fmtCADShort} tick={{ fontSize: 10, fill: "var(--text-light)" }} width={56} />
                        <Tooltip formatter={(v: any) => fmtCAD(Number(v))} labelFormatter={(m: any) => `Month ${m}`}
                          contentStyle={{ background: "var(--bg-card)", border: "1px solid var(--border)", fontSize: 12 }} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <ReferenceLine y={0} stroke="var(--danger)" />
                        {SERIES.map(s => <Line key={s.key} dataKey={s.key} name={s.label} stroke={s.color} strokeDasharray={s.dash} strokeWidth={2} dot={false} isAnimationActive={false} />)}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="table-responsive">
                    <table className="insight-table">
                      <thead><tr><th>Case</th><th className="num">Savings last</th></tr></thead>
                      <tbody>{data.result.cases.map(c => <tr key={c.label}><td>{c.label}</td><td className="num">{fmtMonths(c.months)}</td></tr>)}</tbody>
                    </table>
                  </div>
                </>
              )}
          </div>
        </>
      )}
    </div>
  );
}
