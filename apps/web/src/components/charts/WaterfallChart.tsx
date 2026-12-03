import {
  ComposedChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Cell, ResponsiveContainer, LabelList, ReferenceLine,
} from "recharts";
import { COLORS, AXIS_STYLE, TOOLTIP_STYLE, fmtCADShort, fmtCAD } from "./ChartTheme";

export interface WaterfallEntry {
  name:   string;
  value:  number;
  /** "total" = full bar from zero (gross, net pay); "delta" = floating bar */
  type?:  "total" | "delta";
  color?: string;
}

export interface WaterfallRow {
  name:     string;
  /** [low, high] — drawn as a range bar, so negative values and totals work. */
  range:    [number, number];
  fill:     string;
  rawValue: number;
  isTotal:  boolean;
}

/**
 * The y-axis window for a "fit" chart: just around the totals and running
 * values, so small changes between two large totals are visible. Totals are
 * then drawn from the bottom of this window instead of from zero.
 */
export function fitDomain(entries: WaterfallEntry[]): [number, number] {
  let running = 0;
  const points: number[] = [];
  for (const e of entries) {
    running = e.type === "total" ? e.value : running + e.value;
    points.push(running);
  }
  const lo = Math.min(...points), hi = Math.max(...points);
  const pad = (hi - lo) * 0.25 || Math.max(1, Math.abs(hi) * 0.05);
  return [lo - pad, hi + pad];
}

// Each bar spans [low, high]. A total runs from the baseline (zero, or the
// bottom of the fitted window) to its value and resets the running total; a
// delta floats from the running total to running + value.
export function buildWaterfallRows(entries: WaterfallEntry[], baseline = 0): WaterfallRow[] {
  let running = 0;
  return entries.map(entry => {
    const isTotal = entry.type === "total";
    const isNeg   = entry.value < 0;
    let range: [number, number];
    if (isTotal) {
      range   = [Math.min(baseline, entry.value), Math.max(baseline, entry.value)];
      running = entry.value;
    } else {
      const next = running + entry.value;
      range   = [Math.min(running, next), Math.max(running, next)];
      running = next;
    }
    const fill = entry.color ?? (
      isTotal ? COLORS.assets :
      isNeg   ? COLORS.expense :
                COLORS.income
    );
    return { name: entry.name, range, fill, rawValue: entry.value, isTotal };
  });
}

interface Props {
  data:        WaterfallEntry[];
  height?:     number;
  formatY?:    (v: number) => string;
  formatTip?:  (v: number) => string;
  /** "zero" (default) starts the axis at 0; "fit" zooms to the values so small changes show. */
  baseline?:   "zero" | "fit";
}

export default function WaterfallChart({
  data,
  height     = 220,
  formatY    = fmtCADShort,
  formatTip  = fmtCAD,
  baseline   = "zero",
}: Props) {
  if (!data || data.length === 0) {
    return (
      <div style={{
        height, display: "flex", alignItems: "center", justifyContent: "center",
        color: "#9CA3AF", fontSize: 13, background: "#F9FAFB", borderRadius: 8,
      }}>
        No data yet
      </div>
    );
  }

  const domain = baseline === "fit" ? fitDomain(data) : undefined;
  const rows = buildWaterfallRows(data, domain ? domain[0] : 0);
  const hasNegative = !domain && rows.some(r => r.range[0] < 0);

  const CustomTooltip = ({ active, label }: any) => {
    if (!active) return null;
    const row = rows.find(r => r.name === label);
    if (!row) return null;
    return (
      <div style={{
        ...TOOLTIP_STYLE.contentStyle,
        padding: "6px 10px",
      }}>
        <div style={{ fontWeight: 600, marginBottom: 2, fontSize: 12 }}>{label}</div>
        <div style={{ fontSize: 12, color: row.fill }}>
          {formatTip(row.rawValue)}
        </div>
      </div>
    );
  };

  return (
    <div style={{ width: "100%", minWidth: 0 }}>
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={rows} margin={{ top: 16, right: 16, bottom: 0, left: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
        <XAxis
          dataKey="name"
          tick={{ ...AXIS_STYLE, fontSize: 9 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tickFormatter={formatY}
          tick={AXIS_STYLE}
          axisLine={false}
          tickLine={false}
          width={54}
          domain={domain ?? ["auto", "auto"]}
          allowDataOverflow={!!domain}
        />
        {hasNegative && <ReferenceLine y={0} stroke="#9CA3AF" />}
        <Tooltip content={<CustomTooltip />} cursor={{ fill: "rgba(0,0,0,0.04)" }} />

        <Bar dataKey="range" radius={[3, 3, 3, 3]} maxBarSize={44} isAnimationActive={false}>
          {rows.map((row, i) => (
            <Cell key={i} fill={row.fill} />
          ))}
          <LabelList
            dataKey="rawValue"
            position="top"
            formatter={((v: any) => formatY(Number(v))) as any}
            style={{ fontSize: 9, fill: "#6B7280" }}
          />
        </Bar>
      </ComposedChart>
    </ResponsiveContainer>
    </div>
  );
}
