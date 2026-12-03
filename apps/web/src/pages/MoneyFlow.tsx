// Money Flow: one picture of where the money goes. Income on the left, through
// "available each month", into spending groups and their largest categories.
// With a gross salary entered, it starts at gross pay and shows tax, CPP and EI.
import { useEffect, useMemo, useState } from "react";
import { ResponsiveContainer, Sankey, Tooltip } from "recharts";
import type { NodeProps, LinkProps } from "recharts/types/chart/Sankey";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import EmptyState from "../components/EmptyState";
import ExplainNumber from "../components/ExplainNumber";
import { fmtCAD, fmtPct } from "../utils/formatters";
import { PROVINCES } from "../utils/profile";
import { buildSankey, type MoneyFlowResponse, type NodeKind, type SankeyNode } from "../utils/moneyFlowSankey";
import "./Insights.css";

const GROUP_COLORS: Record<string, string> = {
  home: "#4f6396",
  living: "#10B981",
  work: "#8B5CF6",
  debt: "#F97316",
  tax: "#EF4444",
  lifestyle: "#F59E0B",
  savings: "#14B8A6",
  other: "#9CA3AF",
};
const KIND_COLORS: Partial<Record<NodeKind, string>> = {
  gross: "#64748B",
  deduction: "#EF4444",
  income: "#10B981",
  shortfall: "#DC2626",
  pool: "#4f6396",
  unallocated: "#84CC16",
};
const nodeColor = (n: SankeyNode) => (n.group ? GROUP_COLORS[n.group] : KIND_COLORS[n.kind]) ?? "#9CA3AF";

const PERIODS = [1, 3, 6, 12];

function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-CA", { month: "short", year: "numeric" });
}

export default function MoneyFlow() {
  const { user } = useAuth();
  const [months, setMonths] = useState(3);
  const [grossInput, setGrossInput] = useState("");
  const [province, setProvince] = useState(user?.province ?? "ON");
  const [flow, setFlow] = useState<MoneyFlowResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const gross = Number(grossInput.replace(/[^0-9.]/g, ""));
  const grossQuery = gross > 0 ? `&grossAnnual=${gross}&province=${province}` : "";

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    // Wait for typing to settle before recomputing the payroll split.
    const t = setTimeout(() => {
      api(`/insights/money-flow?months=${months}${grossQuery}`)
        .then((d: MoneyFlowResponse) => { if (!cancelled) setFlow(d); })
        .catch((e: Error) => { if (!cancelled) setError(e.message); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, grossQuery ? 400 : 0);
    return () => { cancelled = true; clearTimeout(t); };
  }, [months, grossQuery]);

  const built = useMemo(() => (flow ? buildSankey(flow) : null), [flow]);
  const hasData = !!flow && (flow.totalIncome > 0 || flow.totalOutflow > 0);

  // The busiest column sets the height; ~26px per node keeps labels from colliding.
  const chartHeight = useMemo(() => {
    if (!built) return 360;
    const perKind = (k: NodeKind[]) => built.nodes.filter(n => k.includes(n.kind)).length;
    return Math.max(360, 26 * Math.max(perKind(["category", "unallocated", "deduction"]), perKind(["group"]) * 2, perKind(["income", "shortfall", "gross"]) * 2));
  }, [built]);

  const renderNode = (props: NodeProps) => {
    const { x, y, width, height, payload } = props;
    const n = payload as unknown as SankeyNode;
    const color = nodeColor(n);
    // Labels sit to the right of every node except the pool and groups in the
    // middle, whose labels would cross their own links, so those go above.
    const middle = n.kind === "pool";
    const lx = middle ? x + width / 2 : x + width + 6;
    const ly = middle ? y - 6 : y + height / 2;
    return (
      <g>
        <rect x={x} y={y} width={width} height={Math.max(height, 1)} fill={color} rx={2} />
        <text x={lx} y={ly} textAnchor={middle ? "middle" : "start"} dominantBaseline={middle ? "auto" : "middle"}
          // A halo in the card colour keeps labels readable where they cross a band.
          style={{ fill: "var(--text)", fontSize: 11, stroke: "var(--bg-card)", strokeWidth: 3, paintOrder: "stroke", strokeLinejoin: "round" }}>
          <tspan style={{ fontWeight: 600 }}>{n.name}</tspan>
          <tspan style={{ fill: "var(--text-light)" }}> {fmtCAD(n.value)}</tspan>
        </text>
      </g>
    );
  };

  const renderLink = (props: LinkProps) => {
    const { sourceX, sourceY, sourceControlX, targetX, targetY, targetControlX, linkWidth, payload } = props;
    const target = payload.target as unknown as SankeyNode;
    const source = payload.source as unknown as SankeyNode;
    const color = nodeColor(target.kind === "pool" ? source : target);
    return (
      <path
        d={`M${sourceX},${sourceY}C${sourceControlX},${sourceY} ${targetControlX},${targetY} ${targetX},${targetY}`}
        fill="none" stroke={color} strokeOpacity={0.28} strokeWidth={Math.max(linkWidth, 1)}
      />
    );
  };

  const period = flow ? `${monthLabel(flow.periodStart)} – ${monthLabel(flow.periodEnd)}` : "";
  const net = flow ? flow.unallocated - flow.shortfall : 0;

  return (
    <div className="page-container">
      <div className="page-header"><h1>Money Flow</h1></div>
      <p className="insight-intro">
        Where your money goes each month, from the money coming in to the money going out. Each band's width is its
        dollar amount. Figures are monthly averages over complete months; transfers between your own accounts are
        counted once, as savings or debt payments, not as income.
      </p>

      <div className="section-card insight-controls">
        <div className="form-group">
          <label htmlFor="mf-period">Average over</label>
          <select id="mf-period" value={months} onChange={e => setMonths(Number(e.target.value))}>
            {PERIODS.map(p => <option key={p} value={p}>{p === 1 ? "Last month" : `Last ${p} months`}</option>)}
          </select>
        </div>
        <div className="form-group">
          <label htmlFor="mf-gross">Gross salary (optional, per year)</label>
          <input id="mf-gross" inputMode="decimal" placeholder="e.g. 85000" value={grossInput} onChange={e => setGrossInput(e.target.value)} />
        </div>
        <div className="form-group">
          <label htmlFor="mf-province">Province</label>
          <select id="mf-province" value={province} onChange={e => setProvince(e.target.value)}>
            {PROVINCES.map(p => <option key={p.code} value={p.code}>{p.name}</option>)}
          </select>
        </div>
        <p className="insight-note" style={{ flexBasis: "100%" }}>
          Enter your gross salary to start the diagram at gross pay and see income tax, CPP and EI taken off, using the
          CRA's 2024 payroll formulas.
        </p>
      </div>

      {error && <p className="error-msg">Couldn't load your money flow: {error}</p>}
      {loading && !flow && <p className="insight-note">Loading your money flow…</p>}

      {flow && !hasData && (
        <EmptyState icon="Waves" title="No transactions in this period"
          description="Money Flow needs at least one complete month of income and spending. Import a statement or add transactions, or choose a longer period." />
      )}

      {flow && hasData && built && (
        <>
          <div className="summary-grid" data-popover-boundary>
            <div className="summary-card">
              <span className="summary-label-row"><span className="summary-label">Money in / month</span>
                <ExplainNumber id="mf-in" label="Money in per month"
                  formula={`Average of the income you received each month, ${period}.`}
                  inputs={flow.incomeSources.slice(0, 5).map(s => ({ label: s.name, value: fmtCAD(s.monthly) }))}
                  note="Money moved in from your own accounts (savings contributions, card payments) is not counted as income." />
              </span>
              <span className="summary-value">{fmtCAD(flow.totalIncome)}</span>
            </div>
            <div className="summary-card">
              <span className="summary-label-row"><span className="summary-label">Money out / month</span>
                <ExplainNumber id="mf-out" label="Money out per month"
                  formula="Every spending group added together, savings and debt payments included."
                  inputs={flow.groups.map(g => ({ label: g.label, value: fmtCAD(g.monthly) }))} />
              </span>
              <span className="summary-value">{fmtCAD(flow.totalOutflow)}</span>
            </div>
            <div className="summary-card">
              <span className="summary-label-row"><span className="summary-label">Savings rate</span>
                <ExplainNumber id="mf-rate" label="Savings rate"
                  formula="Savings & investing ÷ money in × 100"
                  inputs={[
                    { label: "Savings & investing", value: fmtCAD(flow.groups.find(g => g.key === "savings")?.monthly ?? 0) },
                    { label: "Money in", value: fmtCAD(flow.totalIncome) },
                  ]}
                  note="Money simply left in your chequing account isn't counted; only money moved into savings or investments is."
                  sources={["fcac"]} />
              </span>
              <span className="summary-value">{fmtPct(flow.savingsRate)}</span>
            </div>
            <div className="summary-card">
              <span className="summary-label-row"><span className="summary-label">{net >= 0 ? "Left over / month" : "Shortfall / month"}</span>
                <ExplainNumber id="mf-net" label={net >= 0 ? "Left over per month" : "Shortfall per month"}
                  formula="Money in − money out"
                  inputs={[{ label: "Money in", value: fmtCAD(flow.totalIncome) }, { label: "Money out", value: fmtCAD(flow.totalOutflow) }]}
                  note={net >= 0
                    ? "This stayed in your accounts without being assigned to savings. Moving it to savings on payday stops it being spent."
                    : "Spending was larger than income, so the difference came out of savings or onto credit."} />
              </span>
              <span className="summary-value" style={{ color: net >= 0 ? "var(--success)" : "var(--danger)" }}>{fmtCAD(Math.abs(net))}</span>
            </div>
          </div>

          {built.payMismatch && (
            <p className="insight-warning">
              The CRA formulas put take-home pay on {fmtCAD(gross)} a year at about {fmtCAD(built.payMismatch.expectedNet)} a month,
              but your pay deposits average {fmtCAD(built.payMismatch.observedNet)}. The gap is usually workplace deductions
              (pension, benefits, union dues) or a different salary. The diagram uses your actual deposits for take-home pay.
            </p>
          )}

          <div className="section-card">
            <h2 className="insight-section-title">Where each dollar went, {period}</h2>
            <div className="insight-chart-scroll">
              <div className="insight-chart-inner" style={{ width: "100%", minWidth: 720 }}>
                <ResponsiveContainer width="100%" height={chartHeight}>
                  <Sankey
                    data={{ nodes: built.nodes, links: built.links }}
                    node={renderNode}
                    link={renderLink}
                    nodePadding={14}
                    nodeWidth={10}
                    sort={false}
                    margin={{ top: 22, right: 230, bottom: 10, left: 10 }}
                  >
                    <Tooltip formatter={(v: any) => fmtCAD(Number(v))} />
                  </Sankey>
                </ResponsiveContainer>
              </div>
            </div>
            <p className="insight-note">Hover a band to see its amount. Groups are ordered from bills you must pay to choices you make.</p>
          </div>

          <div className="section-card">
            <h2 className="insight-section-title">The same numbers as a table</h2>
            <div className="table-responsive">
              <table className="insight-table">
                <thead><tr><th>Group</th><th>Largest categories</th><th className="num">Per month</th><th className="num">Share of money in</th></tr></thead>
                <tbody>
                  {flow.groups.map(g => (
                    <tr key={g.key}>
                      <td><span className="swatch" style={{ background: GROUP_COLORS[g.key] }} />{g.label}</td>
                      <td>{g.categories.map(c => c.name).join(", ")}</td>
                      <td className="num">{fmtCAD(g.monthly)}</td>
                      <td className="num">{flow.totalIncome > 0 ? fmtPct((g.monthly / flow.totalIncome) * 100) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
