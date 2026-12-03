// Personal Finance widgets. Any space can show them (SPACES[].finance); all read the same API.
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { FinanceWidget } from "@my-portal/core";
import {
  useFinance, type BillsSummary, type BudgetSummary, type CategorySpend, type FinanceResult, type GoalProgress, type Overview,
} from "../lib/finance";
import { useFinanceAppUrl } from "../lib/data";
import { fmtDate, fmtMoney, fmtPct } from "../lib/format";

const TITLES: Record<FinanceWidget, string> = {
  snapshot: "Money snapshot", budget: "This month's budget", bills: "Upcoming bills", goals: "Savings goals", learning: "Learning spending",
};

function Card({ widget, children }: { widget: FinanceWidget; children: ReactNode }) {
  return (
    <section className="card widget" aria-label={TITLES[widget]}>
      <header className="card-head">
        <h3>{TITLES[widget]}</h3>
        <Link className="card-link" to="/lifestyle/finance">Finance ›</Link>
      </header>
      {children}
    </section>
  );
}

/** Loading, signed-out and offline states shared by every widget. */
function State<T>({ r, children }: { r: FinanceResult<T>; children: (data: T) => ReactNode }) {
  const appUrl = useFinanceAppUrl();
  if (r.status === "loading") return <div className="skeleton" aria-busy="true" />;
  if (r.status === "signed-out")
    return <p className="muted">Sign in to Personal Finance to see this. <a href={appUrl} target="_blank" rel="noreferrer">Open finance sign-in</a></p>;
  if (r.status === "offline")
    return <p className="muted">The finance app is not running. Start it with <code>npm run dev:finance</code>.</p>;
  if (r.status === "error") return <p className="muted">Could not load: {r.message}</p>;
  return <>{children(r.data)}</>;
}

function Meter({ pct, label }: { pct: number; label: string }) {
  const v = Math.max(0, Math.min(100, pct));
  const tone = pct > 100 ? "danger" : pct > 85 ? "warn" : "ok";
  return (
    <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)} aria-label={label}>
      <div className={`meter-fill ${tone}`} style={{ width: `${v}%` }} />
    </div>
  );
}

function Snapshot() {
  const r = useFinance<Overview>("/analytics/overview");
  return (
    <Card widget="snapshot">
      <State r={r}>{d => (
        <dl className="stats">
          <div><dt>Net worth</dt><dd>{fmtMoney(d.netWorth)}</dd></div>
          <div><dt>Income / month</dt><dd>{fmtMoney(d.monthlyIncome)}</dd></div>
          <div><dt>Expenses / month</dt><dd>{fmtMoney(d.monthlyExpenses)}</dd></div>
          <div><dt>Savings rate</dt><dd>{fmtPct(d.savingsRate)}</dd></div>
        </dl>
      )}</State>
    </Card>
  );
}

function Budget() {
  const r = useFinance<BudgetSummary>("/budgets/summary");
  return (
    <Card widget="budget">
      <State r={r}>{d => d.totals.totalEffectiveBudget <= 0 ? <p className="muted">No budget set for this period yet.</p> : (
        <>
          <div className="big-row">
            <span className="big">{fmtMoney(d.totals.totalRemaining)}</span>
            <span className="muted">left of {fmtMoney(d.totals.totalEffectiveBudget)}</span>
          </div>
          <Meter pct={d.totals.percentUsed} label="Budget used" />
          <ul className="mini-list">
            {d.majorSummaries.slice().sort((a, b) => b.percentUsed - a.percentUsed).slice(0, 4).map(m => (
              <li key={m.majorCategoryKey}><span>{m.majorCategoryName}</span><span className={m.percentUsed > 100 ? "danger-text" : "muted"}>{fmtPct(m.percentUsed)}</span></li>
            ))}
          </ul>
        </>
      )}</State>
    </Card>
  );
}

function Bills() {
  const r = useFinance<BillsSummary>("/bills/summary");
  return (
    <Card widget="bills">
      <State r={r}>{d => d.summary.upcomingBills.length === 0 ? <p className="muted">No active bills.</p> : (
        <>
          <ul className="mini-list">
            {d.summary.upcomingBills.slice(0, 4).map(b => (
              <li key={b._id}><span>{b.name}</span><span><span className="muted">{fmtDate(b.nextPaymentDate)}</span> {fmtMoney(b.amount)}</span></li>
            ))}
          </ul>
          <p className="muted small">{d.summary.totalBills} bills · {fmtMoney(d.summary.totalMonthly)} a month</p>
        </>
      )}</State>
    </Card>
  );
}

function Goals() {
  const r = useFinance<GoalProgress[]>("/analytics/goals-progress");
  return (
    <Card widget="goals">
      <State r={r}>{d => d.length === 0 ? <p className="muted">No active savings goals.</p> : (
        <ul className="goal-list">
          {d.slice(0, 4).map(g => (
            <li key={g.name}>
              <div className="goal-row"><span>{g.name}</span><span className="muted">{fmtMoney(g.current)} / {fmtMoney(g.target)}</span></div>
              <Meter pct={g.pct} label={`${g.name} progress`} />
            </li>
          ))}
        </ul>
      )}</State>
    </Card>
  );
}

function Learning() {
  const r = useFinance<CategorySpend>("/analytics/spending-by-category");
  return (
    <Card widget="learning">
      <State r={r}>{d => {
        const edu = d.categories.filter(c => /educat|course|book|tuition|learning/i.test(c.category));
        const total = edu.reduce((s, c) => s + c.amount, 0);
        return edu.length === 0 ? <p className="muted">No education spending recorded in this period.</p> : (
          <>
            <div className="big-row"><span className="big">{fmtMoney(total)}</span><span className="muted">on learning this period</span></div>
            <ul className="mini-list">{edu.slice(0, 4).map(c => <li key={c.category}><span>{c.category}</span><span>{fmtMoney(c.amount)}</span></li>)}</ul>
          </>
        );
      }}</State>
    </Card>
  );
}

const WIDGETS: Record<FinanceWidget, () => ReactNode> = { snapshot: Snapshot, budget: Budget, bills: Bills, goals: Goals, learning: Learning };

export function FinanceWidgets({ widgets }: { widgets: readonly FinanceWidget[] }) {
  if (!widgets.length) return null;
  return <div className="grid">{widgets.map(w => { const W = WIDGETS[w]; return <W key={w} />; })}</div>;
}
