// Transaction routes: CRUD; every write goes through the ledger, which moves
// account balances in the same database transaction (utils/ledger.ts)

import { Router, Request, Response } from "express";
import { Transaction } from "../models/Transaction";
import { Account } from "../models/Account";
import { requireAuth } from "../middleware/requireLogin";
import { withLedger, sendLedgerError } from "../utils/ledger";

const router = Router();
// All routes require authentication
router.use(requireAuth);

// GET / — list transactions for the user, filterable by accountId and date range
router.get("/", async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any).id;

    if (!userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    const { accountId, startDate, endDate } = req.query;

    const filter: any = { userId };
    if (accountId) filter.accountId = accountId;
    if (startDate || endDate) {
      filter.date = {};
      if (startDate) filter.date.$gte = new Date(startDate as string);
      if (endDate) filter.date.$lte = new Date(endDate as string);
    }

    const transactions = await Transaction.find(filter).sort({ date: -1 });
    return res.json(transactions);
  } catch (err: any) {
    console.error("Error getting transactions:", err);
    return res.status(500).json({ message: "Server error", error: err.message });
  }
});

// GET /:id — fetch a single transaction by ID
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any).id;
    const transaction = await Transaction.findOne({ _id: req.params.id, userId });

    if (!transaction) {
      return res.status(404).json({ message: "Transaction not found" });
    }

    return res.json(transaction);
  } catch (err: any) {
    console.error("Error getting transaction:", err);
    return res.status(500).json({ message: "Server error", error: err.message });
  }
});

// POST / — create a transaction; its account balance moves in the same database transaction
router.post("/", async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any).id;
    const { accountId, type, amount, category, description, date } = req.body;

    if (!accountId || !type || amount === undefined) {
      return res.status(400).json({ message: "Account ID, type, and amount are required" });
    }

    const [transaction] = await withLedger(userId, (ledger) =>
      ledger.post([{ accountId, type, amount, category, description, date: date ?? new Date() }]));
    return res.status(201).json(transaction);
  } catch (err) {
    return sendLedgerError(res, err, "Error creating transaction");
  }
});

// PUT /:id — update a transaction; omitted fields keep their value and the
// balance (of both accounts, if it moved) changes by the difference
router.put("/:id", async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any).id;
    const { accountId, type, amount, category, description, date } = req.body;

    const updated = await withLedger(userId, (ledger) =>
      ledger.update(req.params.id as string, { accountId, type, amount, category, description, date }));
    return res.json(updated);
  } catch (err) {
    return sendLedgerError(res, err, "Error updating transaction");
  }
});

// DELETE /:id — delete one transaction and recalculate the affected account balance
router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any).id;
    const deleted = await withLedger(userId, (ledger) => ledger.remove({ _id: req.params.id }));
    if (deleted === 0) return res.status(404).json({ message: "Transaction not found" });
    return res.json({ message: "Transaction deleted" });
  } catch (err) {
    return sendLedgerError(res, err, "Error deleting transaction");
  }
});

// DELETE / — bulk-delete transactions by ID array (or all), then recalculate balances
router.delete("/", async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any).id;
    const { ids } = req.body ?? {};

    const transactionIds = ids && Array.isArray(ids) && ids.length > 0 ? ids : undefined;
    const filter: Record<string, unknown> = transactionIds ? { _id: { $in: transactionIds } } : {};

    const deletedCount = await withLedger(userId, async (ledger) => {
      // Deleting everything also re-zeroes accounts that had no transactions.
      const everyAccount = transactionIds
        ? []
        : (await Account.find({ userId }, { _id: 1 }).session(ledger.session).lean()).map((a) => a._id.toString());
      return ledger.remove(filter, everyAccount);
    });

    return res.json({
      message: `${deletedCount} transaction(s) deleted`,
      deletedCount
    });
  } catch (err) {
    return sendLedgerError(res, err, "Error deleting transactions");
  }
});

export default router;





