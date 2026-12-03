// Income routes: Canadian paycheck calculator, CCB/GST benefits, and live CPI data

import { Router } from "express";
import https from "https";
import { requireLogin } from "../middleware/requireLogin";
import { computePaycheck } from "../utils/payroll";
import { calcCcb, CCB } from "../utils/ccb";

// The payroll maths lives in utils/payroll.ts so the analytics pages compute
// take-home pay the same way; re-exported for existing importers.
export { FEDERAL_BRACKETS, PROV } from "../utils/payroll";

const router = Router();
router.use(requireLogin);

// POST /paycheck — compute net pay after CPP/QPP, EI, federal and provincial income tax
router.post("/paycheck", (req, res, next) => {
  try {
    res.json(computePaycheck(req.body));
  } catch (err) { next(err); }
});

// POST /ccb — estimate annual/monthly Canada Child Benefit based on income and children's ages
router.post("/ccb", (req, res, next) => {
  try {
    const { netFamilyIncome = 0, children = [] } = req.body as {
      netFamilyIncome: number;
      children: Array<{ age: number }>;
    };

    const income = Number(netFamilyIncome);
    const r = calcCcb(income, children.map(c => Number(c.age)));
    if (r.maxAnnual === 0) return res.json({ maxAnnual: 0, annual: 0, monthly: 0, phaseOutRate: 0, notes: ["No eligible children (must be under 18)."] });

    // Two-step phase-out (CRA): a rate between the thresholds, then a fixed amount plus a lower rate above.
    const k = Math.min(r.totalChildren, 4);
    res.json({
      maxAnnual: r.maxAnnual, annual: r.annual, monthly: r.monthly,
      under6: r.under6, age6to17: r.age6to17, totalChildren: r.totalChildren,
      phaseOutRate: income > CCB.threshold2 ? CCB.rate2[k] : CCB.rate1[k],
      threshold: CCB.threshold1, threshold2: CCB.threshold2, reduction: r.reduction, income,
      period: CCB.period,
      notes: [
        `Amounts for the ${CCB.period} payment period, based on 2025 family net income.`,
        "CCB is non-taxable — you do not report it as income.",
        "Based on prior-year net family income (line 23600 of both partners).",
        "A Child Disability Benefit is added for a child eligible for the disability tax credit (DTC).",
        "CCB is recalculated every July based on the prior year's tax return.",
      ],
    });
  } catch (err) { next(err); }
});

// POST /gst-credit — estimate annual GST/HST credit and quarterly payment amounts
router.post("/gst-credit", (req, res, next) => {
  try {
    const { netFamilyIncome = 0, hasSpouse = false, childrenUnder19 = 0 } = req.body;
    const income = Number(netFamilyIncome);

    const baseCredit = 496;
    const spouseCredit = hasSpouse ? 496 : 0;
    const childCredit = Number(childrenUnder19) * 130;
    // Single parents get the spousal credit for their first child
    const singleParentBonus = !hasSpouse && Number(childrenUnder19) > 0 ? 496 : 0;
    const maxAnnual = baseCredit + spouseCredit + childCredit + singleParentBonus;

    const threshold = 43794;
    const reduction = income > threshold ? (income - threshold) * 0.05 : 0;
    const annual = Math.max(0, maxAnnual - reduction);

    res.json({
      maxAnnual, annual, quarterly: annual / 4,
      threshold, reduction,
      notes: [
        "GST/HST credit is non-taxable and paid quarterly (Jan, Apr, Jul, Oct).",
        "Based on prior-year net income from your tax return.",
        "You must file a tax return even with $0 income to receive the credit.",
        "The credit is reduced by 5% of net family income over $43,794.",
      ],
    });
  } catch (err) { next(err); }
});

// GET /cpi — return 2024 CPI by category plus live core inflation from Bank of Canada API
router.get("/cpi", async (_req, res) => {
  // Hardcoded 2024 Statistics Canada CPI (year-over-year % change, approximate 12-month avg)
  const categories = [
    { name: "All-items CPI",                  yoy: 2.7,  weight: 100, budgetCategory: "total" },
    { name: "Food — grocery stores",           yoy: 3.2,  weight: 15.8, budgetCategory: "groceries" },
    { name: "Food — restaurants",              yoy: 4.3,  weight: 6.5,  budgetCategory: "dining" },
    { name: "Shelter (rent + owned)",          yoy: 5.9,  weight: 29.0, budgetCategory: "housing" },
    { name: "Household operations & furnishings", yoy: 1.5, weight: 13.5, budgetCategory: "household" },
    { name: "Clothing and footwear",           yoy: 1.4,  weight: 4.5,  budgetCategory: "clothing" },
    { name: "Transportation (incl. gasoline)", yoy: 0.2,  weight: 17.1, budgetCategory: "transport" },
    { name: "Health and personal care",        yoy: 2.9,  weight: 5.0,  budgetCategory: "health" },
    { name: "Recreation, education, reading",  yoy: 1.6,  weight: 8.2,  budgetCategory: "recreation" },
    { name: "Alcoholic beverages & tobacco",   yoy: 3.2,  weight: 3.4,  budgetCategory: "other" },
  ];

  // Try Bank of Canada Valet API for live core inflation (CPIW = weighted median)
  let liveRate: number | null = null;
  let liveDate: string | null = null;
  try {
    const raw = await new Promise<string>((resolve, reject) => {
      const req = https.get("https://www.bankofcanada.ca/valet/observations/CPIW/json?recent=1", (r) => {
        let data = "";
        r.on("data", (c: string) => { data += c; });
        r.on("end", () => resolve(data));
      });
      req.on("error", reject);
      req.setTimeout(4000, () => { req.destroy(); reject(new Error("timeout")); });
    });
    const json = JSON.parse(raw);
    const obs = json?.observations;
    if (obs && obs.length > 0) {
      const latest = obs[obs.length - 1];
      liveRate = parseFloat(latest?.CPIW?.v ?? "0");
      liveDate = latest?.d ?? null;
    }
  } catch {
    // Fail silently — we still return hardcoded data
  }

  res.json({
    categories,
    liveCore: liveRate,
    liveCoreDate: liveDate,
    source: "Statistics Canada Table 18-10-0004-01 (2024 avg). Core inflation from Bank of Canada Valet API (CPIW).",
    baseYear: 2002,
    asOf: "2024",
  });
});

export default router;
