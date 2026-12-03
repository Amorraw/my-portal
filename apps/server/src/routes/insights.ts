// Analytics that explain a user's own numbers: where money goes, what changed,
// what is likely next. Each endpoint gathers the user's data and hands it to a
// pure function in utils/insights/, which is where the logic (and its tests) live.
import { Router, Request, Response, NextFunction } from "express";
import { requireAuth } from "../middleware/requireLogin";
import { Transaction } from "../models/Transaction";
import { buildMoneyFlow, flowWindow } from "../utils/insights/moneyFlow";
import { computePaycheck } from "../utils/payroll";
import { buildStaircase } from "../utils/insights/taxStaircase";
import { buildBridge, pickSnapshots } from "../utils/insights/netWorthBridge";
import { NetWorthSnapshot } from "../models/NetWorthSnapshot";
import { Debt } from "../models/Debt";
import { buildDebtRace } from "../utils/insights/debtRace";
import { buildCashFlowForecast } from "../utils/insights/cashFlowForecast";
import { Account } from "../models/Account";
import { proxyML, buildMonthlySpending } from "./ml";
import { buildSpendingChange } from "../utils/insights/spendingChange";
import { spendingGroup } from "../utils/insights/spendingGroups";
import { goalOdds } from "../utils/insights/goalOdds";
import { monthlySurpluses } from "../utils/insights/surplus";
import { dropRevolvingPayments } from "../utils/insights/transfers";
import { findPriceChanges } from "../utils/insights/priceCreep";
import { buildRenewal, amortizationMonths } from "../utils/insights/mortgageRenewal";
import { latestValet, BOC_SERIES } from "../utils/bankOfCanada";
import { buildRunway } from "../utils/insights/runway";
import { compareWhatIf } from "../utils/insights/whatIf";
import { detectRecurring } from "../utils/recurringDetect";
import { Goal } from "../models/Goal";
import { categorizeTransaction } from "../utils/categorization";
import { PROVINCE_NAMES } from "../utils/taxPlanner";

const router = Router();
router.use(requireAuth);

const uid = (req: Request) => (req.user as any)._id;

/** account id → account type, for telling card payments from loan payments. */
async function accountTypes(userId: any): Promise<Map<string, string>> {
  const accounts = await Account.find({ userId }, { type: 1 }).lean();
  return new Map(accounts.map(a => [String(a._id), a.type]));
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

// GET /money-flow?months=3[&grossAnnual=85000&province=ON]
// Monthly averages over the last `months` complete months. With grossAnnual,
// also returns the payroll split (tax, CPP, EI) so the diagram can start at gross pay.
router.get("/money-flow", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const months = clampInt(req.query.months, 1, 12, 3);
    const now = new Date();
    const { start, end } = flowWindow(now, months);
    const [txns, types] = await Promise.all([
      Transaction.find(
        { userId: uid(req), date: { $gte: start, $lt: end } },
        { type: 1, amount: 1, category: 1, date: 1, accountId: 1 },
      ).lean(),
      accountTypes(uid(req)),
    ]);
    // Card payments are transfers when the card's purchases are already counted.
    const flow = buildMoneyFlow(dropRevolvingPayments(txns as any[], types), now, months);

    let payroll = null;
    const grossAnnual = Number(req.query.grossAnnual);
    if (Number.isFinite(grossAnnual) && grossAnnual > 0) {
      const province = String(req.query.province ?? "ON").toUpperCase();
      if (!PROVINCE_NAMES[province]) {
        return res.status(400).json({ message: "province must be a two-letter province or territory code" });
      }
      const p = computePaycheck({ grossAnnual, province });
      payroll = {
        province,
        grossMonthly: p.gross / 12,
        federalTaxMonthly: p.fedTax / 12,
        provincialTaxMonthly: p.provTax / 12,
        cppMonthly: p.totalCPP / 12,
        eiMonthly: p.totalEI / 12,
        netMonthly: p.netAnnual / 12,
        isQC: p.isQC,
      };
    }

    res.json({ ...flow, payroll });
  } catch (err) {
    next(err);
  }
});

// GET /net-worth-bridge?months=1 — how net worth changed over the last `months`,
// between the two closest snapshots.
router.get("/net-worth-bridge", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const months = clampInt(req.query.months, 1, 24, 1);
    const end = new Date();
    const start = new Date(end.getFullYear(), end.getMonth() - months, end.getDate());
    const lookback = new Date(start.getFullYear(), start.getMonth() - 2, 1);
    const snaps = await NetWorthSnapshot.find({ userId: uid(req), snapshotDate: { $gte: lookback, $lte: end } }).lean();
    const pair = pickSnapshots(snaps as any[], start, end);
    if (!pair) {
      return res.json({ bridge: null, message: "Not enough net-worth history yet. A snapshot is saved each time you record your net worth; two are needed, a month or more apart." });
    }
    const txns = await Transaction.find(
      { userId: uid(req), type: "expense", date: { $gt: new Date(pair[0].snapshotDate), $lte: new Date(pair[1].snapshotDate) } },
      { type: 1, amount: 1, category: 1, date: 1 },
    ).lean();
    res.json({ bridge: buildBridge(pair[0] as any, pair[1] as any, txns as any) });
  } catch (err) {
    next(err);
  }
});

// GET /debt-race?extra=200&includeMortgage=false — avalanche vs snowball, month by month.
router.get("/debt-race", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const extra = clampInt(req.query.extra, 0, 100_000, 0);
    const includeMortgage = req.query.includeMortgage === "true";
    const debts = await Debt.find({ userId: uid(req), currentBalance: { $gt: 0 } }).lean();
    const chosen = debts.filter(d => includeMortgage || d.type !== "mortgage");
    if (chosen.length === 0) {
      return res.json({ race: null, message: includeMortgage ? "No debts with a balance to pay off." : "No debts other than a mortgage. Include the mortgage to race it." });
    }
    if (chosen.length === 1) {
      return res.json({ race: null, message: "Avalanche and snowball only differ when there are two or more debts to choose between." });
    }
    res.json({ race: buildDebtRace(chosen as any, extra) });
  } catch (err) {
    next(err);
  }
});

// GET /cash-flow-forecast?days=45 — chequing balance projection and overdraft risk.
router.get("/cash-flow-forecast", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const days = clampInt(req.query.days, 14, 90, 45);
    const accounts = await Account.find({ userId: uid(req), type: { $in: ["chequing", "checking", "savings"] } }).lean();
    // Forecast the chequing accounts bills are paid from; fall back to savings only if that's all there is.
    const chequing = accounts.filter(a => a.type !== "savings");
    const chosen = chequing.length ? chequing : accounts;
    if (chosen.length === 0) {
      return res.json({ forecast: null, message: "Add a chequing account to forecast its balance." });
    }
    const since = new Date();
    since.setDate(since.getDate() - 200);
    const txns = await Transaction.find(
      { userId: uid(req), accountId: { $in: chosen.map(a => a._id) }, date: { $gte: since } },
      { type: 1, amount: 1, description: 1, category: 1, date: 1, accountId: 1 },
    ).lean();
    if (txns.length < 10) {
      return res.json({ forecast: null, message: "The forecast needs a few months of chequing transactions to learn your pay and bill pattern." });
    }
    const startBalance = chosen.reduce((s, a) => s + (a.balance ?? 0), 0);
    const forecast = buildCashFlowForecast({ startBalance, txns: txns as any, now: new Date(), horizonDays: days, seed: Number(String(uid(req)).slice(-6)) || 42 });
    res.json({ forecast, accounts: chosen.map(a => ({ name: a.name, balance: a.balance })) });
  } catch (err) {
    next(err);
  }
});

// GET /spending-change — last complete month vs the six before, per category.
router.get("/spending-change", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const now = new Date();
    const since = new Date(now.getFullYear(), now.getMonth() - 8, 1);
    const txns = await Transaction.find(
      { userId: uid(req), type: "expense", date: { $gte: since } },
      { type: 1, amount: 1, category: 1, date: 1 },
    ).lean();
    res.json(buildSpendingChange(txns as any, now));
  } catch (err) {
    next(err);
  }
});

// GET /forecast-accuracy — how the spending forecasts would have done on the
// last `holdout` months, against a simple recent-average benchmark.
router.get("/forecast-accuracy", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const holdout = clampInt(req.query.holdout, 3, 12, 6);
    // Complete months only (the current month's "actual" would be partial), and
    // spending only: savings and debt transfers are fixed and trivially easy to
    // forecast, which would flatter the accuracy figure.
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const monthly = (await buildMonthlySpending(uid(req), 48)).filter(r => {
      const g = spendingGroup(r.category);
      return r.month !== currentMonth && g !== "savings" && g !== "debt";
    });
    if (monthly.length === 0) return res.json({ result: null, message: "No spending history to test against yet." });
    const result = await proxyML("/backtest", { monthly_spending: monthly, holdout_months: holdout });
    res.json({ result });
  } catch (err: any) {
    if (err?.isNetworkError) return res.status(502).json({ message: err.message });
    next(err);
  }
});

// GET /goal-odds — chance of reaching each active goal by its date.
router.get("/goal-odds", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth() - 12, 1);
    const to = new Date(now.getFullYear(), now.getMonth(), 1);
    const [goals, txns, types] = await Promise.all([
      Goal.find({ userId: uid(req), status: "active" }).lean(),
      Transaction.find({ userId: uid(req), date: { $gte: from, $lt: to } }, { type: 1, amount: 1, category: 1, date: 1, accountId: 1 }).lean(),
      accountTypes(uid(req)),
    ]);
    const surpluses = monthlySurpluses(dropRevolvingPayments(txns as any[], types), from, 12);
    const results = goals
      .map(g => goalOdds({
        id: String(g._id), name: g.name, category: g.category, targetAmount: g.targetAmount,
        currentAmount: g.currentAmount, targetDate: g.targetDate, monthlyContribution: g.monthlyContribution,
      }, surpluses, now))
      .filter(Boolean);
    res.json({ goals: results, surpluses, monthsOfHistory: surpluses.length });
  } catch (err) {
    next(err);
  }
});

// GET /price-changes — recurring bills and subscriptions that went up and stayed up.
router.get("/price-changes", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const since = new Date();
    since.setMonth(since.getMonth() - 18);
    const txns = await Transaction.find(
      { userId: uid(req), type: "expense", date: { $gte: since }, description: { $exists: true, $ne: "" } },
      { type: 1, amount: 1, description: 1, category: 1, date: 1 },
    ).lean();
    const bills = (txns as any[]).filter(t => { const g = spendingGroup(t.category); return g !== "savings" && g !== "debt"; });
    const changes = findPriceChanges(detectRecurring(bills));
    res.json({ changes, yearlyImpact: Math.round(changes.reduce((s, c) => s + c.yearlyImpact, 0) * 100) / 100 });
  } catch (err) {
    next(err);
  }
});

/** Average surplus over the last `months` complete months (card payments not double-counted). */
async function averageSurplus(userId: any, months: number): Promise<number | null> {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - months, 1);
  const to = new Date(now.getFullYear(), now.getMonth(), 1);
  const [txns, types] = await Promise.all([
    Transaction.find({ userId, date: { $gte: from, $lt: to } }, { type: 1, amount: 1, category: 1, date: 1, accountId: 1 }).lean(),
    accountTypes(userId),
  ]);
  const s = monthlySurpluses(dropRevolvingPayments(txns as any[], types), from, months);
  return s.length ? Math.round((s.reduce((a, b) => a + b, 0) / s.length) * 100) / 100 : null;
}

// GET /mortgage-renewal?balance&rate&amortYears&renewalMonths&newRate
// Any parameter left out is filled from the user's mortgage in Debts, their
// average surplus, and the Bank of Canada's current rates.
router.get("/mortgage-renewal", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const [mortgages, surplus, typical, posted, policy] = await Promise.all([
      Debt.find({ userId: uid(req), type: "mortgage", currentBalance: { $gt: 0 } }).sort({ currentBalance: -1 }).lean(),
      averageSurplus(uid(req), 3),
      latestValet(BOC_SERIES.typical5yrFixed),
      latestValet(BOC_SERIES.posted5yr),
      latestValet(BOC_SERIES.policyRate),
    ]);
    const m = mortgages[0];
    const num = (k: string) => (req.query[k] !== undefined && Number.isFinite(Number(req.query[k])) ? Number(req.query[k]) : undefined);

    const balance = num("balance") ?? m?.currentBalance ?? 400000;
    const rate = num("rate") ?? m?.interestRate ?? 2.5;
    const inferred = m && m.minimumPayment > 0 ? amortizationMonths(m.currentBalance, m.interestRate, m.minimumPayment) : null;
    const amortMonths = num("amortYears") !== undefined ? Math.round(num("amortYears")! * 12) : inferred ?? 300;
    const renewalMonths = num("renewalMonths") ?? 12;
    const newRate = num("newRate") ?? typical?.value ?? 4.5;

    if (balance <= 0 || amortMonths <= 0 || rate < 0 || newRate < 0 || newRate > 25) {
      return res.status(400).json({ message: "Balance and amortization must be positive, and rates between 0% and 25%." });
    }
    const result = buildRenewal({
      balance, currentRate: rate, amortMonths, monthsToRenewal: Math.max(0, renewalMonths), renewalRate: newRate, monthlySurplus: surplus,
    });
    res.json({
      inputs: { balance, rate, amortYears: Math.round((amortMonths / 12) * 10) / 10, renewalMonths, newRate, fromDebt: m ? m.name : null, amortInferred: inferred !== null && num("amortYears") === undefined },
      result,
      monthlySurplus: surplus,
      rates: { typical5yrFixed: typical, posted5yr: posted, policyRate: policy },
    });
  } catch (err) {
    next(err);
  }
});

// GET /runway?gross=&eiWeeks=26&includeTfsa=false — how long savings last without income.
router.get("/runway", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const now = new Date();
    const from3 = new Date(now.getFullYear(), now.getMonth() - 3, 1);
    const from12 = new Date(now.getFullYear(), now.getMonth() - 12, 1);
    const to = new Date(now.getFullYear(), now.getMonth(), 1);
    const includeTfsa = req.query.includeTfsa === "true";
    const eiWeeks = clampInt(req.query.eiWeeks, 0, 45, 26);

    const [accounts, txns, types] = await Promise.all([
      Account.find({ userId: uid(req), type: { $in: ["chequing", "checking", "savings", "tfsa"] } }, { type: 1, balance: 1, name: 1 }).lean(),
      Transaction.find({ userId: uid(req), date: { $gte: from12, $lt: to } }, { type: 1, amount: 1, category: 1, date: 1, accountId: 1 }).lean(),
      accountTypes(uid(req)),
    ]);
    const cash = accounts.filter(a => a.type !== "tfsa").reduce((s, a) => s + (a.balance ?? 0), 0);
    const tfsa = accounts.filter(a => a.type === "tfsa").reduce((s, a) => s + Math.max(0, a.balance ?? 0), 0);
    const savings = cash + (includeTfsa ? tfsa : 0);

    const clean = dropRevolvingPayments(txns as any[], types);
    let spend = 0, essentials = 0, employment = 0;
    for (const t of clean) {
      if (!(t.amount > 0)) continue;
      const g = spendingGroup(t.category);
      if (t.type === "expense" && new Date(t.date) >= from3 && g !== "savings") {
        spend += t.amount;
        if (g === "home" || g === "living" || g === "work" || g === "debt" || g === "tax") essentials += t.amount;
      }
      if (t.type === "income" && /employ|salary|payroll|wage|full-time|part-time/i.test(String(t.category ?? ""))) employment += t.amount;
    }
    // Take-home deposits are roughly 75% of gross pay at middle incomes; good enough for an EI estimate.
    const estimatedGross = Math.round(employment / 0.75 / 1000) * 1000;
    const gross = req.query.gross !== undefined && Number.isFinite(Number(req.query.gross)) ? Math.max(0, Number(req.query.gross)) : estimatedGross;

    const result = buildRunway({ savings, monthlySpending: spend / 3, monthlyEssentials: essentials / 3, grossAnnual: gross, eiWeeks });
    res.json({
      inputs: { savings, cash, tfsa, includeTfsa, monthlySpending: Math.round(spend / 3), monthlyEssentials: Math.round(essentials / 3), gross, grossEstimated: req.query.gross === undefined, eiWeeks },
      result,
    });
  } catch (err) {
    next(err);
  }
});

// GET /what-if/baseline — the user's household as the starting point for the sandbox.
router.get("/what-if/baseline", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const now = new Date();
    const from3 = new Date(now.getFullYear(), now.getMonth() - 3, 1);
    const from12 = new Date(now.getFullYear(), now.getMonth() - 12, 1);
    const to = new Date(now.getFullYear(), now.getMonth(), 1);
    const [txns, types] = await Promise.all([
      Transaction.find({ userId: uid(req), date: { $gte: from12, $lt: to } }, { type: 1, amount: 1, category: 1, date: 1, accountId: 1 }).lean(),
      accountTypes(uid(req)),
    ]);
    let spend3 = 0, employment = 0, rrsp = 0;
    for (const t of dropRevolvingPayments(txns as any[], types)) {
      if (!(t.amount > 0)) continue;
      const cat = String(t.category ?? "");
      if (t.type === "expense" && new Date(t.date) >= from3 && spendingGroup(cat) !== "savings") spend3 += t.amount;
      if (t.type === "expense" && /\brrsp\b/i.test(cat)) rrsp += t.amount;
      if (t.type === "income" && /employ|salary|payroll|wage|full-time|part-time/i.test(cat)) employment += t.amount;
    }
    res.json({
      grossAnnual: Math.round(employment / 0.75 / 1000) * 1000 || 75000,
      province: (req.user as any)?.province || "ON",
      childAges: [],
      rrspAnnual: Math.round(rrsp),
      monthlySpending: Math.round(spend3 / 3),
      estimated: true,
    });
  } catch (err) {
    next(err);
  }
});

// POST /what-if { baseline, scenario } — both households evaluated and compared.
router.post("/what-if", (req: Request, res: Response) => {
  const parse = (h: any) => ({
    grossAnnual: Number(h?.grossAnnual) || 0,
    province: String(h?.province ?? "ON").toUpperCase(),
    childAges: Array.isArray(h?.childAges) ? h.childAges.map(Number).filter((a: number) => Number.isFinite(a)).slice(0, 10) : [],
    rrspAnnual: Number(h?.rrspAnnual) || 0,
    monthlySpending: Number(h?.monthlySpending) || 0,
  });
  try {
    res.json(compareWhatIf(parse(req.body?.baseline), parse(req.body?.scenario)));
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

// ── Learned categories ─────────────────────────────────────────────────────────
const UNCATEGORIZED = new Set(["", "uncategorized", "other", "other living expenses", "misc", "miscellaneous"]);
const isUncategorized = (c?: string | null) => UNCATEGORIZED.has(String(c ?? "").trim().toLowerCase());

// GET /category-suggestions — suggestions for uncategorised transactions, plus
// labelled ones the model is confident belong elsewhere (e.g. the same merchant
// filed under two categories). Trains on the user's own labelled history.
router.get("/category-suggestions", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const txns = await Transaction.find(
      { userId: uid(req), type: { $ne: "transfer" }, description: { $exists: true, $ne: "" } },
      { description: 1, category: 1, amount: 1, date: 1, type: 1 },
    ).sort({ date: -1 }).limit(5000).lean();

    const labelled = txns.filter(t => !isUncategorized(t.category));
    const unlabelled = txns.filter(t => isUncategorized(t.category)).slice(0, 200);
    const recent = labelled.slice(0, 400); // checked for likely mix-ups

    const items = [...unlabelled, ...recent].map(t => ({ id: String(t._id), description: t.description || "" }));
    const row = (t: any) => ({ id: String(t._id), date: t.date, description: t.description, amount: t.amount, type: t.type, current: t.category || "" });

    let result: any = null;
    let fallbackReason: string | null = null;
    try {
      result = await proxyML("/categorize", {
        training: labelled.map(t => ({ description: t.description, category: t.category })),
        items,
      });
      if (!result.trained) fallbackReason = result.message;
    } catch (e: any) {
      fallbackReason = e?.isNetworkError ? "The ML service isn't reachable right now." : "The ML service returned an error.";
    }

    if (!result?.trained) {
      // Keyword rules: only meaningful for uncategorised items.
      const suggestions = unlabelled
        .map(t => ({ ...row(t), suggested: categorizeTransaction(t.description || ""), confidence: null, alternatives: [], reasons: ["keyword rule"] }))
        .filter(s => !isUncategorized(s.suggested));
      return res.json({ mode: "rules", fallbackReason, trainingSize: labelled.length, accuracy: null, suggestions, reviews: [] });
    }

    const byId = new Map<string, any>(result.predictions.map((p: any) => [p.id, p]));
    const suggestions = unlabelled.map(t => {
      const p = byId.get(String(t._id));
      return p && { ...row(t), suggested: p.category, confidence: p.confidence, alternatives: p.alternatives, reasons: p.reasons };
    }).filter(Boolean);
    const reviews = recent.map(t => {
      const p = byId.get(String(t._id));
      return p && p.category !== t.category && p.confidence >= 80
        ? { ...row(t), suggested: p.category, confidence: p.confidence, alternatives: p.alternatives, reasons: p.reasons }
        : null;
    }).filter(Boolean).slice(0, 25);

    res.json({ mode: "learned", fallbackReason: null, trainingSize: result.trainingSize, categories: result.categories, accuracy: result.accuracy, suggestions, reviews });
  } catch (err) {
    next(err);
  }
});

// POST /category-suggestions/accept { id, category } — changes only the
// category (the general PUT /transactions/:id needs every field).
router.post("/category-suggestions/accept", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id, category } = req.body ?? {};
    const cleanCategory = typeof category === "string" ? category.trim().slice(0, 100) : "";
    if (!id || !cleanCategory) return res.status(400).json({ message: "id and category are required" });
    const updated = await Transaction.findOneAndUpdate({ _id: id, userId: uid(req) }, { category: cleanCategory }, { new: true });
    if (!updated) return res.status(404).json({ message: "Transaction not found" });
    res.json({ id: String(updated._id), category: updated.category });
  } catch (err) {
    next(err);
  }
});

// GET /tax-staircase?province=ON&income=95000&rrsp=5000
router.get("/tax-staircase", (req: Request, res: Response, next: NextFunction) => {
  try {
    const province = String(req.query.province ?? "ON").toUpperCase();
    if (!PROVINCE_NAMES[province]) {
      return res.status(400).json({ message: "province must be a two-letter province or territory code" });
    }
    const income = clampInt(req.query.income, 0, 1_000_000, 75000);
    const rrsp = clampInt(req.query.rrsp, 0, 1_000_000, 0);
    res.json(buildStaircase(province, income, rrsp));
  } catch (err) {
    next(err);
  }
});

export default router;
