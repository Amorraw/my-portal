// Radial gauge showing a 0-100 value with traffic-light colouring and centre text
import { RadialBarChart, RadialBar, ResponsiveContainer, Tooltip } from "recharts";
import { COLORS, fmtPct } from "./ChartTheme";

interface Props {
  /** 0–100 */
  value:        number;
  label:        string;
  sublabel?:    string;
  color?:       string;
  size?:        number;
  formatValue?: (v: number) => string;
  /** Colour thresholds: below warn = green, below danger = amber, else red */
  warnAt?:      number;
  dangerAt?:    number;
  /**
   * Set false to print the clamped 0–100 arc value instead of the true value.
   * Defaults to true: the arc is necessarily clamped, but the centre text must
   * report reality, or a −87% savings rate silently renders as "0.0%" and
   * contradicts the same figure shown elsewhere on the page.
   */
  showTrueValue?: boolean;
  /** When true, higher = worse (e.g. debt ratio). When false, higher = better (e.g. goal progress). */
  invertScale?: boolean;
}

// Picks green/amber/red based on thresholds; invertScale=true treats higher as worse
function resolveColor(
  value: number,
  color: string | undefined,
  warnAt: number | undefined,
  dangerAt: number | undefined,
  invertScale: boolean,
): string {
  if (color) return color;
  if (warnAt === undefined || dangerAt === undefined) return COLORS.net;

  if (invertScale) {
    // higher is worse
    if (value >= dangerAt) return COLORS.expense;
    if (value >= warnAt)   return COLORS.debt;
    return COLORS.income;
  } else {
    // higher is better
    if (value >= dangerAt) return COLORS.income;
    if (value >= warnAt)   return "#F59E0B";
    return COLORS.expense;
  }
}

/**
 * Split a raw value into the number the arc can draw (0–100) and the number the
 * label should print (the truth). Exported for tests: printing the clamped value
 * is what made a −87% savings rate read as "0.0%" while the KPI card above it
 * showed −87.0%.
 */
export function resolveGaugeValues(value: number, showTrueValue = true) {
  const safeValue = isFinite(value) ? value : 0;
  const arcValue = Math.min(100, Math.max(0, safeValue));
  return { safeValue, arcValue, displayed: showTrueValue ? safeValue : arcValue };
}

// Renders single radial gauge with resolved colour and overlaid value text
export default function ProgressGauge({
  value,
  label,
  sublabel,
  color,
  size        = 120,
  formatValue = fmtPct,
  warnAt,
  dangerAt,
  invertScale = false,
  showTrueValue = true,
}: Props) {
  // The arc can only represent 0–100; the label reports the real number.
  const { safeValue, arcValue: clamped, displayed } = resolveGaugeValues(value, showTrueValue);
  const fill = resolveColor(safeValue, color, warnAt, dangerAt, invertScale);

  const chartData = [
    { name: label, value: clamped, fill },
  ];

  return (
    <div style={{ textAlign: "center", width: size }}>
      <div style={{ position: "relative", width: size, height: size }}>
        <ResponsiveContainer width="100%" height="100%">
          <RadialBarChart
            cx="50%"
            cy="50%"
            innerRadius="62%"
            outerRadius="88%"
            startAngle={210}
            endAngle={-30}
            data={chartData}
            barSize={10}
          >
            {/* Track (background) */}
            <RadialBar
              dataKey="value"
              cornerRadius={6}
              background={{ fill: "var(--border)" }}
            />
            <Tooltip
              content={({ active, payload }) =>
                active && payload?.[0] ? (
                  <div style={{
                    background: "#1F2937", color: "#F9FAFB",
                    padding: "3px 8px", borderRadius: 4, fontSize: 11,
                  }}>
                    {label}: {formatValue(displayed)}
                  </div>
                ) : null
              }
            />
          </RadialBarChart>
        </ResponsiveContainer>

        {/* Centre text */}
        <div style={{
          position: "absolute", inset: 0,
          display: "flex", flexDirection: "column",
          alignItems: "center", justifyContent: "center",
          pointerEvents: "none",
        }}>
          <span style={{ fontSize: 15, fontWeight: 700, color: fill, lineHeight: 1.1 }}>
            {formatValue(displayed)}
          </span>
        </div>
      </div>

      <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text)", marginTop: 2, lineHeight: 1.3 }}>
        {label}
      </div>
      {sublabel && (
        <div style={{ fontSize: 10, color: "var(--text-light)", marginTop: 1 }}>
          {sublabel}
        </div>
      )}
    </div>
  );
}

// Flex row wrapper for displaying several ProgressGauge components side by side
export function GaugeRow({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      display: "flex", flexWrap: "wrap", gap: 16,
      justifyContent: "center", alignItems: "flex-start",
      padding: "8px 0",
    }}>
      {children}
    </div>
  );
}
