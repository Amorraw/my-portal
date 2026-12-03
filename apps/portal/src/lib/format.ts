const money = new Intl.NumberFormat(undefined, { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
export const fmtMoney = (n: number | undefined | null) => (n == null || Number.isNaN(n) ? "—" : money.format(n));
export const fmtPct = (n: number | undefined | null) => (n == null || Number.isNaN(n) ? "—" : `${Math.round(n)}%`);
export const fmtDate = (d: string | Date) =>
  new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}
