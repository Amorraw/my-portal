// Debt payoff race: avalanche and snowball side by side, month by month.
// Each debt is a bar that shrinks as it's paid; press Play (or drag the month
// slider) to watch both plans run, see which debt each attacks first, and how
// much interest each costs by the time you're debt-free.
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { useFinancialData } from "../contexts/FinancialDataContext";
import ExplainNumber from "./ExplainNumber";
import Icon from "./Icon";
import { fmtCAD } from "../utils/formatters";
import { PALETTE } from "./charts/ChartTheme";
import "../pages/Insights.css";

interface RaceDebt { id: string; name: string; rate: number; balance: number; minimum: number; }
interface RaceFrame { month: number; balances: Record<string, number>; interestPaid: number; }
interface RaceLane { strategy: "avalanche" | "snowball"; months: number; totalInterest: number; order: string[]; payoffMonth: Record<string, number>; frames: RaceFrame[]; }
interface DebtRaceData {
  debts: RaceDebt[]; extraPayment: number;
  avalanche: RaceLane; snowball: RaceLane;
  winner: "avalanche" | "snowball" | "tie"; interestSaved: number; monthsSaved: number;
}

const LANE_INFO = {
  avalanche: { title: "Avalanche", rule: "Highest interest rate first" },
  snowball: { title: "Snowball", rule: "Smallest balance first" },
} as const;

const yearsMonths = (m: number) => {
  const y = Math.floor(m / 12), r = m % 12;
  return [y ? `${y} yr` : "", r ? `${r} mo` : ""].filter(Boolean).join(" ") || "0 mo";
};

function frameAt(lane: RaceLane, month: number): RaceFrame {
  return lane.frames[Math.min(month, lane.frames.length - 1)];
}

function Lane({ lane, debts, month, colors }: { lane: RaceLane; debts: RaceDebt[]; month: number; colors: Record<string, string> }) {
  const f = frameAt(lane, month);
  const remaining = Object.values(f.balances).reduce((s, b) => s + b, 0);
  const done = month >= lane.months;
  const ordered = lane.order.map(id => debts.find(d => d.id === id)!).filter(Boolean);
  return (
    <div className="section-card" style={{ flex: "1 1 300px", minWidth: 0, marginBottom: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <h3 className="insight-section-title" style={{ margin: 0 }}>{LANE_INFO[lane.strategy].title}</h3>
        <span className="insight-note" style={{ margin: 0 }}>{LANE_INFO[lane.strategy].rule}</span>
      </div>
      <div style={{ display: "grid", gap: 8, margin: "10px 0" }}>
        {ordered.map((d, i) => {
          const bal = f.balances[d.id] ?? 0;
          const paidAt = lane.payoffMonth[d.id];
          const cleared = bal <= 0;
          return (
            <div key={d.id}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.72rem", gap: 8 }}>
                <span style={{ fontWeight: 600, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  <span style={{ color: "var(--text-light)", fontWeight: 400 }}>{i + 1}. </span>{d.name}
                  <span style={{ color: "var(--text-light)", fontWeight: 400 }}> · {d.rate}%</span>
                </span>
                <span style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", color: cleared ? "var(--success)" : "var(--text)" }}>
                  {cleared ? <><Icon name="Check" size={12} inline />Paid off, month {paidAt}</> : fmtCAD(bal)}
                </span>
              </div>
              <div style={{ height: 8, background: "var(--border)", borderRadius: 4, overflow: "hidden", marginTop: 3 }}
                role="progressbar" aria-label={`${d.name} balance`} aria-valuemin={0} aria-valuemax={d.balance} aria-valuenow={Math.round(bal)}>
                <div style={{ width: `${(bal / d.balance) * 100}%`, height: "100%", background: colors[d.id], transition: "width 120ms linear" }} />
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.74rem", borderTop: "1px solid var(--border)", paddingTop: 6, fontVariantNumeric: "tabular-nums" }}>
        <span>{done ? <strong style={{ color: "var(--success)" }}>Debt-free in {yearsMonths(lane.months)}</strong> : <>Still owed: <strong>{fmtCAD(remaining)}</strong></>}</span>
        <span>Interest so far: <strong>{fmtCAD(f.interestPaid)}</strong></span>
      </div>
    </div>
  );
}

export default function DebtRace() {
  const { monthlySurplus } = useFinancialData();
  const [extra, setExtra] = useState(() => Math.max(0, Math.round((monthlySurplus || 200) / 50) * 50));
  const [includeMortgage, setIncludeMortgage] = useState(false);
  const [race, setRace] = useState<DebtRaceData | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [month, setMonth] = useState(0);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      api(`/insights/debt-race?extra=${extra}&includeMortgage=${includeMortgage}`)
        .then((d: { race: DebtRaceData | null; message?: string }) => {
          if (cancelled) return;
          setRace(d.race);
          setMessage(d.race ? null : d.message ?? null);
          setMonth(0);
          setPlaying(false);
        })
        .catch((e: Error) => { if (!cancelled) setMessage(e.message); });
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [extra, includeMortgage]);

  const maxMonth = race ? Math.max(race.avalanche.months, race.snowball.months) : 0;

  // ~5 seconds for any race: long races advance several months per tick.
  useEffect(() => {
    if (!playing || !race) return;
    const step = Math.max(1, Math.ceil(maxMonth / 60));
    timer.current = window.setInterval(() => {
      setMonth(m => {
        if (m >= maxMonth) { setPlaying(false); return m; }
        return Math.min(maxMonth, m + step);
      });
    }, 80);
    return () => { if (timer.current) window.clearInterval(timer.current); };
  }, [playing, race, maxMonth]);

  const colors = useMemo(
    () => Object.fromEntries((race?.debts ?? []).map((d, i) => [d.id, PALETTE[i % PALETTE.length]])),
    [race],
  );

  const play = () => {
    if (month >= maxMonth) setMonth(0);
    setPlaying(p => !p);
  };

  return (
    <div className="debt-section">
      <h2 style={{ display: "flex", alignItems: "center" }}><Icon name="Timer" size={16} inline />Payoff race: avalanche vs snowball</h2>
      <p className="insight-note" style={{ marginTop: 0 }}>
        Both plans pay every minimum, then put the same extra amount on one debt at a time. When a debt is cleared, its
        minimum rolls into the next. Press Play to watch which debt each plan attacks first.
      </p>

      <div className="insight-controls">
        <div className="form-group" style={{ minWidth: 220, flex: "1 1 220px" }}>
          <label htmlFor="race-extra">Extra each month: {fmtCAD(extra)}</label>
          <input id="race-extra" type="range" min={0} max={2000} step={50} value={extra} onChange={e => setExtra(Number(e.target.value))} />
        </div>
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: "0.74rem", whiteSpace: "nowrap", paddingBottom: 4 }}>
          <input type="checkbox" checked={includeMortgage} onChange={e => setIncludeMortgage(e.target.checked)} />
          Include mortgage
        </label>
      </div>

      {message && <p className="insight-note">{message}</p>}

      {race && (
        <>
          <div className={`insight-warning ${race.winner === "avalanche" ? "insight-good" : ""}`} style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
            {race.winner === "tie"
              ? <>Both plans finish together and cost the same interest.</>
              : <>
                  <strong>{LANE_INFO[race.winner].title}</strong> saves <strong>{fmtCAD(race.interestSaved)}</strong> in interest
                  {race.monthsSaved > 0 ? <> and finishes <strong>{race.monthsSaved} month{race.monthsSaved === 1 ? "" : "s"}</strong> sooner</> : null}.
                  {race.winner === "avalanche" && " Snowball's early wins can still help if quick progress keeps you motivated."}
                </>}
            <ExplainNumber id="race-saving" label="Interest saved"
              formula="Total interest under snowball − total interest under avalanche"
              inputs={[
                { label: "Avalanche interest", value: fmtCAD(race.avalanche.totalInterest) },
                { label: "Snowball interest", value: fmtCAD(race.snowball.totalInterest) },
                { label: "Avalanche time", value: yearsMonths(race.avalanche.months) },
                { label: "Snowball time", value: yearsMonths(race.snowball.months) },
              ]}
              note="Interest is charged monthly at each debt's annual rate ÷ 12. Paying the highest rate first is mathematically cheapest; it's the strategy the FCAC describes as saving the most."
              sources={["fcac"]} />
          </div>

          <div style={{ display: "flex", gap: 10, alignItems: "center", margin: "10px 0" }}>
            <button type="button" className="btn btn-primary" onClick={play} aria-pressed={playing}>
              <Icon name={playing ? "Pause" : "Play"} size={13} inline />{playing ? "Pause" : month >= maxMonth ? "Replay" : "Play"}
            </button>
            <input type="range" min={0} max={maxMonth} value={month} aria-label="Month"
              onChange={e => { setPlaying(false); setMonth(Number(e.target.value)); }} style={{ flex: 1 }} />
            <span style={{ fontSize: "0.76rem", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
              Month {month} of {maxMonth}
            </span>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Lane lane={race.avalanche} debts={race.debts} month={month} colors={colors} />
            <Lane lane={race.snowball} debts={race.debts} month={month} colors={colors} />
          </div>
        </>
      )}
    </div>
  );
}
