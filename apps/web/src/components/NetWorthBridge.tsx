// Net-worth bridge: a waterfall from last period's net worth to this one, with
// each bar the part of the change that came from cash, investing, market
// growth, property or each kind of debt. The bars always add up to the change.
import { useEffect, useState } from "react";
import { api } from "../api";
import { WaterfallChart, type WaterfallEntry } from "./charts";
import ExplainNumber from "./ExplainNumber";
import { fmtCAD } from "../utils/formatters";
import "../pages/Insights.css";

interface BridgeItem { key: string; label: string; value: number; }
interface Bridge {
  from: string; to: string;
  startNetWorth: number; endNetWorth: number; change: number;
  items: BridgeItem[];
  contributions: number;
}

const ITEM_HELP: Record<string, string> = {
  cash: "Change in chequing and savings balances.",
  contributions: "Money you moved into TFSA, RRSP, FHSA, RESP or other investment accounts.",
  growth: "Change in investment balances beyond what you contributed: market gains or losses, dividends and interest.",
  realEstate: "Change in the recorded value of your properties.",
  otherAssets: "Change in other assets you track.",
  mortgages: "Mortgage paid down (positive) or added (negative).",
  creditCard: "Credit-card balances paid down (positive) or grown (negative).",
  loans: "Loans paid down (positive) or added (negative).",
  otherLiabilities: "Other debts paid down (positive) or added (negative).",
  unexplained: "Differences between the saved totals and their breakdown, usually rounding or an account that isn't categorised.",
};

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" });

export default function NetWorthBridge() {
  const [months, setMonths] = useState(1);
  const [bridge, setBridge] = useState<Bridge | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api(`/insights/net-worth-bridge?months=${months}`)
      .then((d: { bridge: Bridge | null; message?: string }) => {
        if (cancelled) return;
        setBridge(d.bridge);
        setMessage(d.bridge ? null : d.message ?? "Not enough history yet.");
      })
      .catch((e: Error) => { if (!cancelled) setMessage(e.message); });
    return () => { cancelled = true; };
  }, [months]);

  const data: WaterfallEntry[] = bridge
    ? [
        { name: "Start", value: bridge.startNetWorth, type: "total", color: "#64748B" },
        ...bridge.items.map(i => ({ name: i.label, value: i.value })),
        { name: "Now", value: bridge.endNetWorth, type: "total", color: "#4f6396" },
      ]
    : [];

  return (
    <div className="trends-card">
      <div className="trends-header">
        <h3 style={{ display: "flex", alignItems: "center" }}>
          What changed your net worth
          {bridge && (
            <ExplainNumber id="nw-bridge" label="Net-worth bridge"
              formula="Ending net worth = starting net worth + every change below. Asset increases and debt paid down push it up; the rest pull it down."
              inputs={bridge.items.map(i => ({ label: i.label, value: `${i.value >= 0 ? "+" : "−"}${fmtCAD(Math.abs(i.value))}` }))}
              note="Paying down debt from cash moves money between two lines and doesn't change net worth by itself; the change comes from income, spending and market moves." />
          )}
        </h3>
        <select value={months} onChange={e => setMonths(Number(e.target.value))} aria-label="Bridge period">
          <option value={1}>Last month</option>
          <option value={3}>Last 3 months</option>
          <option value={6}>Last 6 months</option>
          <option value={12}>Last year</option>
        </select>
      </div>

      {message && <p className="insight-note">{message}</p>}

      {bridge && (
        <>
          <p className="insight-note" style={{ marginTop: 0 }}>
            {fmtDate(bridge.from)} to {fmtDate(bridge.to)}: net worth went from {fmtCAD(bridge.startNetWorth)} to{" "}
            {fmtCAD(bridge.endNetWorth)}, a change of{" "}
            <strong style={{ color: bridge.change >= 0 ? "var(--success)" : "var(--danger)" }}>
              {bridge.change >= 0 ? "+" : "−"}{fmtCAD(Math.abs(bridge.change))}
            </strong>.
          </p>
          <div className="insight-chart-scroll">
            <div style={{ minWidth: Math.max(480, data.length * 70) }}>
              <WaterfallChart data={data} height={260} baseline="fit" formatY={fmtCAD} />
            </div>
          </div>
          <p className="insight-note">The axis is zoomed to the change, so it doesn't start at $0.</p>
          <div className="table-responsive" style={{ marginTop: 8 }}>
            <table className="insight-table">
              <thead><tr><th>Change</th><th>What it means</th><th className="num">Effect</th></tr></thead>
              <tbody>
                {bridge.items.map(i => (
                  <tr key={i.key}>
                    <td>{i.label}</td>
                    <td style={{ color: "var(--text-light)" }}>{ITEM_HELP[i.key]}</td>
                    <td className="num" style={{ color: i.value >= 0 ? "var(--success)" : "var(--danger)" }}>
                      {i.value >= 0 ? "+" : "−"}{fmtCAD(Math.abs(i.value))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
