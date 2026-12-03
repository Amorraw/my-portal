// Credit Score Optimizer: plan month-by-month paydowns of cards, lines of credit and loans
// to improve CreditVision-style utilization factors, projected in 3-month blocks up to 18 months.
import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine,
} from "recharts";
import { useAuth } from "../AuthContext";
import { useFinancialData } from "../contexts/FinancialDataContext";
import { fmtCAD, fmtMonth } from "../utils/formatters";
import { AXIS_STYLE, TOOLTIP_STYLE } from "../components/charts";
import {
  simulate, totalMinimums, paydownToTarget, overallUtilization, planToCsv, isRevolving, adjustmentAmount,
} from "../utils/creditOptimizer";
import type { CreditAccount, Adjustment, Strategy, OptimizerSettings, AccountKind } from "../utils/creditOptimizer";
import "./CreditScoreOptimizer.css";

const STRATEGY_LABELS: Record<Strategy, string> = {
  score: "Maximize score",
  balanced: "Balanced (score + interest)",
  avalanche: "Lowest interest (avalanche)",
  minimums: "Minimums only",
};

const STRATEGY_HELP: Record<Strategy, string> = {
  score: "Spends each extra dollar where it buys the biggest utilization improvement — pushing cards and your overall total under the 90/75/50/30/10% bands — then clears high-APR debt.",
  balanced: "Gets every card and your total under 30% first (the biggest score bands), then sends the rest to the highest interest rate.",
  avalanche: "Highest APR first. Saves the most interest, but may leave a single card maxed out longer.",
  minimums: "Baseline: only minimum payments. Use it to see what doing nothing costs.",
};

const KIND_LABELS: Record<AccountKind, string> = {
  "credit-card": "Credit card",
  "line-of-credit": "Line of credit",
  loan: "Loan",
};

const HORIZONS = [3, 6, 9, 12, 15, 18];

interface SavedState {
  accounts: CreditAccount[];
  adjustments: Adjustment[];
  settings: Omit<OptimizerSettings, "startDate">;
}

const DEFAULT_SETTINGS: SavedState["settings"] = {
  monthlyBudget: 500,
  strategy: "score",
  months: 18,
  currentScore: 680,
};

const uid = () => Math.random().toString(36).slice(2, 10);
const pct = (n: number, d = 1) => `${(n * 100).toFixed(d)}%`;
const num = (v: string) => (v === "" ? 0 : Number(v));

function utilClass(u: number): string {
  if (u < 0.1) return "util-good";
  if (u < 0.3) return "util-ok";
  if (u < 0.5) return "util-warn";
  return "util-bad";
}

function blankAccount(kind: AccountKind = "credit-card"): CreditAccount {
  return {
    id: uid(), name: kind === "loan" ? "New loan" : kind === "line-of-credit" ? "New line of credit" : "New card",
    kind, limit: 0, balance: 0, apr: kind === "credit-card" ? 19.99 : kind === "line-of-credit" ? 9.5 : 7.5,
    minPayment: 0, statementDay: 15, monthlySpend: 0,
  };
}

export default function CreditScoreOptimizer() {
  const { user } = useAuth();
  const { debts } = useFinancialData();
  const storageKey = `persfin.creditOptimizer.${user?.id ?? "anon"}`;

  const [state, setState] = useState<SavedState>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) return { settings: DEFAULT_SETTINGS, adjustments: [], accounts: [], ...JSON.parse(raw) };
    } catch { /* ignore corrupt storage */ }
    return { accounts: [], adjustments: [], settings: DEFAULT_SETTINGS };
  });
  const [block, setBlock] = useState(0);
  const [adjDraft, setAdjDraft] = useState<Omit<Adjustment, "id">>({
    accountIds: [], mode: "percent", value: 10, startMonth: 1, recurring: false,
  });

  useEffect(() => { localStorage.setItem(storageKey, JSON.stringify(state)); }, [state, storageKey]);

  const { accounts, adjustments, settings } = state;
  const setSettings = (patch: Partial<SavedState["settings"]>) =>
    setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  const updateAccount = (id: string, patch: Partial<CreditAccount>) =>
    setState((s) => ({ ...s, accounts: s.accounts.map((a) => (a.id === id ? { ...a, ...patch } : a)) }));
  const removeAccount = (id: string) =>
    setState((s) => ({
      ...s,
      accounts: s.accounts.filter((a) => a.id !== id),
      adjustments: s.adjustments
        .map((j) => ({ ...j, accountIds: j.accountIds.filter((x) => x !== id) }))
        .filter((j) => j.accountIds.length),
    }));
  const addAccount = (kind: AccountKind) => setState((s) => ({ ...s, accounts: [...s.accounts, blankAccount(kind)] }));

  // Pull existing Debts into the optimizer (limit defaults to principal — edit it to the real limit)
  const importDebts = () => {
    const existing = new Set(accounts.map((a) => a.sourceDebtId).filter(Boolean));
    const fresh: CreditAccount[] = debts
      .filter((d) => !existing.has(d._id) && d.type !== "mortgage")
      .map((d) => {
        const kind: AccountKind = d.type === "credit-card" ? "credit-card" : d.type === "other" ? "line-of-credit" : "loan";
        const day = d.dueDate ? new Date(d.dueDate).getDate() : 15;
        return {
          id: uid(), sourceDebtId: d._id, name: d.name, kind,
          limit: Math.max(d.principal, d.currentBalance), balance: d.currentBalance,
          apr: d.interestRate, minPayment: d.minimumPayment,
          // Statement usually closes ~21 days before the due date
          statementDay: ((day + 9) % 28) + 1, monthlySpend: 0,
        };
      });
    setState((s) => ({ ...s, accounts: [...s.accounts, ...fresh] }));
  };

  const loadExample = () => setState((s) => ({
    ...s,
    accounts: [
      { id: uid(), name: "Visa", kind: "credit-card", limit: 5000, balance: 4200, apr: 20.99, minPayment: 126, statementDay: 8, monthlySpend: 300 },
      { id: uid(), name: "Mastercard", kind: "credit-card", limit: 2000, balance: 1900, apr: 19.99, minPayment: 57, statementDay: 22, monthlySpend: 0 },
      { id: uid(), name: "Store card", kind: "credit-card", limit: 1000, balance: 350, apr: 29.99, minPayment: 25, statementDay: 3, monthlySpend: 0 },
      { id: uid(), name: "Bank LOC", kind: "line-of-credit", limit: 10000, balance: 6500, apr: 9.45, minPayment: 120, statementDay: 28, monthlySpend: 0 },
      { id: uid(), name: "Car loan", kind: "loan", limit: 22000, balance: 14800, apr: 6.9, minPayment: 430, statementDay: 15, monthlySpend: 0 },
    ],
    settings: { ...s.settings, monthlyBudget: 1600 },
  }));

  const addAdjustment = () => {
    if (!adjDraft.accountIds.length || adjDraft.value <= 0) return;
    setState((s) => ({ ...s, adjustments: [...s.adjustments, { ...adjDraft, id: uid() }] }));
    setAdjDraft((d) => ({ ...d, accountIds: [] }));
  };

  const valid = useMemo(() => accounts.filter((a) => a.limit > 0 || a.balance > 0), [accounts]);
  const minimums = totalMinimums(valid);
  const startUtil = overallUtilization(valid);

  const results = useMemo(() => {
    const all = {} as Record<Strategy, ReturnType<typeof simulate>>;
    (Object.keys(STRATEGY_LABELS) as Strategy[]).forEach((st) => {
      all[st] = simulate(valid, { ...settings, strategy: st }, adjustments);
    });
    return all;
  }, [valid, settings, adjustments]);
  const result = results[settings.strategy];

  const blocks = Math.ceil(settings.months / 3);
  const safeBlock = Math.min(block, blocks - 1);
  const blockMonths = result.months.slice(safeBlock * 3, safeBlock * 3 + 3);

  const chartData = [
    { label: "Now", score: settings.currentScore, util: +(startUtil * 100).toFixed(1) },
    ...result.months.map((m) => ({ label: fmtMonth(m.label), score: m.estimatedScore, util: +(m.overallUtilization * 100).toFixed(1) })),
  ];

  const downloadCsv = () => {
    const blob = new Blob([planToCsv(result)], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `credit-optimizer-${settings.strategy}-${settings.months}mo.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page-container cso">
      <div className="page-header">
        <div>
          <h1>Credit Score Optimizer</h1>
          <p className="cso-sub">Plan which balances to lower, by how much, and when — month by month, up to 18 months.</p>
        </div>
        <div className="page-header-actions no-print">
          <button className="btn" onClick={downloadCsv} disabled={!valid.length}>Export CSV</button>
          <button className="btn" onClick={() => window.print()} disabled={!valid.length}>Print / PDF</button>
        </div>
      </div>

      <div className="cso-disclaimer">
        Score figures are <strong>estimates</strong>. TransUnion's CreditVision formula is proprietary; this tool models the
        factors it's known to weigh — overall and per-card utilization, balance trend over time, and paying more than the
        minimum. Your actual score also depends on payment history, account age, inquiries, and Equifax may differ.
      </div>

      {/* ── Settings ─────────────────────────────── */}
      <section className="section-card cso-settings">
        <div className="form-grid">
          <div className="form-group">
            <label htmlFor="cso-score">Current CreditVision score</label>
            <input id="cso-score" type="number" min={300} max={900} value={settings.currentScore}
              onChange={(e) => setSettings({ currentScore: Math.min(900, Math.max(300, num(e.target.value))) })} />
          </div>
          <div className="form-group">
            <label htmlFor="cso-budget">Monthly debt budget (incl. minimums)</label>
            <input id="cso-budget" type="number" min={0} step={50} value={settings.monthlyBudget}
              onChange={(e) => setSettings({ monthlyBudget: Math.max(0, num(e.target.value)) })} />
            <small className={settings.monthlyBudget < minimums ? "cso-err" : "cso-hint"}>
              Minimums total {fmtCAD(minimums)}{settings.monthlyBudget >= minimums ? ` · ${fmtCAD(settings.monthlyBudget - minimums)} extra` : " — budget too low"}
            </small>
          </div>
          <div className="form-group">
            <label htmlFor="cso-strategy">Strategy</label>
            <select id="cso-strategy" value={settings.strategy} onChange={(e) => setSettings({ strategy: e.target.value as Strategy })}>
              {(Object.keys(STRATEGY_LABELS) as Strategy[]).map((s) => <option key={s} value={s}>{STRATEGY_LABELS[s]}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="cso-months">Projection length</label>
            <select id="cso-months" value={settings.months} onChange={(e) => { setSettings({ months: Number(e.target.value) }); setBlock(0); }}>
              {HORIZONS.map((h) => <option key={h} value={h}>{h} months</option>)}
            </select>
          </div>
        </div>
        <p className="cso-hint">{STRATEGY_HELP[settings.strategy]}</p>
      </section>

      {/* ── Accounts ─────────────────────────────── */}
      <section className="section-card">
        <div className="section-header">
          <h2>Accounts</h2>
          <div className="page-header-actions no-print">
            {debts.length > 0 && <button className="btn btn-small" onClick={importDebts}>Import from Debts</button>}
            <button className="btn btn-small" onClick={() => addAccount("credit-card")}>+ Card</button>
            <button className="btn btn-small" onClick={() => addAccount("line-of-credit")}>+ Line of credit</button>
            <button className="btn btn-small" onClick={() => addAccount("loan")}>+ Loan</button>
          </div>
        </div>

        {accounts.length === 0 ? (
          <div className="empty-state">
            <p>Add your cards, lines of credit, and loans with their limits and current balances.</p>
            <button className="btn btn-primary" onClick={loadExample}>Load an example</button>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="cso-table">
              <thead>
                <tr>
                  <th>Name</th><th>Type</th><th>Limit / original</th><th>Balance</th><th>Utilization</th>
                  <th>APR %</th><th>Min payment</th><th>Statement day</th><th>New spend / mo</th><th className="no-print" />
                </tr>
              </thead>
              <tbody>
                {accounts.map((a) => {
                  const u = a.limit > 0 ? a.balance / a.limit : 0;
                  return (
                    <tr key={a.id}>
                      <td><input value={a.name} onChange={(e) => updateAccount(a.id, { name: e.target.value })} aria-label="Account name" /></td>
                      <td>
                        <select value={a.kind} onChange={(e) => updateAccount(a.id, { kind: e.target.value as AccountKind })} aria-label="Account type">
                          {(Object.keys(KIND_LABELS) as AccountKind[]).map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
                        </select>
                      </td>
                      <td><input type="number" min={0} value={a.limit} onChange={(e) => updateAccount(a.id, { limit: Math.max(0, num(e.target.value)) })} aria-label="Limit" /></td>
                      <td><input type="number" min={0} value={a.balance} onChange={(e) => updateAccount(a.id, { balance: Math.max(0, num(e.target.value)) })} aria-label="Balance" /></td>
                      <td><span className={`cso-pill ${isRevolving(a.kind) ? utilClass(u) : "util-loan"}`}>{a.limit > 0 ? pct(u) : "—"}</span></td>
                      <td><input type="number" min={0} step={0.01} value={a.apr} onChange={(e) => updateAccount(a.id, { apr: Math.max(0, num(e.target.value)) })} aria-label="APR" /></td>
                      <td><input type="number" min={0} value={a.minPayment} onChange={(e) => updateAccount(a.id, { minPayment: Math.max(0, num(e.target.value)) })} aria-label="Minimum payment" /></td>
                      <td><input type="number" min={1} max={31} value={a.statementDay} onChange={(e) => updateAccount(a.id, { statementDay: Math.min(31, Math.max(1, num(e.target.value))) })} aria-label="Statement day" /></td>
                      <td><input type="number" min={0} disabled={!isRevolving(a.kind)} value={a.monthlySpend} onChange={(e) => updateAccount(a.id, { monthlySpend: Math.max(0, num(e.target.value)) })} aria-label="Monthly new spend" /></td>
                      <td className="no-print"><button className="btn btn-small btn-danger" onClick={() => removeAccount(a.id)} aria-label={`Remove ${a.name}`}>✕</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {valid.length > 0 && (
          <div className="cso-targets">
            <span>Overall revolving utilization today: <strong className={utilClass(startUtil)}>{pct(startUtil)}</strong></span>
            <span>To get every card under 30%: <strong>{fmtCAD(paydownToTarget(valid, 0.3))}</strong></span>
            <span>Under 10%: <strong>{fmtCAD(paydownToTarget(valid, 0.1))}</strong></span>
          </div>
        )}
      </section>

      {/* ── Targeted reductions ─────────────────── */}
      {accounts.length > 0 && (
        <section className="section-card no-print-break">
          <h2>Lower specific accounts</h2>
          <p className="cso-hint">Lower one or several accounts by a dollar amount or a percentage of each account's limit, once or every month. These come out of your budget after minimums, before the strategy allocates the rest.</p>
          <div className="cso-adj-form no-print">
            <div className="cso-adj-accounts">
              {accounts.map((a) => (
                <label key={a.id} className="cso-check">
                  <input type="checkbox" checked={adjDraft.accountIds.includes(a.id)}
                    onChange={(e) => setAdjDraft((d) => ({
                      ...d, accountIds: e.target.checked ? [...d.accountIds, a.id] : d.accountIds.filter((x) => x !== a.id),
                    }))} />
                  {a.name}
                </label>
              ))}
            </div>
            <div className="cso-adj-row">
              <select value={adjDraft.mode} onChange={(e) => setAdjDraft((d) => ({ ...d, mode: e.target.value as Adjustment["mode"] }))} aria-label="Reduction type">
                <option value="percent">% of limit</option>
                <option value="amount">$ amount</option>
              </select>
              <input type="number" min={0} value={adjDraft.value} onChange={(e) => setAdjDraft((d) => ({ ...d, value: Math.max(0, num(e.target.value)) }))} aria-label="Reduction value" />
              <label>in month
                <select value={adjDraft.startMonth} onChange={(e) => setAdjDraft((d) => ({ ...d, startMonth: Number(e.target.value) }))}>
                  {result.months.map((m) => <option key={m.month} value={m.month}>{m.month} ({fmtMonth(m.label)})</option>)}
                </select>
              </label>
              <label className="cso-check">
                <input type="checkbox" checked={adjDraft.recurring} onChange={(e) => setAdjDraft((d) => ({ ...d, recurring: e.target.checked }))} />
                repeat monthly
              </label>
              <button className="btn btn-primary btn-small" onClick={addAdjustment} disabled={!adjDraft.accountIds.length || adjDraft.value <= 0}>Add</button>
            </div>
          </div>
          {adjustments.length > 0 && (
            <ul className="cso-adj-list">
              {adjustments.map((j) => (
                <li key={j.id}>
                  <span>
                    Lower <strong>{j.accountIds.map((id) => accounts.find((a) => a.id === id)?.name).filter(Boolean).join(", ")}</strong>{" "}
                    by {j.mode === "percent" ? `${j.value}% of limit` : fmtCAD(j.value)}
                    {j.mode === "percent" && ` (${j.accountIds.map((id) => { const a = accounts.find((x) => x.id === id); return a ? fmtCAD(adjustmentAmount(j, a)) : ""; }).join(" + ")})`}
                    {" "}{j.recurring ? `every month from month ${j.startMonth}` : `in month ${j.startMonth}`}
                  </span>
                  <button className="btn btn-small no-print" onClick={() => setState((s) => ({ ...s, adjustments: s.adjustments.filter((x) => x.id !== j.id) }))}>Remove</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {valid.length > 0 && (
        <>
          {result.warnings.map((w) => <div key={w} className="cso-warning">⚠ {w}</div>)}

          {/* ── Summary ─────────────────────────── */}
          <div className="summary-grid">
            <div className="summary-card highlight">
              <span className="summary-label">Estimated score in {settings.months} months</span>
              <span className="summary-value">{result.endScore} <small>({result.endScore - settings.currentScore >= 0 ? "+" : ""}{result.endScore - settings.currentScore})</small></span>
            </div>
            <div className="summary-card">
              <span className="summary-label">Overall utilization</span>
              <span className="summary-value">{pct(startUtil)} → {pct(result.endUtilization)}</span>
            </div>
            <div className="summary-card">
              <span className="summary-label">Interest paid</span>
              <span className="summary-value">{fmtCAD(result.totalInterest)}</span>
            </div>
            <div className="summary-card">
              <span className="summary-label">Debt remaining</span>
              <span className="summary-value">{fmtCAD(result.endDebt)}</span>
            </div>
          </div>

          {/* ── Chart ───────────────────────────── */}
          <section className="section-card">
            <h2>Projected score and utilization</h2>
            <div style={{ width: "100%", minWidth: 0 }}>
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={chartData} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                  <XAxis dataKey="label" tick={AXIS_STYLE} />
                  <YAxis yAxisId="score" domain={["dataMin - 15", "dataMax + 15"]} tick={AXIS_STYLE} allowDecimals={false} />
                  <YAxis yAxisId="util" orientation="right" domain={[0, 100]} tick={AXIS_STYLE} tickFormatter={(v) => `${v}%`} />
                  <Tooltip {...TOOLTIP_STYLE} formatter={(v, name) => (name === "Utilization" ? `${v}%` : String(v))} />
                  <Legend />
                  <ReferenceLine yAxisId="util" y={30} stroke="#F59E0B" strokeDasharray="4 4" label={{ value: "30%", fontSize: 10, fill: "#F59E0B" }} />
                  <ReferenceLine yAxisId="util" y={10} stroke="#10B981" strokeDasharray="4 4" label={{ value: "10%", fontSize: 10, fill: "#10B981" }} />
                  <Line yAxisId="score" type="monotone" dataKey="score" name="Estimated score" stroke="#4F46E5" strokeWidth={2} dot={{ r: 3 }} />
                  <Line yAxisId="util" type="monotone" dataKey="util" name="Utilization" stroke="#F97316" strokeWidth={2} dot={{ r: 2 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* ── Strategy comparison ─────────────── */}
          <section className="section-card">
            <h2>Compare strategies</h2>
            <div className="table-responsive">
              <table className="cso-table cso-compare">
                <thead>
                  <tr><th>Strategy</th><th>Est. score</th><th>Avg. score</th><th>Under 30% by</th><th>Utilization at end</th><th>Interest paid</th><th>Debt remaining</th><th className="no-print" /></tr>
                </thead>
                <tbody>
                  {(Object.keys(STRATEGY_LABELS) as Strategy[]).map((st) => {
                    const r = results[st];
                    const avg = Math.round(r.months.reduce((t, m) => t + m.estimatedScore, 0) / Math.max(1, r.months.length));
                    const under30 = startUtil < 0.3 ? null : r.months.find((m) => m.overallUtilization < 0.3);
                    return (
                      <tr key={st} className={st === settings.strategy ? "cso-selected" : ""}>
                        <td>{STRATEGY_LABELS[st]}</td>
                        <td>{r.endScore} ({r.endScore - settings.currentScore >= 0 ? "+" : ""}{r.endScore - settings.currentScore})</td>
                        <td>{avg}</td>
                        <td>{startUtil < 0.3 ? "Already" : under30 ? `Month ${under30.month} (${fmtMonth(under30.label)})` : "Not reached"}</td>
                        <td><span className={`cso-pill ${utilClass(r.endUtilization)}`}>{pct(r.endUtilization)}</span></td>
                        <td>{fmtCAD(r.totalInterest)}</td>
                        <td>{fmtCAD(r.endDebt)}</td>
                        <td className="no-print">{st !== settings.strategy && <button className="btn btn-small" onClick={() => setSettings({ strategy: st })}>Use</button>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* ── Monthly plan in 3-month blocks ──── */}
          <section className="section-card">
            <div className="section-header">
              <h2>Monthly payment plan</h2>
              <div className="cso-tabs no-print" role="tablist">
                {Array.from({ length: blocks }, (_, i) => (
                  <button key={i} role="tab" aria-selected={i === safeBlock} className={`cso-tab${i === safeBlock ? " active" : ""}`} onClick={() => setBlock(i)}>
                    Months {i * 3 + 1}–{Math.min(settings.months, i * 3 + 3)}
                  </button>
                ))}
              </div>
            </div>

            {result.months.map((m) => (
              <div key={m.month} className={`cso-month${blockMonths.includes(m) ? "" : " cso-offblock"}`}>
                <div className="cso-month-head">
                  <h3>Month {m.month} · {fmtMonth(m.label)}</h3>
                  <span>Pay {fmtCAD(m.totalPaid)} · utilization <strong className={utilClass(m.overallUtilization)}>{pct(m.overallUtilization)}</strong> · est. score <strong>{m.estimatedScore}</strong>{m.unspentBudget > 0 ? ` · ${fmtCAD(m.unspentBudget)} left over` : ""}</span>
                </div>
                <div className="table-responsive">
                  <table className="cso-table">
                    <thead>
                      <tr><th>Account</th><th>Pay by</th><th>Minimum</th><th>Extra</th><th>Total payment</th><th>Interest</th><th>Balance reported</th><th>Utilization</th></tr>
                    </thead>
                    <tbody>
                      {m.accounts.map((a) => (
                        <tr key={a.id} className={a.extraPaid > 0.5 ? "cso-focus" : ""}>
                          <td>{a.name}</td>
                          <td>{a.totalPaid > 0 ? a.payBy : "—"}</td>
                          <td>{fmtCAD(a.minimumPaid)}</td>
                          <td>{a.extraPaid > 0.5 ? <strong>{fmtCAD(a.extraPaid)}</strong> : "—"}</td>
                          <td>{fmtCAD(a.totalPaid)}</td>
                          <td>{fmtCAD(a.interest)}</td>
                          <td>{fmtCAD(a.endBalance)}</td>
                          <td><span className={`cso-pill ${isRevolving(a.kind) ? utilClass(a.utilization) : "util-loan"}`}>{pct(a.utilization)}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </section>

          <section className="section-card cso-tips">
            <h2>Make the plan count</h2>
            <ul>
              <li><strong>Pay before the statement date</strong>, not just the due date — the statement balance is what gets reported. "Pay by" dates above are 2 days before each statement.</li>
              <li><strong>Never miss a minimum.</strong> One late payment outweighs months of utilization gains.</li>
              <li><strong>Keep paid-off cards open.</strong> Closing one cuts your total limit and raises utilization.</li>
              <li><strong>Keep the trend going down.</strong> CreditVision looks at up to 30 months of balances and payments, so steady month-over-month reductions and paying above the minimum help beyond a single snapshot.</li>
              <li><strong>Lowering a loan</strong> reduces total debt but barely moves utilization — revolving accounts move the score fastest.</li>
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
