import { Router, Request, Response } from "express";
import { RecurringTransaction } from "../models/RecurringTransaction";
import { Transaction } from "../models/Transaction";
import { Account } from "../models/Account";
import { requireAuth } from "../middleware/requireLogin";
import { withLedger, LedgerError } from "../utils/ledger";
import mongoose from "mongoose";
import { advanceDate, normalizeDesc, detectRecurring } from "../utils/recurringDetect";

const router = Router();

function uid(req: Request): mongoose.Types.ObjectId {
  return (req.user as any)._id;
}

// GET /api/recurring — list all recurring items
router.get("/", requireAuth, async (req: Request, res: Response) => {
  try {
    const items = await RecurringTransaction.find({ userId: uid(req) }).sort({ nextDueDate: 1 });
    res.json(items);
  } catch (err: any) {
    res.status(500).json({ message: err.message || "Failed to load recurring transactions" });
  }
});

// GET /api/recurring/detect — mine transaction history for recurring patterns
// Must be declared before /:id so Express doesn't treat "detect" as an ID.
router.get("/detect", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = uid(req);

    // Fetch all non-transfer transactions that have a description
    const transactions = await Transaction.find({
      userId,
      type: { $ne: "transfer" },
      description: { $exists: true, $ne: "" },
    }).sort({ date: 1 }).lean();

    // Load existing recurring items for duplicate detection
    const existing = await RecurringTransaction.find({ userId }).lean();
    const existingNorms = new Set(existing.map((r) => normalizeDesc(r.name)));

    const results: any[] = detectRecurring(transactions).map((r) => {
      // Check if already tracked (substring match, case-insensitive)
      const normName = normalizeDesc(r.name);
      const alreadyTracked = [...existingNorms].some(
        (e) => e.includes(normName) || normName.includes(e)
      );
      return {
        name: r.name,
        amount: r.amount,
        type: r.type,
        category: r.category,
        frequency: r.frequency,
        confidence: r.confidence,
        occurrences: r.occurrences,
        lastDate: r.lastDate.toISOString(),
        nextDueDate: r.nextDueDate.toISOString().slice(0, 10),
        dayOfMonth: r.lastDate.getDate(),
        accountId: r.accountId,
        alreadyTracked,
      };
    });

    // Sort by confidence desc, then occurrences desc
    results.sort((a, b) => b.confidence - a.confidence || b.occurrences - a.occurrences);

    res.json(results.slice(0, 30));
  } catch (err: any) {
    res.status(500).json({ message: err.message || "Detection failed" });
  }
});

// POST /api/recurring
router.post("/", requireAuth, async (req: Request, res: Response) => {
  try {
    const { name, amount, type, category, frequency, dayOfMonth, nextDueDate, accountId, isActive } = req.body;
    const item = await RecurringTransaction.create({
      userId: uid(req),
      name, amount, type, category, frequency, dayOfMonth, nextDueDate, accountId, isActive,
    });
    res.status(201).json(item);
  } catch (err: any) {
    res.status(400).json({ message: err.message || "Failed to create recurring transaction" });
  }
});

// PUT /api/recurring/:id
router.put("/:id", requireAuth, async (req: Request, res: Response) => {
  try {
    const { name, amount, type, category, frequency, dayOfMonth, nextDueDate, accountId, isActive } = req.body;
    const item = await RecurringTransaction.findOneAndUpdate(
      { _id: req.params.id, userId: uid(req) },
      { name, amount, type, category, frequency, dayOfMonth, nextDueDate, accountId, isActive },
      { new: true }
    );
    if (!item) return res.status(404).json({ message: "Not found" });
    res.json(item);
  } catch (err: any) {
    res.status(500).json({ message: err.message || "Failed to update recurring transaction" });
  }
});

// DELETE /api/recurring/:id
router.delete("/:id", requireAuth, async (req: Request, res: Response) => {
  try {
    const item = await RecurringTransaction.findOneAndDelete({ _id: req.params.id, userId: uid(req) });
    if (!item) return res.status(404).json({ message: "Not found" });
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ message: err.message || "Failed to delete recurring transaction" });
  }
});

// POST /api/recurring/:id/post — post as a real transaction now. The
// transaction, its balance change and the advanced due date are committed
// together (utils/ledger.ts), so a failure can't post without advancing.
// Body (optional): { dueDate } — the occurrence the client showed. If the item
// has already moved past it, the request is a repeat and is refused (409);
// two requests racing for the same occurrence collide on its idempotency key.
router.post("/:id/post", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = uid(req).toString();
    const nextDueDate = await withLedger(userId, async (ledger) => {
      const rec = await RecurringTransaction.findOne({ _id: req.params.id, userId }).session(ledger.session);
      if (!rec) throw new LedgerError(404, "Not found");

      const occurrence = rec.nextDueDate.toISOString().slice(0, 10);
      if (req.body?.dueDate && String(req.body.dueDate).slice(0, 10) !== occurrence) {
        throw new LedgerError(409, "This occurrence has already been posted");
      }

      let accountId = rec.accountId;
      if (!accountId) {
        const acct = await Account.findOne({ userId }).session(ledger.session);
        if (!acct) throw new LedgerError(400, "No account found to post to. Create an account first.");
        accountId = acct._id as mongoose.Types.ObjectId;
      }

      // amount is always stored positive; type encodes the sign via getBalanceDelta in accounts.ts
      await ledger.post([{
        accountId,
        type: rec.type,
        amount: rec.amount,
        category: rec.category,
        description: rec.name,
        date: new Date(),
        idempotencyKey: `recurring:${rec._id}:${occurrence}`,
      }]);

      rec.nextDueDate = advanceDate(rec.nextDueDate, rec.frequency);
      rec.lastPostedDate = new Date();
      await rec.save(ledger.opts);
      return rec.nextDueDate;
    });

    res.json({ ok: true, nextDueDate });
  } catch (err: any) {
    if (err instanceof LedgerError) return res.status(err.status).json({ message: err.message });
    res.status(500).json({ message: err.message || "Failed to post transaction" });
  }
});

export default router;
