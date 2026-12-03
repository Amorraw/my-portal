// Net-worth bridge: how net worth got from one snapshot to the next, as signed
// contributions that add up exactly to the change. Asset increases and debt
// decreases push net worth up; the rest pull it down. Investment change is
// split into what you put in (contributions) and what the market did.
import { spendingGroup } from "./spendingGroups";

export interface SnapshotLike {
  snapshotDate: Date | string;
  netWorth: number;
  breakdown?: {
    assets?: { cash?: number; investments?: number; realEstate?: number; otherAssets?: number };
    liabilities?: { mortgages?: number; creditCard?: number; loans?: number; otherLiabilities?: number };
  };
}
export interface BridgeTxn { type: string; amount: number; category?: string | null; date: Date | string; }

export interface BridgeItem { key: string; label: string; value: number; }
export interface NetWorthBridge {
  from: string; // ISO date of the starting snapshot
  to: string;
  startNetWorth: number;
  endNetWorth: number;
  change: number;
  items: BridgeItem[];   // signed, sum === change (to the cent)
  contributions: number; // money moved into investments during the period
}

const INVEST_RE = /\b(tfsa|rrsp|fhsa|resp|rdsp|invest\w*|gics?|etf|stocks?)\b/i;
const round2 = (n: number) => Math.round(n * 100) / 100;
const n = (v: number | undefined) => (Number.isFinite(v) ? Number(v) : 0);

/**
 * Picks the latest snapshot at or before `end` and the latest one at or before
 * `start`. Returns null when either side is missing.
 */
export function pickSnapshots<T extends SnapshotLike>(snaps: T[], start: Date, end: Date): [T, T] | null {
  const sorted = [...snaps].sort((a, b) => +new Date(a.snapshotDate) - +new Date(b.snapshotDate));
  const atOrBefore = (d: Date) => [...sorted].reverse().find(s => +new Date(s.snapshotDate) <= +d);
  const a = atOrBefore(start);
  const b = atOrBefore(end);
  if (!a || !b || a === b) return null;
  return [a, b];
}

export function buildBridge(start: SnapshotLike, end: SnapshotLike, txns: BridgeTxn[]): NetWorthBridge {
  const sa = start.breakdown?.assets ?? {}, ea = end.breakdown?.assets ?? {};
  const sl = start.breakdown?.liabilities ?? {}, el = end.breakdown?.liabilities ?? {};
  const t0 = new Date(start.snapshotDate), t1 = new Date(end.snapshotDate);

  // Money you moved into investment accounts during the period: the paying side
  // of each contribution, so a transfer counted on both sides is counted once.
  const contributions = round2(txns
    .filter(t => t.type === "expense" && t.amount > 0 && INVEST_RE.test(String(t.category ?? "").replace(/[-_]/g, " ")) && spendingGroup(t.category) === "savings")
    .filter(t => { const d = new Date(t.date); return d > t0 && d <= t1; })
    .reduce((s, t) => s + t.amount, 0));

  const invDelta = n(ea.investments) - n(sa.investments);
  const raw: BridgeItem[] = [
    { key: "cash", label: "Cash", value: n(ea.cash) - n(sa.cash) },
    { key: "contributions", label: "Invested", value: contributions },
    { key: "growth", label: "Market growth", value: invDelta - contributions },
    { key: "realEstate", label: "Property value", value: n(ea.realEstate) - n(sa.realEstate) },
    { key: "otherAssets", label: "Other assets", value: n(ea.otherAssets) - n(sa.otherAssets) },
    { key: "mortgages", label: "Mortgage", value: n(sl.mortgages) - n(el.mortgages) },
    { key: "creditCard", label: "Credit cards", value: n(sl.creditCard) - n(el.creditCard) },
    { key: "loans", label: "Loans", value: n(sl.loans) - n(el.loans) },
    { key: "otherLiabilities", label: "Other debt", value: n(sl.otherLiabilities) - n(el.otherLiabilities) },
  ];

  const change = round2(end.netWorth - start.netWorth);
  const items = raw.map(i => ({ ...i, value: round2(i.value) })).filter(i => Math.abs(i.value) >= 0.5);
  // Snapshots store totals and breakdowns separately; any rounding or
  // uncategorised difference goes in one line so the bars always add up.
  const residual = round2(change - items.reduce((s, i) => s + i.value, 0));
  if (Math.abs(residual) >= 0.5) items.push({ key: "unexplained", label: "Other changes", value: residual });

  return {
    from: t0.toISOString(),
    to: t1.toISOString(),
    startNetWorth: round2(start.netWorth),
    endNetWorth: round2(end.netWorth),
    change,
    items,
    contributions,
  };
}
