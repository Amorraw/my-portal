// Turns the /insights/money-flow response into the nodes and links a Sankey
// diagram needs. Kept apart from the page so the balancing rules can be tested:
// every node's inflow must equal its outflow, or the diagram lies.

export interface FlowCategory { name: string; monthly: number; }
export interface FlowGroup { key: string; label: string; monthly: number; categories: FlowCategory[]; }
export interface Payroll {
  province: string;
  grossMonthly: number;
  federalTaxMonthly: number;
  provincialTaxMonthly: number;
  cppMonthly: number;
  eiMonthly: number;
  netMonthly: number;
  isQC: boolean;
}
export interface MoneyFlowResponse {
  months: number;
  periodStart: string;
  periodEnd: string;
  incomeSources: FlowCategory[];
  totalIncome: number;
  groups: FlowGroup[];
  totalOutflow: number;
  unallocated: number;
  shortfall: number;
  savingsRate: number;
  payroll: Payroll | null;
}

export type NodeKind = "gross" | "deduction" | "income" | "shortfall" | "pool" | "group" | "category" | "unallocated";
export interface SankeyNode { name: string; kind: NodeKind; value: number; group?: string; }
export interface SankeyLink { source: number; target: number; value: number; }

/** Income categories that are pay from a job, so the gross-pay view can sit in front of them. */
export const EMPLOYMENT_RE = /\b(employment|employ\w*|salary|salaries|payroll|wages?|paycheque|paycheck|full-time income|part-time income)\b/i;

const MIN_LINK = 0.5; // dollars; smaller flows are dropped so the diagram stays readable

export interface BuiltSankey {
  nodes: SankeyNode[];
  links: SankeyLink[];
  /** Observed take-home pay from jobs, before the gross-pay view was layered in front. */
  employmentTakeHome: number;
  /** Set when a gross salary was given and its formula net pay differs from the deposits by more than 10%. */
  payMismatch: { expectedNet: number; observedNet: number } | null;
}

export function buildSankey(flow: MoneyFlowResponse): BuiltSankey {
  const nodes: SankeyNode[] = [];
  const links: SankeyLink[] = [];
  const add = (n: SankeyNode) => (nodes.push(n), nodes.length - 1);
  const link = (source: number, target: number, value: number) => {
    if (value >= MIN_LINK) links.push({ source, target, value: Math.round(value * 100) / 100 });
  };

  const poolValue = flow.totalIncome + flow.shortfall;
  const pool = add({ name: "Available each month", kind: "pool", value: poolValue });

  const employment = flow.incomeSources.filter(s => EMPLOYMENT_RE.test(s.name));
  const other = flow.incomeSources.filter(s => !EMPLOYMENT_RE.test(s.name));
  const employmentTakeHome = employment.reduce((s, c) => s + c.monthly, 0);

  let payMismatch: BuiltSankey["payMismatch"] = null;
  const p = flow.payroll;
  if (p && employmentTakeHome > 0) {
    // Gross = what actually arrived + what the CRA formulas say was taken off.
    const deductions = [
      { name: "Federal income tax", value: p.federalTaxMonthly },
      { name: p.isQC ? "Quebec income tax" : "Provincial income tax", value: p.provincialTaxMonthly },
      { name: p.isQC ? "QPP" : "CPP", value: p.cppMonthly },
      { name: p.isQC ? "EI + QPIP" : "EI", value: p.eiMonthly },
    ];
    const totalDeductions = deductions.reduce((s, d) => s + d.value, 0);
    const gross = add({ name: "Gross pay (estimated)", kind: "gross", value: employmentTakeHome + totalDeductions });
    for (const d of deductions) link(gross, add({ name: d.name, kind: "deduction", value: d.value }), d.value);
    const takeHome = add({ name: "Take-home pay", kind: "income", value: employmentTakeHome });
    link(gross, takeHome, employmentTakeHome);
    link(takeHome, pool, employmentTakeHome);
    if (Math.abs(p.netMonthly - employmentTakeHome) > 0.1 * p.netMonthly) {
      payMismatch = { expectedNet: p.netMonthly, observedNet: employmentTakeHome };
    }
  } else {
    for (const s of employment) link(add({ name: s.name, kind: "income", value: s.monthly }), pool, s.monthly);
  }
  for (const s of other) link(add({ name: s.name, kind: "income", value: s.monthly }), pool, s.monthly);
  if (flow.shortfall > 0) {
    link(add({ name: "Drawn from savings or credit", kind: "shortfall", value: flow.shortfall }), pool, flow.shortfall);
  }

  for (const g of flow.groups) {
    const gi = add({ name: g.label, kind: "group", value: g.monthly, group: g.key });
    link(pool, gi, g.monthly);
    for (const c of g.categories) link(gi, add({ name: c.name, kind: "category", value: c.monthly, group: g.key }), c.monthly);
  }
  if (flow.unallocated > 0) {
    link(pool, add({ name: "Left in your accounts", kind: "unallocated", value: flow.unallocated }), flow.unallocated);
  }

  // Drop nodes that ended up with no links (all their flows were under MIN_LINK) and renumber.
  const used = new Set(links.flatMap(l => [l.source, l.target]));
  const remap = new Map<number, number>();
  const kept: SankeyNode[] = [];
  nodes.forEach((n, i) => { if (used.has(i)) { remap.set(i, kept.length); kept.push(n); } });
  return {
    nodes: kept,
    links: links.map(l => ({ ...l, source: remap.get(l.source)!, target: remap.get(l.target)! })),
    employmentTakeHome,
    payMismatch,
  };
}
