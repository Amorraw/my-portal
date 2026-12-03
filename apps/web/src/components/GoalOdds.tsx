// Chance of reaching each goal on time, from 1,000 simulated futures that use
// your real month-to-month surplus. Each goal shows its odds, a fan of likely
// balances against the target, and the extra per month that gets it to 90%.
import { useEffect, useState } from "react";
import { ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer } from "recharts";
import { api } from "../api";
import ExplainNumber from "./ExplainNumber";
import { fmtCAD, fmtCADShort } from "../utils/formatters";
import "../pages/Insights.css";

interface Odds {
  id: string; name: string; months: number; contribution: number; contributionSource: "set" | "recommended";
  probability: number; medianAtTarget: number; p10AtTarget: number; p90AtTarget: number;
  extraFor90: number | null; fan: { month: number; p10: number; p50: number; p90: number }[]; growth: "savings" | "market";
}

const color = (p: number) => (p >= 80 ? "var(--success)" : p >= 50 ? "var(--warning)" : "var(--danger)");

function GoalCard({ g, target, noSurplus, avgSurplus }: { g: Odds; target: number; noSurplus: boolean; avgSurplus: number }) {
  const data = g.fan.map(f => ({ month: f.month, band: [f.p10, f.p90] as [number, number], median: f.p50 }));
  return (
    <div className="section-card" style={{ flex: "1 1 300px", minWidth: 0, marginBottom: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
        <strong style={{ fontSize: "0.8rem", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{g.name}</strong>
        <span style={{ fontSize: "1.1rem", fontWeight: 700, color: color(g.probability), fontVariantNumeric: "tabular-nums", display: "flex", alignItems: "center" }}>
          {Math.round(g.probability)}%
          <ExplainNumber id={`go-${g.id}`} label={`Chance of reaching ${g.name}`}
            formula="Share of 1,000 simulated futures in which the balance reaches the target by the target date."
            inputs={[
              { label: "Months left", value: String(g.months) },
              { label: g.contributionSource === "set" ? "Your monthly amount" : "Recommended monthly", value: fmtCAD(g.contribution) },
              { label: "Likely balance at target date", value: fmtCAD(g.medianAtTarget) },
              { label: "Bad case (10th percentile)", value: fmtCAD(g.p10AtTarget) },
              { label: "Growth", value: g.growth === "market" ? "~6%/yr with market swings" : "~3%/yr savings rate" },
            ]}
            note="A month's contribution is made only if that month's surplus allows, using your own last 12 months. Other goals compete for the same surplus, so odds for several goals together are lower than each alone." />
        </span>
      </div>
      <div style={{ width: "100%", minWidth: 0 }}>
        <ResponsiveContainer width="100%" height={130}>
          <ComposedChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="month" tick={{ fontSize: 9, fill: "var(--text-light)" }} tickFormatter={m => `${m}m`} />
            <YAxis tickFormatter={fmtCADShort} tick={{ fontSize: 9, fill: "var(--text-light)" }} width={46} />
            <Tooltip formatter={(v: any, n: any) => Array.isArray(v) ? [`${fmtCAD(v[0])} – ${fmtCAD(v[1])}`, n] : [fmtCAD(Number(v)), n]}
              labelFormatter={(m: any) => `Month ${m}`} contentStyle={{ background: "var(--bg-card)", border: "1px solid var(--border)", fontSize: 11 }} />
            <ReferenceLine y={target} ifOverflow="extendDomain" stroke="var(--text)" strokeDasharray="4 3" label={{ value: "Target", position: "insideTopLeft", fontSize: 9, fill: "var(--text)" }} />
            <Area dataKey="band" name="Likely range" stroke="none" fill="#4f6396" fillOpacity={0.18} isAnimationActive={false} />
            <Line dataKey="median" name="Most likely" stroke="#4f6396" strokeWidth={2} dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="insight-note" style={{ margin: "4px 0 0" }}>
        {g.extraFor90 === 0
          ? `On track at ${fmtCAD(g.contribution)}/month.`
          : g.extraFor90 === null
            ? (noSurplus
                ? "No surplus to contribute from yet."
                : <>Your surplus averages {fmtCAD(avgSurplus)}/month and some months have none, so saving more can't close the gap on its own. A later date or a smaller target would.</>)
            : <>Saving <strong>{fmtCAD(g.extraFor90)} more a month</strong> ({fmtCAD(g.contribution + g.extraFor90)} total) raises the chance to 90%.</>}
      </p>
    </div>
  );
}

export default function GoalOdds({ targets }: { targets: Record<string, number> }) {
  const [goals, setGoals] = useState<Odds[] | null>(null);
  const [months, setMonths] = useState(0);
  const [surpluses, setSurpluses] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api("/insights/goal-odds")
      .then((d: { goals: Odds[]; monthsOfHistory: number; surpluses: number[] }) => { setGoals(d.goals); setMonths(d.monthsOfHistory); setSurpluses(d.surpluses ?? []); })
      .catch((e: Error) => setError(e.message));
  }, [JSON.stringify(targets)]);

  if (error) return <p className="error-msg">Couldn't estimate goal odds: {error}</p>;
  if (!goals || goals.length === 0) return null;

  return (
    <div style={{ background: "var(--bg-card)", borderRadius: "0.75rem", padding: "1rem", marginBottom: "1rem", boxShadow: "var(--shadow)" }}>
      <h3 style={{ marginTop: 0, marginBottom: 4, fontSize: "1rem", color: "var(--text)" }}>Chance of reaching each goal on time</h3>
      <p className="insight-note" style={{ marginTop: 0 }}>
        1,000 simulated futures per goal, using your actual month-to-month surplus from the last {months} month{months === 1 ? "" : "s"}
        {" "}(tight months mean smaller contributions). The band is where the balance lands in 8 of 10 futures.
      </p>
      {surpluses.length > 0 && surpluses.every(s => s <= 0) && (
        <p className="insight-warning insight-danger">
          Spending was higher than income in every one of the last {months} months, so there was no surplus to put toward goals.
          These odds will rise as soon as income covers spending; Money Flow and Budgets show where the gap comes from.
        </p>
      )}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {goals.map(g => <GoalCard key={g.id} g={g} target={targets[g.id] ?? 0} noSurplus={surpluses.length > 0 && surpluses.every(s => s <= 0)}
          avgSurplus={surpluses.length ? surpluses.reduce((a, b) => a + b, 0) / surpluses.length : 0} />)}
      </div>
    </div>
  );
}
