// Cash-Flow Forecast: the chequing balance over the coming weeks as a likely
// range, with paydays and bills marked, and the chance of dipping below $0.
import { useEffect, useMemo, useState } from "react";
import {
  ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer, Legend,
} from "recharts";
import { api } from "../api";
import EmptyState from "../components/EmptyState";
import ExplainNumber from "../components/ExplainNumber";
import { fmtCAD, fmtCADShort, fmtPct } from "../utils/formatters";
import "./Insights.css";

interface ForecastEvent { date: string; name: string; amount: number; type: "income" | "expense"; }
interface ForecastDay { date: string; p10: number; p50: number; p90: number; belowZero: number; events: ForecastEvent[]; }
interface Forecast {
  startBalance: number; horizonDays: number; runs: number;
  days: ForecastDay[];
  overdraftProbability: number;
  lowest: { date: string; p50: number; p10: number };
  nextPayday: string | null;
  riskDriver: ForecastEvent | null;
  scheduled: ForecastEvent[];
  everydaySpending: { dailyAverage: number; daysSampled: number };
}

const fmtDay = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric" });
};
const shortDay = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
};

function riskLevel(p: number): { label: string; cls: string } {
  if (p >= 50) return { label: "High", cls: "insight-danger" };
  if (p >= 15) return { label: "Moderate", cls: "" };
  return { label: "Low", cls: "insight-good" };
}

export default function CashFlowForecast() {
  const [days, setDays] = useState(45);
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [accounts, setAccounts] = useState<{ name: string; balance: number }[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api(`/insights/cash-flow-forecast?days=${days}`)
      .then((d: { forecast: Forecast | null; accounts?: { name: string; balance: number }[]; message?: string }) => {
        if (cancelled) return;
        setForecast(d.forecast);
        setAccounts(d.accounts ?? []);
        setMessage(d.forecast ? null : d.message ?? null);
      })
      .catch((e: Error) => { if (!cancelled) setMessage(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [days]);

  const chartData = useMemo(() => {
    if (!forecast) return [];
    const today = { date: "Today", band: [forecast.startBalance, forecast.startBalance] as [number, number], median: forecast.startBalance };
    return [today, ...forecast.days.map(d => ({ date: shortDay(d.date), band: [d.p10, d.p90] as [number, number], median: d.p50, iso: d.date }))];
  }, [forecast]);

  const eventDays = useMemo(() => {
    if (!forecast) return [];
    const seen = new Map<string, ForecastEvent[]>();
    forecast.scheduled.forEach(e => seen.set(e.date, [...(seen.get(e.date) ?? []), e]));
    return [...seen.entries()];
  }, [forecast]);

  const risk = forecast ? riskLevel(forecast.overdraftProbability) : null;

  return (
    <div className="page-container">
      <div className="page-header"><h1>Cash-Flow Forecast</h1></div>
      <p className="insight-intro">
        Your chequing balance over the coming weeks. Paydays and bills that repeat are placed on their next dates;
        everyday spending is simulated from your own recent days, 1,000 times, to show a likely range and the chance
        of dipping below $0.
      </p>

      <div className="section-card insight-controls">
        <div className="form-group">
          <label htmlFor="cf-days">Look ahead</label>
          <select id="cf-days" value={days} onChange={e => setDays(Number(e.target.value))}>
            {[30, 45, 60, 90].map(d => <option key={d} value={d}>{d} days</option>)}
          </select>
        </div>
        {accounts.length > 0 && (
          <p className="insight-note" style={{ margin: 0 }}>
            Forecasting {accounts.map(a => a.name).join(", ")}.
          </p>
        )}
      </div>

      {loading && !forecast && <p className="insight-note">Running the forecast…</p>}
      {message && !forecast && <EmptyState icon="CalendarClock" title="No forecast yet" description={message} />}

      {forecast && risk && (
        <>
          <div className="summary-grid" data-popover-boundary>
            <div className="summary-card">
              <span className="summary-label">Balance today</span>
              <span className="summary-value">{fmtCAD(forecast.startBalance)}</span>
            </div>
            <div className="summary-card">
              <span className="summary-label-row"><span className="summary-label">Chance of going below $0</span>
                <ExplainNumber id="cf-prob" label="Chance of going below $0"
                  formula={`Share of ${forecast.runs.toLocaleString()} simulated futures in which the balance drops below $0 at least once in the next ${forecast.horizonDays} days.`}
                  inputs={[
                    { label: "Balance today", value: fmtCAD(forecast.startBalance) },
                    { label: "Scheduled items", value: String(forecast.scheduled.length) },
                    { label: "Everyday spending / day", value: fmtCAD(forecast.everydaySpending.dailyAverage) },
                    { label: "Days of history sampled", value: String(forecast.everydaySpending.daysSampled) },
                  ]}
                  note="Each simulated day draws a real day of your past everyday spending at random, so busy and quiet days show up as often as they did." />
              </span>
              <span className="summary-value" style={{ color: forecast.overdraftProbability >= 15 ? "var(--danger)" : "var(--success)" }}>
                {fmtPct(forecast.overdraftProbability)}
              </span>
            </div>
            <div className="summary-card">
              <span className="summary-label-row"><span className="summary-label">Lowest point</span>
                <ExplainNumber id="cf-low" label="Lowest point"
                  formula="The day with the lowest 10th-percentile balance: in 9 out of 10 simulated futures the balance stays above this."
                  inputs={[
                    { label: "Date", value: fmtDay(forecast.lowest.date) },
                    { label: "Likely (median)", value: fmtCAD(forecast.lowest.p50) },
                    { label: "Bad case (10th percentile)", value: fmtCAD(forecast.lowest.p10) },
                  ]} />
              </span>
              <span className="summary-value" style={{ color: forecast.lowest.p10 < 0 ? "var(--danger)" : "var(--text)" }}>
                {fmtCAD(forecast.lowest.p50)} <span style={{ fontSize: "0.7rem", fontWeight: 400, color: "var(--text-light)" }}>{shortDay(forecast.lowest.date)}</span>
              </span>
            </div>
            <div className="summary-card">
              <span className="summary-label">Next payday</span>
              <span className="summary-value">{forecast.nextPayday ? fmtDay(forecast.nextPayday) : "None found"}</span>
            </div>
          </div>

          <p className={`insight-warning ${risk.cls}`}>
            {forecast.startBalance < 0
              ? <><strong>Already overdrawn.</strong> Your chequing balance is {fmtCAD(forecast.startBalance)} today, so you're likely
                  paying overdraft interest or fees now.{" "}
                  {forecast.days[forecast.days.length - 1].p50 > forecast.startBalance
                    ? "The forecast shows it slowly recovering."
                    : "The forecast shows it getting deeper, not recovering."}{" "}
                  Covering the gap from savings or a lower-rate line of credit usually costs less than overdraft.</>
              : <><strong>{risk.label} risk.</strong>{" "}
            {forecast.overdraftProbability < 1
              ? `Your balance stays above $0 in every simulated future for the next ${forecast.horizonDays} days.`
              : <>In {fmtPct(forecast.overdraftProbability)} of simulated futures your balance goes below $0
                {forecast.riskDriver ? <>, mostly because <strong>{forecast.riskDriver.name}</strong> ({fmtCAD(forecast.riskDriver.amount)}) is due {fmtDay(forecast.riskDriver.date)}</> : null}.
                {forecast.nextPayday ? <> Moving money in before then, or asking to move the bill's date closer to payday ({fmtDay(forecast.nextPayday)}), avoids NSF fees and overdraft interest.</> : null}</>}
              </>}
          </p>

          <div className="section-card">
            <h2 className="insight-section-title">Projected balance</h2>
            <div style={{ width: "100%", minWidth: 0 }}>
              <ResponsiveContainer width="100%" height={300}>
                <ComposedChart data={chartData} margin={{ top: 10, right: 16, bottom: 4, left: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: "var(--text-light)" }} interval={Math.max(0, Math.floor(chartData.length / 9))} />
                  <YAxis tickFormatter={fmtCADShort} tick={{ fontSize: 10, fill: "var(--text-light)" }} width={56} />
                  <Tooltip
                    contentStyle={{ background: "var(--bg-card)", border: "1px solid var(--border)", fontSize: 12 }}
                    formatter={(v: any, name: any) => Array.isArray(v) ? [`${fmtCAD(v[0])} – ${fmtCAD(v[1])}`, name] : [fmtCAD(Number(v)), name]} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <ReferenceLine y={0} stroke="#EF4444" strokeDasharray="4 3" label={{ value: "$0", position: "insideLeft", fontSize: 10, fill: "#EF4444" }} />
                  {eventDays.map(([iso, evs]) => {
                    const income = evs.some(e => e.type === "income");
                    return <ReferenceLine key={iso} x={shortDay(iso)} stroke={income ? "#10B981" : "#F59E0B"} strokeOpacity={0.5} />;
                  })}
                  <Area type="monotone" dataKey="band" name="Likely range (10th–90th percentile)" stroke="none" fill="#4f6396" fillOpacity={0.18} isAnimationActive={false} />
                  <Line type="monotone" dataKey="median" name="Most likely balance" stroke="#4f6396" strokeWidth={2} dot={false} isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <p className="insight-note">Green lines are paydays, amber lines are scheduled bills. The shaded band is where the balance lands in 8 of 10 simulated futures.</p>
          </div>

          <div className="section-card">
            <h2 className="insight-section-title">Scheduled in the next {forecast.horizonDays} days</h2>
            {forecast.scheduled.length === 0
              ? <p className="insight-note">No repeating pay or bills were found in your chequing history.</p>
              : (
                <div className="table-responsive">
                  <table className="insight-table">
                    <thead><tr><th>Date</th><th>Item</th><th className="num">Amount</th></tr></thead>
                    <tbody>
                      {forecast.scheduled.map((e, i) => (
                        <tr key={`${e.date}-${e.name}-${i}`}>
                          <td>{fmtDay(e.date)}</td>
                          <td>{e.name}</td>
                          <td className="num" style={{ color: e.type === "income" ? "var(--success)" : "var(--text)" }}>
                            {e.type === "income" ? "+" : "−"}{fmtCAD(e.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            <p className="insight-note">
              Found automatically from items that repeat on a regular schedule with a steady amount. Pay on the 15th and the
              last day of the month is recognised as twice-monthly. One-off income isn't counted, so the forecast errs on the
              cautious side.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
