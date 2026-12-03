// Nodemailer wrapper for transactional emails; logs to console when SMTP is not configured
import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";

/**
 * Raised when SMTP is configured but the message could not be handed to the
 * provider. Callers catch this to answer the user politely instead of letting
 * the provider's raw SMTP text (which can name the sending account) reach the
 * browser.
 */
export class MailDeliveryError extends Error {
  /** Safe to show a user. */
  readonly userMessage: string;
  /** Provider detail — log this, never send it. */
  readonly detail: string;

  constructor(userMessage: string, detail: string) {
    super(userMessage);
    this.name = "MailDeliveryError";
    this.userMessage = userMessage;
    this.detail = detail;
  }
}

/**
 * Gmail shows 16-character app passwords in groups of four ("abcd efgh ijkl
 * mnop"), and pasting one keeps the spaces. SMTP sends the password verbatim,
 * so the spaces make Google answer "535-5.7.8 Username and Password not
 * accepted" — an error that reads like a wrong password when the password is
 * actually right. Strip all whitespace: no SMTP password legitimately contains
 * any.
 */
export function normalizeSmtpPass(pass: string): string {
  return pass.replace(/\s+/g, "");
}

/** Trim the username too — a trailing space or newline in an env var fails auth the same way. */
export function normalizeSmtpUser(user: string): string {
  return user.trim();
}

/**
 * Turns a provider error into something a user can act on, while keeping the
 * raw text server-side.
 *
 * 535 / EAUTH from Gmail almost always means the credential is the wrong KIND,
 * not mistyped: Google stopped accepting normal account passwords over SMTP in
 * May 2022, so SMTP_PASS has to be an app password generated with 2-Step
 * Verification on.
 */
export function describeMailError(err: unknown): MailDeliveryError {
  const raw = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: string } | null)?.code ?? "";
  const isAuth = code === "EAUTH" || /\b535\b|5\.7\.8|BadCredentials/i.test(raw);

  if (isAuth) {
    return new MailDeliveryError(
      "We couldn't send the email because the mail server rejected our credentials. " +
        "This is a server configuration problem, not a problem with your account.",
      `SMTP authentication rejected. If SMTP_HOST is smtp.gmail.com, SMTP_PASS must be a ` +
        `16-character Google App Password (2-Step Verification required) — a normal account ` +
        `password has not worked since May 2022 — and SMTP_USER must be the full Gmail ` +
        `address that generated it. Provider said: ${raw}`
    );
  }

  if (code === "ECONNECTION" || code === "ETIMEDOUT" || code === "ESOCKET") {
    return new MailDeliveryError(
      "We couldn't reach the mail server. Please try again in a few minutes.",
      `SMTP connection failed (${code}): ${raw}`
    );
  }

  return new MailDeliveryError(
    "We couldn't send the email right now. Please try again in a few minutes.",
    `SMTP send failed: ${raw}`
  );
}

/** Build a nodemailer transport from env vars; returns null if SMTP creds are absent */
function createTransport(): Transporter | null {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SECURE } = process.env;

  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null;

  const port = parseInt(SMTP_PORT || "587", 10);

  return nodemailer.createTransport({
    host: SMTP_HOST.trim(),
    port,
    // Port 465 is implicit TLS and MUST be secure; 587 is STARTTLS and must not
    // be. Honour SMTP_SECURE when set, but never let it contradict port 465 —
    // that combination times out silently instead of erroring usefully.
    secure: SMTP_SECURE ? SMTP_SECURE === "true" : port === 465,
    auth: {
      user: normalizeSmtpUser(SMTP_USER),
      pass: normalizeSmtpPass(SMTP_PASS),
    },
  });
}

/** True when enough SMTP env vars are present to attempt real delivery. */
export function isMailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

/**
 * Check the SMTP credentials at boot and log the outcome.
 *
 * Without this, a bad credential is invisible until a user asks for a password
 * reset and gets the failure in their face. Never throws — a mail
 * misconfiguration must not stop the API from starting.
 */
export async function verifyMailConfig(): Promise<boolean> {
  const transporter = createTransport();
  if (!transporter) {
    console.log("[EMAIL] SMTP not configured — reset links will be logged to the console.");
    return false;
  }
  try {
    await transporter.verify();
    console.log(`[EMAIL] SMTP ready (${process.env.SMTP_HOST}).`);
    return true;
  } catch (err) {
    console.error(`[EMAIL] SMTP credentials rejected — password reset emails will fail. ${describeMailError(err).detail}`);
    return false;
  }
}

// Send a password-reset link email; falls back to console.log in development
export async function sendPasswordResetEmail(
  toEmail: string,
  resetToken: string,
  appUrl: string
): Promise<void> {
  const resetLink = `${appUrl}/reset-password?token=${resetToken}`;
  const transporter = createTransport();
  const fromAddress = process.env.EMAIL_FROM || process.env.SMTP_USER || "noreply@persfin.app";

  if (!transporter) {
    // No SMTP configured — fall back to console so dev flow still works
    console.log(`[EMAIL] Password reset link for ${toEmail}:`);
    console.log(`[EMAIL] ${resetLink}`);
    return;
  }

  try {
    await transporter.sendMail({
      from: `"PersFin" <${fromAddress}>`,
      to: toEmail,
      subject: "Reset your PersFin password",
      text: `You requested a password reset.\n\nClick the link below to set a new password (expires in 1 hour):\n\n${resetLink}\n\nIf you did not request this, you can safely ignore this email.`,
      html: `
      <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #e0e0e0;border-radius:8px;">
        <h2 style="color:#2c3e50;margin-bottom:8px;">Reset your password</h2>
        <p style="color:#555;font-size:14px;">You requested a password reset for your PersFin account.</p>
        <p style="color:#555;font-size:14px;">Click the button below to set a new password. This link expires in <strong>1 hour</strong>.</p>
        <div style="text-align:center;margin:24px 0;">
          <a href="${resetLink}"
             style="background:#2c3e50;color:white;padding:12px 28px;border-radius:6px;text-decoration:none;font-size:15px;font-weight:600;">
            Reset Password
          </a>
        </div>
        <p style="color:#999;font-size:12px;">Or copy this link into your browser:<br/><a href="${resetLink}" style="color:#3498db;">${resetLink}</a></p>
        <hr style="border:none;border-top:1px solid #eee;margin:20px 0;"/>
        <p style="color:#bbb;font-size:11px;">If you did not request this, you can safely ignore this email. Your password will not change.</p>
      </div>`,
    });
  } catch (err) {
    const wrapped = describeMailError(err);
    // Full provider text goes to the server log only.
    console.error(`[EMAIL] Failed to send reset email to ${toEmail}. ${wrapped.detail}`);
    throw wrapped;
  }
}
