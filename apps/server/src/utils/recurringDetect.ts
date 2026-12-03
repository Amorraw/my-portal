// Finds recurring transactions (pay, rent, subscriptions) in a transaction
// history: same normalised description, a regular interval, a steady amount.
// Shared by GET /api/recurring/detect, the cash-flow forecast and the
// subscription price-creep alerts.

export function advanceDate(date: Date, frequency: string): Date {
  const d = new Date(date);
  switch (frequency) {
    case "daily":     d.setDate(d.getDate() + 1); break;
    case "weekly":    d.setDate(d.getDate() + 7); break;
    case "biweekly":  d.setDate(d.getDate() + 14); break;
    case "monthly":   d.setMonth(d.getMonth() + 1); break;
    case "quarterly": d.setMonth(d.getMonth() + 3); break;
    case "yearly":    d.setFullYear(d.getFullYear() + 1); break;
  }
  return d;
}

// Strip store numbers, reference IDs, and domain suffixes so "Tim Hortons #1234"
// and "Tim Hortons #5678" group together.
export function normalizeDesc(s: string): string {
  return s
    .toLowerCase()
    .replace(/\.com\b/g, "")
    .replace(/[#*@]/g, " ")
    .replace(/\b\d{4,}\b/g, "")   // remove 4+ digit sequences (store/ref IDs)
    .replace(/\s+/g, " ")
    .trim();
}

interface FrequencyBand {
  name: string;
  min: number;  // days
  max: number;
  minOccurrences: number;
}

export const FREQUENCY_BANDS: FrequencyBand[] = [
  { name: "daily",     min: 1,   max: 2,   minOccurrences: 5 },
  { name: "weekly",    min: 5,   max: 9,   minOccurrences: 3 },
  { name: "biweekly",  min: 12,  max: 16,  minOccurrences: 3 },
  { name: "monthly",   min: 25,  max: 36,  minOccurrences: 2 },
  { name: "quarterly", min: 80,  max: 100, minOccurrences: 2 },
  { name: "yearly",    min: 340, max: 390, minOccurrences: 2 },
];

export function classifyFrequency(meanDays: number): string | null {
  for (const band of FREQUENCY_BANDS) {
    if (meanDays >= band.min && meanDays <= band.max) return band.name;
  }
  return null;
}

function mean(arr: number[]): number {
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function stddev(arr: number[], avg: number): number {
  return Math.sqrt(arr.reduce((s, v) => s + Math.pow(v - avg, 2), 0) / arr.length);
}

export interface DetectTxn {
  _id?: any;
  type: string;
  amount: number;
  description?: string | null;
  category?: string | null;
  date: Date | string;
  accountId?: any;
}

export interface RecurringSeries {
  key: string;            // normalised description
  name: string;           // the most common original description
  type: "income" | "expense";
  category: string;
  frequency: string;
  confidence: number;     // 0–1
  occurrences: number;
  amount: number;         // average absolute amount
  lastDate: Date;
  nextDueDate: Date;
  accountId?: string;
  /** Every occurrence, oldest first: used for price-change detection. */
  history: { date: Date; amount: number }[];
}

/**
 * Groups transactions by normalised description and keeps the groups whose
 * intervals and amounts are regular enough. Transactions must be non-transfer
 * and have a description; order doesn't matter.
 */
export function detectRecurring(transactions: DetectTxn[]): RecurringSeries[] {
  const sorted = [...transactions].sort((a, b) => +new Date(a.date) - +new Date(b.date));
  const groups = new Map<string, DetectTxn[]>();
  for (const t of sorted) {
    const key = normalizeDesc(t.description || "");
    if (key.length < 3) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(t);
  }

  const results: RecurringSeries[] = [];
  for (const [key, txns] of groups) {
    if (txns.length < 2) continue;

    const dates = txns.map((t) => new Date(t.date).getTime());
    const intervals: number[] = [];
    for (let i = 1; i < dates.length; i++) intervals.push((dates[i] - dates[i - 1]) / 86400000);

    const avgInterval = mean(intervals);
    const frequency = classifyFrequency(avgInterval);
    if (!frequency) continue;

    // Enforce minimum occurrence count per frequency type
    const band = FREQUENCY_BANDS.find((b) => b.name === frequency)!;
    if (txns.length < band.minOccurrences) continue;

    // Interval regularity: coefficient of variation
    const intervalSd = stddev(intervals, avgInterval);
    const intervalCv = avgInterval > 0 ? intervalSd / avgInterval : 1;
    const regularityScore = Math.max(0, 1 - intervalCv * 2);

    // Amount consistency
    const amounts = txns.map((t) => Math.abs(t.amount));
    const avgAmount = mean(amounts);
    const amountSd = stddev(amounts, avgAmount);
    const amountCv = avgAmount > 0 ? amountSd / avgAmount : 1;
    const amountScore = Math.max(0, 1 - amountCv * 3);

    // Bonus for more occurrences (caps at 6)
    const occurrenceScore = Math.min(1, txns.length / 6);

    const confidence = regularityScore * 0.5 + amountScore * 0.3 + occurrenceScore * 0.2;
    if (confidence < 0.4) continue;

    const lastTxn = txns[txns.length - 1];
    const lastDate = new Date(lastTxn.date);

    // Representative name: the most common description in the group
    const descCount = new Map<string, number>();
    for (const t of txns) {
      const d = t.description || "";
      descCount.set(d, (descCount.get(d) || 0) + 1);
    }
    const name = [...descCount.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const incomeCount = txns.filter((t) => t.type === "income").length;

    results.push({
      key,
      name,
      type: incomeCount > txns.length / 2 ? "income" : "expense",
      category: lastTxn.category || "Other",
      frequency,
      confidence: Math.round(confidence * 100) / 100,
      occurrences: txns.length,
      amount: Math.round(avgAmount * 100) / 100,
      lastDate,
      nextDueDate: advanceDate(lastDate, frequency),
      accountId: lastTxn.accountId?.toString(),
      history: txns.map(t => ({ date: new Date(t.date), amount: Math.abs(t.amount) })),
    });
  }

  // Sort by confidence desc, then occurrences desc
  results.sort((a, b) => b.confidence - a.confidence || b.occurrences - a.occurrences);
  return results;
}
