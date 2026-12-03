// Admin-only routes: the Contact-message inbox and user/account management
// (roles, suspension, unlocking, one-time reset links).
// Every route here requires an authenticated admin — see the router.use() gate below.
import { Router } from "express";
import crypto from "crypto";
import mongoose from "mongoose";
import { requireLogin, requireAdmin } from "../middleware/requireLogin";
import { ContactMessage, ContactMessageStatus } from "../models/ContactMessage";
import { User } from "../models/User";
import { resolvePage } from "../utils/pagination";
import { hashToken } from "../utils/crypto";
import { isLocked } from "../utils/lockout";

const router = Router();

const USERS_PAGE_SIZE = 15;
const USERS_MAX_PAGE_SIZE = 50;
const MESSAGES_PAGE_SIZE = 15;
const MESSAGES_MAX_PAGE_SIZE = 50;

// An admin-issued reset link outlives the 1-hour emailed one: the admin has to
// pass it on out-of-band (chat, phone), which takes longer than an inbox click.
const ADMIN_RESET_LINK_TTL_MS = 24 * 60 * 60 * 1000;

// Never sent to the browser, even to an admin.
const USER_PUBLIC_FIELDS = "-passwordHash -passwordHistory -resetTokenHash -resetTokenExpires";

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A user document plus a derived `status`, in the shape the admin UI uses. */
function serializeAdminUser(doc: any) {
  const o = typeof doc.toObject === "function" ? doc.toObject() : doc;
  const status = o.disabled ? "disabled" : isLocked(o) ? "locked" : "active";
  return { ...o, status };
}

router.use(requireLogin, requireAdmin);

// ── Summary (drives the unread badge on the Contact inbox tab) ───────────────

// GET /summary — how many contact messages are still unread
router.get("/summary", async (_req, res, next) => {
  try {
    res.json({ newMessages: await ContactMessage.countDocuments({ status: "new" }) });
  } catch (err) {
    next(err);
  }
});

// ── Contact-message inbox ───────────────────────────────────────────────────

// GET /contact-messages?status=&q=&page=1&limit=15 — one page of messages,
// newest first, optionally filtered by status and by a search `q` that matches
// the sender's name or email, the title, or the message text (case-insensitive,
// literal — regex characters are escaped). `total` and `totalPages` describe the
// FILTERED set, so the pager matches the selected tab and search. As with
// /users, `_id` breaks ties, an out-of-range page is clamped to the last page,
// and `limit` is capped.
router.get("/contact-messages", async (req, res, next) => {
  try {
    const { status } = req.query;
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    const filter: Record<string, unknown> = {};
    if (typeof status === "string" && status) filter.status = status as ContactMessageStatus;
    if (q) {
      const re = new RegExp(escapeRegex(q), "i");
      filter.$or = ["name", "email", "title", "message"].map(field => ({ [field]: re }));
    }
    const total = await ContactMessage.countDocuments(filter);
    const { page, pageSize, totalPages, skip } = resolvePage(total, req.query, {
      defaultSize: MESSAGES_PAGE_SIZE,
      maxSize: MESSAGES_MAX_PAGE_SIZE,
    });
    const messages = await ContactMessage.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(pageSize);
    res.json({ messages, total, page, pageSize, totalPages });
  } catch (err) {
    next(err);
  }
});

// PATCH /contact-messages/:id — update status (read / replied)
router.patch("/contact-messages/:id", async (req, res, next) => {
  try {
    const { status } = req.body ?? {};
    if (!["new", "read", "replied"].includes(status)) {
      return res.status(400).json({ message: "Invalid status" });
    }
    const updated = await ContactMessage.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    );
    if (!updated) return res.status(404).json({ message: "Message not found" });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// DELETE /contact-messages/:id — remove a message (spam cleanup)
router.delete("/contact-messages/:id", async (req, res, next) => {
  try {
    const deleted = await ContactMessage.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: "Message not found" });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ── User list / role management / account controls ─────────────────────────

// GET /users?q=&status=&page=1&limit=15 — one page of accounts, newest first, without
// password hashes or history. `q` matches email, first name or last name
// (case-insensitive, literal — regex characters are escaped). `status` is one of
// active / disabled / locked (the same derived status the list shows; anything
// else means "all"). `_id` breaks ties
// so accounts created in the same instant never repeat or vanish across pages. A
// page past the end is clamped to the last page; `limit` is capped so one
// request can't pull the whole collection.
router.get("/users", async (req, res, next) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    const clauses: any[] = [];
    if (q) clauses.push({ $or: ["email", "firstName", "lastName"].map(field => ({ [field]: new RegExp(escapeRegex(q), "i") })) });
    const status = typeof req.query.status === "string" ? req.query.status : "";
    const now = new Date();
    // Mirrors serializeAdminUser: disabled wins over locked, and an expired lock counts as active.
    if (status === "disabled") clauses.push({ disabled: true });
    if (status === "locked") clauses.push({ disabled: { $ne: true } }, { lockedUntil: { $gt: now } });
    if (status === "active") clauses.push({ disabled: { $ne: true } }, { $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }] });
    const filter = clauses.length ? { $and: clauses } : {};
    const total = await User.countDocuments(filter);
    const { page, pageSize, totalPages, skip } = resolvePage(total, req.query, {
      defaultSize: USERS_PAGE_SIZE,
      maxSize: USERS_MAX_PAGE_SIZE,
    });
    const users = await User.find(filter)
      .select(USER_PUBLIC_FIELDS)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(pageSize);
    res.json({ users: users.map(serializeAdminUser), total, page, pageSize, totalPages });
  } catch (err) {
    next(err);
  }
});

const isSelf = (req: any) => String((req.user as any)._id) === req.params.id;
const validId = (id: string) => mongoose.isValidObjectId(id);

// PATCH /users/:id/role — promote or demote an account.
// An admin cannot change their own role, so an admin can never accidentally
// lock every admin out of the admin area in one request.
router.patch("/users/:id/role", async (req, res, next) => {
  try {
    const { role } = req.body ?? {};
    if (!["user", "admin"].includes(role)) {
      return res.status(400).json({ message: "Invalid role" });
    }
    if (isSelf(req)) {
      return res.status(400).json({ message: "You cannot change your own role" });
    }
    if (!validId(req.params.id)) return res.status(404).json({ message: "User not found" });

    const updated = await User.findByIdAndUpdate(
      req.params.id,
      { role },
      { new: true }
    ).select(USER_PUBLIC_FIELDS);

    if (!updated) return res.status(404).json({ message: "User not found" });
    res.json(serializeAdminUser(updated));
  } catch (err) {
    next(err);
  }
});

// PATCH /users/:id/status { disabled } — suspend or restore an account. A
// disabled account can't log in and any live session ends on its next request.
// Not allowed on yourself, so an admin can't lock themselves out.
router.patch("/users/:id/status", async (req, res, next) => {
  try {
    const { disabled } = req.body ?? {};
    if (typeof disabled !== "boolean") {
      return res.status(400).json({ message: "`disabled` must be true or false" });
    }
    if (isSelf(req)) {
      return res.status(400).json({ message: "You cannot disable your own account" });
    }
    if (!validId(req.params.id)) return res.status(404).json({ message: "User not found" });

    const update = disabled
      ? { $set: { disabled: true, disabledAt: new Date() } }
      : { $set: { disabled: false }, $unset: { disabledAt: 1 } };
    const updated = await User.findByIdAndUpdate(req.params.id, update, { new: true }).select(USER_PUBLIC_FIELDS);
    if (!updated) return res.status(404).json({ message: "User not found" });
    res.json(serializeAdminUser(updated));
  } catch (err) {
    next(err);
  }
});

// POST /users/:id/unlock — clear a lockout and the wrong-password counter
router.post("/users/:id/unlock", async (req, res, next) => {
  try {
    if (!validId(req.params.id)) return res.status(404).json({ message: "User not found" });
    const updated = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { failedLoginCount: 0 }, $unset: { lockedUntil: 1 } },
      { new: true }
    ).select(USER_PUBLIC_FIELDS);
    if (!updated) return res.status(404).json({ message: "User not found" });
    res.json(serializeAdminUser(updated));
  } catch (err) {
    next(err);
  }
});

// POST /users/:id/reset-link — create a one-time password-reset link for the
// admin to hand to the user. Works when email delivery is down, and no password
// is ever created or sent: only a token's hash is stored, and the link is shown
// to the admin once. Using it also clears any lockout.
router.post("/users/:id/reset-link", async (req, res, next) => {
  try {
    if (!validId(req.params.id)) return res.status(404).json({ message: "User not found" });
    if (!(await User.exists({ _id: req.params.id }))) return res.status(404).json({ message: "User not found" });

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + ADMIN_RESET_LINK_TTL_MS);
    await User.updateOne(
      { _id: req.params.id },
      { $set: { resetTokenHash: hashToken(token), resetTokenExpires: expiresAt } }
    );

    // Prefer the configured public URL; otherwise the origin the admin is using.
    const base = (process.env.APP_URL || req.get("origin") || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
    res.json({ link: `${base}/reset-password?token=${token}`, expiresAt });
  } catch (err) {
    next(err);
  }
});

export default router;
