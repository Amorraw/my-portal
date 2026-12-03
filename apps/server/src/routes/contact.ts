// Public Contact form: issues a proof-of-work challenge and accepts submissions.
//
// Three independent, self-hosted defences — no third-party CAPTCHA account,
// API key, or outbound call:
//   1. Altcha (MIT-licensed, open source): a proof-of-work puzzle the widget
//      solves in-browser. A script that skips the widget has no valid solution.
//   2. Honeypot field: a form field hidden from sighted users by CSS but visible
//      to a script that reads the raw HTML. A human never fills it in.
//   3. Timing check: rejects a submission that arrives faster than a person
//      could plausibly have read the form and typed a message.
// Honeypot and timing failures return a fake success (200) rather than an
// error, so a bot gets no signal telling it which check to work around next.
import { Router } from "express";
import rateLimit from "express-rate-limit";
// altcha-lib's default export ("altcha-lib") is its newer v2 protocol, a
// different shape entirely. The classic challenge/salt/signature API used
// here — and the one the <altcha-widget> auto-detects — lives at this subpath.
import { createChallenge, verifySolution } from "altcha-lib/v1";
import { ALTCHA_HMAC_KEY } from "../config";
import { ContactMessage } from "../models/ContactMessage";
import { isHoneypotTripped, isSubmittedTooFast } from "../utils/contactGuards";
import { cleanText, validateFirstName, validateLastName } from "../utils/profile";

const router = Router();

// A handful of real visitors will never need more than a few challenges or
// submissions a minute; a script farming either endpoint will hit this fast.
const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  // Off under Jest only (NODE_ENV is "test" there and never in a real deployment) so
  // the HTTP tests can submit many requests from one address, as the auth limiters do.
  skip: () => process.env.NODE_ENV === "test",
  message: { message: "Too many requests. Please try again later." },
});

// A legitimate person needs at least a couple of seconds to read the form,
// type a name/email, and write a message — a script submitting the moment the
// page loads (or replaying a captured request) lands well under this.
const MIN_FILL_TIME_MS = 3000;
const MAX_TITLE_LENGTH = 150;
/** The subject and the message must each have at least this many characters. */
const MIN_TEXT_LENGTH = 3;

// GET /challenge — issue a fresh proof-of-work puzzle for the widget to solve.
// Public and unauthenticated; the puzzle itself is the gate, not a session.
router.get("/challenge", contactLimiter, async (_req, res, next) => {
  try {
    const challenge = await createChallenge({
      hmacKey: ALTCHA_HMAC_KEY,
      // Long enough for a slow connection to load the widget's WASM/JS and
      // solve the puzzle, short enough that a stolen challenge is useless soon after.
      expires: new Date(Date.now() + 10 * 60 * 1000),
    });
    res.json(challenge);
  } catch (err) {
    next(err);
  }
});

// POST / — accept a contact submission.
router.post("/", contactLimiter, async (req, res, next) => {
  try {
    const { firstName, lastName, email, message, title, altcha, website, renderedAt } = req.body ?? {};

    // Everything is mandatory, so the admin inbox always has a real name, a
    // subject and something to read. Lengths are measured after trimming, so
    // spaces alone never count. A non-string (e.g. an injected object) fails
    // the same checks as an empty one.
    const cleanTitle = cleanText(title);
    const problem =
      validateFirstName(firstName) ||
      validateLastName(lastName) ||
      (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "A valid email is required" : null) ||
      (cleanTitle.length < MIN_TEXT_LENGTH ? `A subject of at least ${MIN_TEXT_LENGTH} characters is required` : null) ||
      (typeof message !== "string" || message.trim().length < MIN_TEXT_LENGTH ? `A message of at least ${MIN_TEXT_LENGTH} characters is required` : null);
    if (problem) return res.status(400).json({ message: problem });

    if ((email as string).length > 320 || (message as string).length > 5000 || cleanTitle.length > MAX_TITLE_LENGTH) {
      return res.status(400).json({ message: "One of the fields is too long" });
    }

    // Honeypot: any value here means whatever submitted this read the raw HTML
    // rather than rendering it, since the field is invisible to a sighted user.
    if (isHoneypotTripped(website)) {
      return res.json({ ok: true });
    }

    // Timing: reject anything submitted implausibly soon after the form rendered.
    if (isSubmittedTooFast(renderedAt, MIN_FILL_TIME_MS)) {
      return res.json({ ok: true });
    }

    // Proof-of-work: this one DOES report failure, since it can legitimately
    // fail for a real visitor (expired challenge, slow network) who should retry.
    if (typeof altcha !== "string" || !altcha) {
      return res.status(400).json({ message: "Verification is required" });
    }
    const verified = await verifySolution(altcha, ALTCHA_HMAC_KEY);
    if (!verified) {
      return res.status(400).json({ message: "Verification failed — please try again" });
    }

    await ContactMessage.create({
      // The inbox shows one name, so the two parts are stored joined.
      name: `${cleanText(firstName)} ${cleanText(lastName)}`,
      email: (email as string).trim().toLowerCase(),
      message: (message as string).trim(),
      title: cleanTitle,
      ip: req.ip,
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
