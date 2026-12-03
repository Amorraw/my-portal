// Account routes: CRUD for user financial accounts with auto-balance recalculation

import { Router, Request, Response } from "express";
import { Account } from "../models/Account";
import { Transaction } from "../models/Transaction";
import { requireAuth } from "../middleware/requireLogin";
import {
  LIABILITY_TYPES,
  getBalanceDelta,
  getRecalculatedAccountBalance,
} from "../utils/accountBalances";
import { reconcileAccount } from "../utils/ledger";

const router = Router();
// All routes require authentication
router.use(requireAuth);

// GET / — list all accounts; auto-corrects each balance from transaction history
router.get("/", async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any).id;
    const accounts = await Account.find({ userId });

    // Recalculate each account strictly from its own transactions. A repair
    // goes through reconcileAccount, which can't overwrite a ledger write
    // that lands between reading the transactions and saving the balance.
    for (const account of accounts) {
      const recalculatedBalance = await getRecalculatedAccountBalance(
        userId,
        account._id.toString(),
        account.type
      );

      if (account.balance !== recalculatedBalance) {
        const result = await reconcileAccount(userId, account._id.toString());
        if (result) account.balance = result.after;
      }
    }

    return res.json(accounts);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

// GET /:id — fetch a single account by ID
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any).id;
    const account = await Account.findOne({ _id: req.params.id, userId });

    if (!account) {
      return res.status(404).json({ message: "Account not found" });
    }

    return res.json(account);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

// POST / — create a new account for the logged-in user
router.post("/", async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any).id;
    const { name, type, balance, currency, institution } = req.body;

    if (!name || !type) {
      return res.status(400).json({ message: "Name and type are required" });
    }

    const account = await Account.create({
      userId,
      name,
      type,
      institution: institution || undefined,
      balance: balance || 0,
      currency: currency || "CAD"
    });

    return res.status(201).json(account);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

// PUT /:id — update account fields (name, type, balance, etc.)
router.put("/:id", async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any).id;
    const { name, type, balance, currency, institution } = req.body;

    const account = await Account.findOneAndUpdate(
      { _id: req.params.id, userId },
      { name, type, balance, currency, institution },
      { new: true, runValidators: true }
    );

    if (!account) {
      return res.status(404).json({ message: "Account not found" });
    }

    return res.json(account);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

// DELETE /:id — remove an account by ID
router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any).id;
    const account = await Account.findOneAndDelete({ _id: req.params.id, userId });

    if (!account) {
      return res.status(404).json({ message: "Account not found" });
    }

    return res.json({ message: "Account deleted" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

// POST /recalculate-credit-card-balances — recompute all credit card balances from transactions
router.post("/recalculate-credit-card-balances", async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any).id;
    const creditCardAccounts = await Account.find({ userId, type: "credit-card" });

    const results = [];

    for (const account of creditCardAccounts) {
      const transactions = await Transaction.find({ userId, accountId: account._id });
      const balance = await getRecalculatedAccountBalance(
        userId,
        account._id.toString(),
        account.type
      );

      account.balance = balance;
      await account.save();

      results.push({
        accountId: account._id,
        accountName: account.name,
        transactionCount: transactions.length,
        newBalance: balance
      });

      console.log(`[RECALC] Credit card "${account.name}": ${transactions.length} transactions, new balance: $${balance}`);
    }

    return res.json({
      message: "Credit card balances recalculated",
      accountsUpdated: results.length,
      results
    });
  } catch (err) {
    console.error("Error recalculating credit card balances:", err);
    return res.status(500).json({ message: "Server error" });
  }
});

export default router;




