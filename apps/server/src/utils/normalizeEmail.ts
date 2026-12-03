/**
 * Canonical form for an email address used as an account key.
 *
 * The User schema declares `email: { lowercase: true }`, and Mongoose DOES run
 * that setter when casting a query filter — so capitalisation alone was already
 * handled, and `findOne({ email: "Casey@Example.com" })` does find the stored
 * "casey@example.com". (Verified against a real MongoDB in email.test.ts rather
 * than assumed.)
 *
 * What the schema does NOT do is trim: it declares no `trim: true`. A padded
 * address — " casey@example.com ", or one with a trailing newline from a paste
 * or an autofill — matches nothing. On login that shows up as "invalid email or
 * password"; on password reset it is worse, because the endpoint deliberately
 * answers "if an account exists, a reset link will be sent" either way, so a
 * stray space is indistinguishable from an email that never arrived.
 *
 * Lowercasing here too is belt-and-braces: it makes the normalised form correct
 * on its own, so a future query that bypasses the schema setter (an aggregation,
 * a raw driver call) cannot reintroduce the case problem.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
