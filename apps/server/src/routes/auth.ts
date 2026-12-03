// Authentication routes: register, login, logout, profile, and password reset

import { Router } from "express";
import bcrypt from "bcryptjs";
import passport from "passport";
import rateLimit from "express-rate-limit";
import { User } from "../models/User";
import crypto from "crypto";
import { sendPasswordResetEmail, MailDeliveryError, isMailConfigured } from "../utils/email";
import { normalizeEmail } from "../utils/normalizeEmail";
import { hashToken } from "../utils/crypto";
import { requireLogin } from "../middleware/requireLogin";
import { REUSE_MESSAGE, validateNewPassword, isReusedPassword, nextHistory } from "../utils/passwordPolicy";
import { isDemoAccount } from "../utils/lockout";
import { ensureLocalDemoUser, isLocalDemo, isLoopback } from "../utils/localDemo";
import { cleanText, toClientUser, validateFirstName, validateLastName, validateProvince } from "../utils/profile";

const router = Router();

// The per-IP limits are switched off under Jest only (NODE_ENV is "test" there and
// never in a real deployment), so the HTTP tests can exercise many logins from one
// address. The per-account lockout in passport.ts is NOT skipped.
const skipInTests = () => process.env.NODE_ENV === "test";

// Throttle credential-guessing endpoints (login, register, reset-password)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  message: { message: "Too many attempts. Please try again later." },
});

// Stricter limit for password-reset emails to prevent inbox bombing of other users
const passwordResetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  message: { message: "Too many requests. Please try again later." },
});

// Changing a password needs the current one, so a stolen session could be used to
// guess it: keep that to a handful of tries, separately from the login limiter.
const changePasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  message: { message: "Too many attempts. Please try again later." },
});

// GET /config — what the sign-in screens should offer. Public.
//   localDemo: this is the local demo (signed in automatically, demo data only)
//   signUp:    whether new accounts can be created
router.get("/config", (_req, res) => {
  const localDemo = isLocalDemo();
  res.json({ localDemo, signUp: !localDemo });
});

// POST /local-session — local demo only: sign this computer into the demo account.
// Every part of My Portal (the portal, its spaces, the finance app) then shares
// this one session cookie.
router.post("/local-session", async (req, res, next) => {
  if (!isLocalDemo()) return res.status(404).json({ message: "Not found" });
  if (!isLoopback(req)) return res.status(403).json({ message: "The local demo only signs in this computer." });
  try {
    const user = await ensureLocalDemoUser();
    req.login(user, (err) => {
      if (err) return next(err);
      res.json({ user: toClientUser(user) });
    });
  } catch (err) {
    next(err);
  }
});

// POST /register — create a new user account and auto-login
router.post("/register", authLimiter, async (req, res, next) => {
  if (isLocalDemo()) return res.status(403).json({ message: "Sign-up is off in the local demo: it runs on demo data only." });
  try {
    const { email, password, firstName, lastName } = req.body;
    if (typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({ message: "Email and password required" });
    }
    // A name is mandatory so the admin always has one to see. (The register form
    // has always collected these, but the server used to drop them.)
    const nameError = validateFirstName(firstName) || validateLastName(lastName);
    if (nameError) return res.status(400).json({ message: nameError });
    const policyError = validateNewPassword(password);
    if (policyError) return res.status(400).json({ message: policyError });

    const normalizedEmail = normalizeEmail(email);
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) return res.status(400).json({ message: "Email already used" });

    const passwordHash = await bcrypt.hash(password, 10);
    // Province is deliberately left unset: the new account is sent to Profile &
    // Settings to choose one before it can use the app.
    const user = await User.create({
      email: normalizedEmail,
      passwordHash,
      firstName: cleanText(firstName),
      lastName: cleanText(lastName),
      lastLoginAt: new Date(),
    });

    req.login(user, err => {
      if (err) {
        console.error("Login error during registration:", err);
        return next(err);
      }
      res.json({ user: toClientUser(user) });
    });
  } catch (err) {
    console.error("Registration error:", err);
    next(err);
  }
});

// POST /login — authenticate with email/password via Passport local strategy
router.post("/login", authLimiter, (req, res, next) => {
  passport.authenticate("local", (err: any, user: any, info: any) => {
    if (err) {
      console.error("Login error:", err);
      return next(err);
    }
    if (!user) {
      return res.status(401).json({
        message: info?.message || "Invalid credentials",
        // Lets the UI tell a lockout or suspension apart from a plain wrong password.
        ...(info?.code ? { code: info.code } : {}),
      });
    }
    req.login(user, (err) => {
      if (err) {
        console.error("Session creation error:", err);
        return next(err);
      }
      res.json({ user: toClientUser(user) });
    });
  })(req, res, next);
});

// POST /logout — destroy the current session
router.post("/logout", (req, res, next) => {
  req.logout(err => {
    if (err) return next(err);
    res.json({ ok: true });
  });
});

// GET /me — return the currently authenticated user's profile
router.get("/me", (req, res) => {
  if (!req.user) return res.status(401).json({ user: null });
  res.json({ user: toClientUser(req.user) });
});

// PUT /profile — update firstName, lastName, and/or province for the logged-in user.
// Any field that is sent must be valid (a name can't be blanked or shortened, and
// province must be a real code); the response says whether the profile is now complete.
router.put("/profile", async (req, res, next) => {
  try {
    if (!req.user) return res.status(401).json({ message: "Not authenticated" });
    const userId = (req.user as any)._id;
    const { firstName, lastName, province } = req.body ?? {};

    const problem =
      (firstName !== undefined && validateFirstName(firstName)) ||
      (lastName !== undefined && validateLastName(lastName)) ||
      (province !== undefined && validateProvince(province));
    if (problem) return res.status(400).json({ message: problem });

    const updated = await User.findByIdAndUpdate(
      userId,
      { ...(firstName !== undefined && { firstName: cleanText(firstName) }),
        ...(lastName  !== undefined && { lastName:  cleanText(lastName)  }),
        ...(province  !== undefined && { province  }) },
      { new: true }
    );

    if (!updated) return res.status(404).json({ message: "User not found" });

    // The full user (with role etc.), not a reduced copy: the browser replaces its
    // signed-in user with this, and a partial one used to drop an admin's role.
    res.json({ user: toClientUser(updated) });
  } catch (err) {
    next(err);
  }
});

// POST /forgot-password — send a one-hour password reset link to the user's email
router.post("/forgot-password", passwordResetLimiter, async (req, res, next) => {
  try {
    const { email } = req.body;
    if (typeof email !== "string" || !email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const normalizedEmail = normalizeEmail(email);
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      // Don't reveal if email exists for security
      return res.json({ message: "If an account exists, a reset link will be sent" });
    }

    // Generate reset token
    const resetToken = crypto.randomBytes(32).toString("hex");
    const resetTokenExpires = new Date(Date.now() + 1 * 60 * 60 * 1000); // 1 hour

    user.resetTokenHash = hashToken(resetToken);
    user.resetTokenExpires = resetTokenExpires;
    await user.save();

    const appUrl = process.env.APP_URL || "http://localhost:5173";

    try {
      await sendPasswordResetEmail(normalizedEmail, resetToken, appUrl);
    } catch (mailErr) {
      // A mail-server failure is OUR problem, not the user's, and the provider's
      // raw SMTP text can name the sending account — so it never goes to the
      // browser. The detail is already logged by the mailer.
      if (mailErr instanceof MailDeliveryError) {
        return res.status(503).json({
          message: mailErr.userMessage,
          // Tells the UI this is a delivery fault, not a bad email address, so it
          // can stop claiming a link is on its way.
          code: "MAIL_DELIVERY_FAILED",
        });
      }
      throw mailErr;
    }

    res.json({
      message: "If an account exists, a reset link will be sent",
      // In a dev/self-hosted deployment with no SMTP configured, the link is
      // printed to the server log — say so rather than leaving the user waiting
      // for an email that was never going to be sent.
      ...(isMailConfigured() ? {} : { delivery: "console" }),
    });
  } catch (err) {
    next(err);
  }
});

// POST /reset-password — validate token and replace the user's password
router.post("/reset-password", authLimiter, async (req, res, next) => {
  try {
    const { token, password } = req.body;
    if (typeof token !== "string" || typeof password !== "string" || !token || !password) {
      return res.status(400).json({ message: "Token and password are required" });
    }
    const policyError = validateNewPassword(password);
    if (policyError) return res.status(400).json({ message: policyError });

    const user = await User.findOne({
      resetTokenHash: hashToken(token),
      resetTokenExpires: { $gt: new Date() }
    }).select("+passwordHistory");

    if (!user) {
      return res.status(400).json({ message: "Invalid or expired reset token" });
    }

    if (await isReusedPassword(password, user.passwordHash, user.passwordHistory)) {
      // The token stays valid so they can simply choose another password.
      return res.status(400).json({ message: REUSE_MESSAGE });
    }

    // Hash new password, remember the old one, and clear any lockout: a reset is
    // the way back in for someone locked out.
    const passwordHash = await bcrypt.hash(password, 10);
    user.passwordHistory = nextHistory(user.passwordHash, user.passwordHistory);
    user.passwordHash = passwordHash;
    user.resetTokenHash = undefined;
    user.resetTokenExpires = undefined;
    user.failedLoginCount = 0;
    user.lockedUntil = undefined;
    await user.save();

    console.log(`Password reset successful for ${user.email}`);
    res.json({ message: "Password has been reset successfully" });
  } catch (err) {
    next(err);
  }
});

// POST /change-password — a signed-in user changes their own password. Needs the
// current password; refuses the last 5 passwords. The shared demo login is
// excluded (its password is public and must keep working for reviewers).
router.post("/change-password", requireLogin, changePasswordLimiter, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body ?? {};
    const sessionUser = req.user as any;

    if (isDemoAccount(sessionUser.email)) {
      return res.status(403).json({ message: "The shared demo account's password can't be changed." });
    }
    if (typeof currentPassword !== "string" || !currentPassword) {
      return res.status(400).json({ message: "Your current password is required" });
    }
    const policyError = validateNewPassword(newPassword);
    if (policyError) return res.status(400).json({ message: policyError });

    const user = await User.findById(sessionUser._id).select("+passwordHistory");
    if (!user) return res.status(404).json({ message: "User not found" });

    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      return res.status(400).json({ message: "Your current password is incorrect" });
    }
    if (await isReusedPassword(newPassword, user.passwordHash, user.passwordHistory)) {
      return res.status(400).json({ message: REUSE_MESSAGE });
    }

    user.passwordHistory = nextHistory(user.passwordHash, user.passwordHistory);
    user.passwordHash = await bcrypt.hash(newPassword, 10);
    // Any outstanding reset link is moot now.
    user.resetTokenHash = undefined;
    user.resetTokenExpires = undefined;
    await user.save();

    res.json({ message: "Password changed" });
  } catch (err) {
    next(err);
  }
});

export default router;
