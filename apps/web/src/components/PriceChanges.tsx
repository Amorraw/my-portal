// Price creep: recurring bills and subscriptions that went up and stayed up,
// with when it happened and what it costs per year. Loads on its own; shows
// nothing when there's nothing to report.
import { useEffect, useState } from "react";
import { api } from "../api";
import ExplainNumber from "./ExplainNumber";
import Icon from "./Icon";
import { fmtMoney } from "../utils/formatters";
import "../pages/Insights.css";

interface PriceChange {
  name: string; category: string; frequency: string;
  oldPrice: number; newPrice: number; increase: number; increasePct: number;
  since: string; yearlyImpact: number; charges: { date: string; amount: number }[];
}

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { month: "short", year: "numeric" });

// A tiny step chart of the recent charges, so the jump is visible at a glance.
function Steps({ charges }: { charges: { amount: number }[] }) {
  const w = 90, h = 22, max = Math.max(...charges.map(c => c.amount)), min = Math.min(...charges.map(c => c.amount));
  const y = (v: number) => (max === min ? h / 2 : h - 2 - ((v - min) / (max - min)) * (h - 4));
  const step = w / Math.max(1, charges.length - 1);
  const d = charges.map((c, i) => `${i === 0 ? "M" : "H"}${i * step}${i === 0 ? ` ${y(c.amount)}` : ` V${y(c.amount)}`}`).join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden style={{ display: "block" }}>
      <path d={d} fill="none" stroke="#EF4444" strokeWidth={1.5} />
    </svg>
  );
}

export default function PriceChanges() {
  const [changes, setChanges] = useState<PriceChange[] | null>(null);
  const [yearly, setYearly] = useState(0);

  useEffect(() => {
    api("/insights/price-changes")
      .then((d: { changes: PriceChange[]; yearlyImpact: number }) => { setChanges(d.changes); setYearly(d.yearlyImpact); })
      .catch(() => setChanges([]));
  }, []);

  if (!changes || changes.length === 0) return null;

  return (
    <div className="section-card" style={{ marginBottom: 12, borderLeft: "3px solid var(--danger)" }}>
      <h3 className="insight-section-title" style={{ display: "flex", alignItems: "center", margin: 0 }}>
        <Icon name="TrendingUp" size={15} inline />Price increases on your bills: {fmtMoney(yearly)} more a year
        <ExplainNumber id="pc-total" label="Price increases"
          formula="For each recurring bill: (price now − usual earlier price) × charges per year, added up."
          inputs={changes.map(c => ({ label: c.name, value: `+${fmtMoney(c.yearlyImpact)}/yr` }))}
          note="A price only counts as changed once the last two charges are both at the new level, and the rise is at least $1 and 3%." />
      </h3>
      <p className="insight-note" style={{ marginTop: 4 }}>
        Providers often raise prices quietly. Calling to ask for the old rate, or switching plans, is often worth it.
      </p>
      <div className="table-responsive">
        <table className="insight-table">
          <thead><tr><th>Bill</th><th>Recent charges</th><th className="num">Was</th><th className="num">Now</th><th>Since</th><th className="num">Extra per year</th></tr></thead>
          <tbody>
            {changes.map(c => (
              <tr key={c.name}>
                <td><strong>{c.name}</strong><div style={{ fontSize: "0.68rem", color: "var(--text-light)" }}>{c.category} · {c.frequency}</div></td>
                <td><Steps charges={c.charges} /></td>
                <td className="num">{fmtMoney(c.oldPrice)}</td>
                <td className="num" style={{ color: "var(--danger)", fontWeight: 600 }}>{fmtMoney(c.newPrice)} <span style={{ fontWeight: 400 }}>(+{Math.round(c.increasePct)}%)</span></td>
                <td>{fmtDate(c.since)}</td>
                <td className="num" style={{ fontWeight: 600 }}>+{fmtMoney(c.yearlyImpact)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
