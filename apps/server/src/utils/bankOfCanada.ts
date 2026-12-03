// Latest values from the Bank of Canada Valet API (no key needed), cached for
// six hours. Failures return null so a page never breaks because the Bank's
// site is slow or down; callers fall back to their own defaults.
//   V39079      target for the overnight rate (the policy rate)
//   V80691335   posted 5-year conventional mortgage rate (chartered banks)
//   V122667786  5-year-and-over fixed rate on new uninsured residential mortgages
//               (what borrowers actually got; monthly, lags a couple of months)
const VALET = "https://www.bankofcanada.ca/valet/observations";
const TTL_MS = 6 * 60 * 60 * 1000;

export interface ValetValue { value: number; date: string; series: string; }

const cache = new Map<string, { at: number; v: ValetValue | null }>();

export async function latestValet(series: string, timeoutMs = 4000): Promise<ValetValue | null> {
  const hit = cache.get(series);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.v;
  let v: ValetValue | null = null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(`${VALET}/${series}/json?recent=1`, { signal: ctrl.signal });
    clearTimeout(t);
    if (res.ok) {
      const json: any = await res.json();
      const obs = json?.observations?.[json.observations.length - 1];
      const n = parseFloat(obs?.[series]?.v);
      if (Number.isFinite(n)) v = { value: n, date: obs.d, series };
    }
  } catch {
    v = null;
  }
  cache.set(series, { at: Date.now(), v });
  return v;
}

export const BOC_SERIES = {
  policyRate: "V39079",
  posted5yr: "V80691335",
  typical5yrFixed: "V122667786",
} as const;
