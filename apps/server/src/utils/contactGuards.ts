// Pure decision logic for the two stealth anti-spam checks on the Contact form
// (see routes/contact.ts for the full picture, including the Altcha
// proof-of-work check, which is not "stealth" and reports its failures).

/** A human never fills the honeypot field — it's hidden from sighted users by CSS. */
export function isHoneypotTripped(website: unknown): boolean {
  return typeof website === "string" && website.trim().length > 0;
}

/**
 * True if the submission arrived faster than a person could plausibly have
 * read the form and typed a message, or if the timestamp is missing/invalid
 * (a hand-crafted request that skips the field it's meant to come from).
 */
export function isSubmittedTooFast(renderedAt: unknown, minFillTimeMs: number, now: number = Date.now()): boolean {
  const renderedAtMs = typeof renderedAt === "number" ? renderedAt : NaN;
  if (!Number.isFinite(renderedAtMs)) return true;
  return now - renderedAtMs < minFillTimeMs;
}
