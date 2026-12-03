import { describe, it, expect } from "vitest";
import { buildSankey, type MoneyFlowResponse } from "../utils/moneyFlowSankey";

const base: MoneyFlowResponse = {
  months: 3,
  periodStart: "2026-07",
  periodEnd: "2026-09",
  incomeSources: [
    { name: "Employment Income", monthly: 5000 },
    { name: "Government Transfer", monthly: 120 },
  ],
  totalIncome: 5120,
  groups: [
    { key: "home", label: "Home & utilities", monthly: 2100, categories: [{ name: "Rent", monthly: 2000 }, { name: "Internet", monthly: 100 }] },
    { key: "savings", label: "Savings & investing", monthly: 500, categories: [{ name: "TFSA Contribution", monthly: 500 }] },
  ],
  totalOutflow: 2600,
  unallocated: 2520,
  shortfall: 0,
  savingsRate: 9.77,
  payroll: null,
};

// Every node that has links on both sides must pass on exactly what it receives.
function expectBalanced(nodes: { name: string }[], links: { source: number; target: number; value: number }[]) {
  nodes.forEach((n, i) => {
    const inflow = links.filter(l => l.target === i).reduce((s, l) => s + l.value, 0);
    const outflow = links.filter(l => l.source === i).reduce((s, l) => s + l.value, 0);
    if (inflow > 0 && outflow > 0) expect(outflow, n.name).toBeCloseTo(inflow, 1);
  });
}

describe("buildSankey", () => {
  it("routes income through the pool into groups, categories and what is left over", () => {
    const { nodes, links } = buildSankey(base);
    const names = nodes.map(n => n.name);
    expect(names).toContain("Available each month");
    expect(names).toContain("Rent");
    expect(names).toContain("Left in your accounts");
    expect(names).not.toContain("Drawn from savings or credit");
    expectBalanced(nodes, links);
  });

  it("adds a shortfall source when spending is larger than income", () => {
    const flow = { ...base, groups: [{ ...base.groups[0], monthly: 6000, categories: [{ name: "Rent", monthly: 6000 }] }], totalOutflow: 6000, unallocated: 0, shortfall: 880 };
    const { nodes, links } = buildSankey(flow);
    const shortfall = nodes.find(n => n.kind === "shortfall");
    expect(shortfall?.value).toBe(880);
    expect(nodes.some(n => n.kind === "unallocated")).toBe(false);
    expectBalanced(nodes, links);
  });

  it("starts at gross pay when a salary is given, adding the deductions on top of actual deposits", () => {
    const flow: MoneyFlowResponse = {
      ...base,
      payroll: { province: "ON", grossMonthly: 7000, federalTaxMonthly: 800, provincialTaxMonthly: 450, cppMonthly: 330, eiMonthly: 90, netMonthly: 5330, isQC: false },
    };
    const built = buildSankey(flow);
    const gross = built.nodes.find(n => n.kind === "gross")!;
    expect(gross.value).toBe(5000 + 800 + 450 + 330 + 90);
    expect(built.nodes.filter(n => n.kind === "deduction").map(n => n.name)).toEqual(["Federal income tax", "Provincial income tax", "CPP", "EI"]);
    expect(built.employmentTakeHome).toBe(5000);
    expect(built.payMismatch).toBeNull(); // 5,330 vs 5,000 is within 10%
    expectBalanced(built.nodes, built.links);
  });

  it("names Quebec's deductions and flags a large gap between formula and deposits", () => {
    const flow: MoneyFlowResponse = {
      ...base,
      payroll: { province: "QC", grossMonthly: 9000, federalTaxMonthly: 900, provincialTaxMonthly: 1000, cppMonthly: 400, eiMonthly: 120, netMonthly: 6580, isQC: true },
    };
    const built = buildSankey(flow);
    expect(built.nodes.map(n => n.name)).toEqual(expect.arrayContaining(["Quebec income tax", "QPP", "EI + QPIP"]));
    expect(built.payMismatch).toEqual({ expectedNet: 6580, observedNet: 5000 });
  });

  it("drops flows under 50 cents and renumbers links to the remaining nodes", () => {
    const flow = { ...base, incomeSources: [...base.incomeSources, { name: "Interest", monthly: 0.2 }] };
    const { nodes, links } = buildSankey(flow);
    expect(nodes.map(n => n.name)).not.toContain("Interest");
    links.forEach(l => {
      expect(nodes[l.source]).toBeDefined();
      expect(nodes[l.target]).toBeDefined();
    });
  });
});
