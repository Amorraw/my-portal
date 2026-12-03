// Mortgage Renewal: what your payment becomes when your term ends and the
// mortgage renews at today's rates, and what that does to your monthly surplus.
import { useEffect, useRef, useState } from "react";
import { ComposedChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceDot, ReferenceLine, ResponsiveContainer } from "recharts";
import { api } from "../api";
import ExplainNumber from "../components/ExplainNumber";
import { fmtCAD } from "../utils/formatters";
import "./Insights.css";

interface ValetValue { value: number; date: string; series: string; }
interface Renewal {
  inputs: { balance: number; rate: number; amortYears: number; renewalMonths: number; newRate: number; fromDebt: string | null; amortInferred: boolean };
  result: {
    currentPayment: number; balanceAtRenewal: number; amortAtRenewalMonths: number; newPayment: number;
    change: number; changePct: number; interestNextTermCurrent: number; interestNextTermNew: number;
    surplusAfter: number | null; stressRate: number; stressPayment: number;
    curve: { rate: number; payment: number }[]; keepPaymentAmortMonths: number | null;
  };
  monthlySurplus: number | null;
  rates: { typical5yrFixed: ValetValue | null; posted5yr: ValetValue | null; policyRate: ValetValue | null };
}

const pct = (n: number) => `${n.toFixed(2)}%`;
const years = (m: number) => `${Math.floor(m / 12)} yr${m % 12 ? ` ${m % 12} mo` : ""}`;
const valetDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-CA", { month: "short", year: "numeric" });

export default function MortgageRenewal() {
  const [form, setForm] = useState<{ balance: string; rate: string; amortYears: string; renewalMonths: string; newRate: number } | null>(null);
  const [data, setData] = useState<Renewal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const first = useRef(true);

  // First load fills the form from the user's mortgage and the Bank of Canada; after that the form drives it.
  useEffect(() => {
    const q = form && !first.current
      ? `?balance=${Number(form.balance) || 0}&rate=${Number(form.rate) || 0}&amortYears=${Number(form.amortYears) || 0}&renewalMonths=${Number(form.renewalMonths) || 0}&newRate=${form.newRate}`
      : "";
    const t = setTimeout(() => {
      api(`/insights/mortgage-renewal${q}`)
        .then((d: Renewal) => {
          setData(d);
          setError(null);
          if (first.current) {
            first.current = false;
            setForm({ balance: String(Math.round(d.inputs.balance)), rate: String(d.inputs.rate), amortYears: String(d.inputs.amortYears), renewalMonths: String(d.inputs.renewalMonths), newRate: d.inputs.newRate });
          }
        })
        .catch((e: Error) => setError(e.message));
    }, first.current ? 0 : 300);
    return () => clearTimeout(t);
  }, [form]);

  const set = (k: keyof NonNullable<typeof form>) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(f => f && { ...f, [k]: k === "newRate" ? Number(e.target.value) : e.target.value });

  const r = data?.result;
  const rates = data?.rates;

  return (
    <div className="page-container">
      <div className="page-header"><h1>Mortgage Renewal</h1></div>
      <p className="insight-intro">
        When your term ends, your mortgage renews at whatever rates are on offer then. Someone who locked in at 2% in
        2021 can face a much higher payment at renewal. See what yours becomes, using today's Bank of Canada rates as a
        starting point.
      </p>

      {error && <p className="error-msg">{error}</p>}

      {form && data && r && (
        <>
          <div className="section-card insight-controls">
            <div className="form-group"><label htmlFor="mr-balance">Balance owed today</label>
              <input id="mr-balance" inputMode="decimal" value={form.balance} onChange={set("balance")} /></div>
            <div className="form-group"><label htmlFor="mr-rate">Current rate (%)</label>
              <input id="mr-rate" inputMode="decimal" value={form.rate} onChange={set("rate")} /></div>
            <div className="form-group"><label htmlFor="mr-amort">Years left to pay</label>
              <input id="mr-amort" inputMode="decimal" value={form.amortYears} onChange={set("amortYears")} /></div>
            <div className="form-group"><label htmlFor="mr-renew">Months until renewal</label>
              <input id="mr-renew" inputMode="numeric" value={form.renewalMonths} onChange={set("renewalMonths")} /></div>
            <div className="form-group" style={{ flex: "1 1 260px" }}>
              <label htmlFor="mr-new">Renewal rate: {pct(form.newRate)}</label>
              <input id="mr-new" type="range" min={1} max={9} step={0.05} value={form.newRate} onChange={set("newRate")} />
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                {rates?.typical5yrFixed && (
                  <button type="button" className="btn btn-secondary" style={{ fontSize: "0.68rem", padding: "2px 8px" }}
                    onClick={() => setForm(f => f && { ...f, newRate: rates.typical5yrFixed!.value })}>
                    Typical 5-yr fixed {pct(rates.typical5yrFixed.value)}
                  </button>
                )}
                {rates?.posted5yr && (
                  <button type="button" className="btn btn-secondary" style={{ fontSize: "0.68rem", padding: "2px 8px" }}
                    onClick={() => setForm(f => f && { ...f, newRate: rates.posted5yr!.value })}>
                    Posted 5-yr {pct(rates.posted5yr.value)}
                  </button>
                )}
              </div>
            </div>
            <p className="insight-note" style={{ flexBasis: "100%", margin: 0 }}>
              {data.inputs.fromDebt
                ? <>Filled in from <strong>{data.inputs.fromDebt}</strong> in your Debts{data.inputs.amortInferred ? "; years left worked out from its balance, rate and payment" : ""}. Change anything to try other numbers.</>
                : "No mortgage found in your Debts, so these are example numbers. Enter yours."}
            </p>
          </div>

          <div className="summary-grid" data-popover-boundary>
            <div className="summary-card">
              <span className="summary-label-row"><span className="summary-label">Payment now</span>
                <ExplainNumber id="mr-now" label="Payment now"
                  formula="Monthly payment that pays off the balance over the years left, at the current rate compounded semi-annually (the Canadian standard for fixed mortgages)."
                  inputs={[{ label: "Balance", value: fmtCAD(Number(form.balance)) }, { label: "Rate", value: pct(Number(form.rate)) }, { label: "Years left", value: form.amortYears }]} />
              </span>
              <span className="summary-value">{fmtCAD(r.currentPayment)}</span>
            </div>
            <div className="summary-card">
              <span className="summary-label-row"><span className="summary-label">Payment after renewal</span>
                <ExplainNumber id="mr-new-pay" label="Payment after renewal"
                  formula="The balance left at renewal, paid off over the same remaining years at the renewal rate."
                  inputs={[
                    { label: "Balance at renewal", value: fmtCAD(r.balanceAtRenewal) },
                    { label: "Renewal rate", value: pct(form.newRate) },
                    { label: "Years left at renewal", value: years(r.amortAtRenewalMonths) },
                  ]} />
              </span>
              <span className="summary-value" style={{ color: r.change > 0 ? "var(--danger)" : "var(--success)" }}>
                {fmtCAD(r.newPayment)} <span style={{ fontSize: "0.7rem", fontWeight: 400 }}>({r.change >= 0 ? "+" : "−"}{fmtCAD(Math.abs(r.change))}/mo)</span>
              </span>
            </div>
            <div className="summary-card">
              <span className="summary-label-row"><span className="summary-label">Monthly surplus after</span>
                <ExplainNumber id="mr-surplus" label="Monthly surplus after renewal"
                  formula="Your average surplus over the last three months, minus the change in payment."
                  inputs={[
                    { label: "Average surplus now", value: data.monthlySurplus === null ? "No data" : fmtCAD(data.monthlySurplus) },
                    { label: "Payment change", value: `${r.change >= 0 ? "+" : "−"}${fmtCAD(Math.abs(r.change))}` },
                  ]} />
              </span>
              <span className="summary-value" style={{ color: r.surplusAfter !== null && r.surplusAfter < 0 ? "var(--danger)" : "var(--text)" }}>
                {r.surplusAfter === null ? "—" : fmtCAD(r.surplusAfter)}
              </span>
            </div>
            <div className="summary-card">
              <span className="summary-label">Interest over the next 5 years</span>
              <span className="summary-value">{fmtCAD(r.interestNextTermNew)}</span>
              <span className="summary-change" style={{ color: r.interestNextTermNew > r.interestNextTermCurrent ? "var(--danger)" : "var(--success)" }}>
                {r.interestNextTermNew >= r.interestNextTermCurrent ? "+" : "−"}{fmtCAD(Math.abs(r.interestNextTermNew - r.interestNextTermCurrent))} vs your current rate
              </span>
            </div>
          </div>

          {r.change > 0 && (
            <p className={`insight-warning ${r.surplusAfter !== null && r.surplusAfter < 0 ? "insight-danger" : ""}`}>
              Renewing at {pct(form.newRate)} raises your payment by <strong>{fmtCAD(r.change)} a month</strong> ({Math.round(r.changePct)}%).
              {r.surplusAfter !== null && r.surplusAfter < 0 && " That's more than your current surplus, so it would put you in a monthly deficit."}
              {r.keepPaymentAmortMonths !== null && <> Stretching the amortization to {years(r.keepPaymentAmortMonths)} would keep today's payment, at the cost of more interest overall.</>}
              {" "}Lenders also check you could afford it at the qualifying rate of {pct(r.stressRate)}: {fmtCAD(r.stressPayment)}/month.
            </p>
          )}

          <div className="section-card">
            <h2 className="insight-section-title">Payment at different renewal rates</h2>
            <div style={{ width: "100%", minWidth: 0 }}>
              <ResponsiveContainer width="100%" height={260}>
                <ComposedChart data={r.curve} margin={{ top: 10, right: 16, bottom: 4, left: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="rate" type="number" domain={[1, 9]} tickFormatter={v => `${v}%`} tick={{ fontSize: 10, fill: "var(--text-light)" }} />
                  <YAxis tickFormatter={v => fmtCAD(v)} tick={{ fontSize: 10, fill: "var(--text-light)" }} width={64} />
                  <Tooltip formatter={(v: any) => fmtCAD(Number(v))} labelFormatter={(l: any) => `Renewal rate ${l}%`}
                    contentStyle={{ background: "var(--bg-card)", border: "1px solid var(--border)", fontSize: 12 }} />
                  <ReferenceLine y={r.currentPayment} stroke="var(--text-light)" strokeDasharray="4 3"
                    label={{ value: `Payment now ${fmtCAD(r.currentPayment)}`, position: "insideTopLeft", fontSize: 10, fill: "var(--text-light)" }} />
                  {rates?.typical5yrFixed && <ReferenceLine x={rates.typical5yrFixed.value} stroke="#10B981" strokeDasharray="3 3"
                    label={{ value: "Typical", position: "insideTop", fontSize: 9, fill: "#10B981" }} />}
                  <Line dataKey="payment" stroke="#4f6396" strokeWidth={2} dot={false} isAnimationActive={false} name="Monthly payment" />
                  <ReferenceDot x={Number(form.newRate.toFixed(2))} y={r.newPayment} r={5} fill="#EF4444" stroke="none" ifOverflow="extendDomain" />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <p className="insight-note">
              Red dot: your chosen renewal rate. Rates from the Bank of Canada:{" "}
              {rates?.typical5yrFixed ? <>typical new 5-year fixed {pct(rates.typical5yrFixed.value)} ({valetDate(rates.typical5yrFixed.date)}), </> : null}
              {rates?.posted5yr ? <>banks' posted 5-year {pct(rates.posted5yr.value)}, </> : null}
              {rates?.policyRate ? <>policy rate {pct(rates.policyRate.value)}. </> : null}
              Posted rates are higher than what most borrowers actually get.{" "}
              <a href="https://www.bankofcanada.ca/valet/docs" target="_blank" rel="noopener noreferrer">Bank of Canada Valet API</a>
            </p>
          </div>
        </>
      )}
    </div>
  );
}
