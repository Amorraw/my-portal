// Password rules shared by registration, reset and change-password.

import bcrypt from "bcryptjs";

export const MIN_PASSWORD_LENGTH = 8;

/**
 * "Last 5 passwords": the CURRENT password plus the 4 before it. A new
 * password is rejected if it matches any of them. (NIST no longer recommends
 * forced expiry, but remembering recent passwords is a common policy and cheap.)
 */
export const PASSWORD_HISTORY_SIZE = 5;

export const REUSE_MESSAGE = `You can't reuse any of your last ${PASSWORD_HISTORY_SIZE} passwords. Please choose a different one.`;

/** An error message if the candidate is unacceptable, or null if it is fine. */
export function validateNewPassword(password: unknown): string | null {
  if (typeof password !== "string" || !password) return "A new password is required";
  if (password.length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  // bcrypt only reads the first 72 bytes; refuse rather than silently truncate.
  if (Buffer.byteLength(password, "utf8") > 72) return "Password must be 72 bytes or fewer";
  return null;
}

/** True if `candidate` matches the current password or any remembered previous one. */
export async function isReusedPassword(
  candidate: string,
  currentHash: string,
  history: string[] | undefined
): Promise<boolean> {
  const remembered = [currentHash, ...(history ?? [])].slice(0, PASSWORD_HISTORY_SIZE);
  for (const hash of remembered) {
    if (hash && (await bcrypt.compare(candidate, hash))) return true;
  }
  return false;
}

/**
 * The history to store after replacing `oldHash` with a new password: the old
 * hash goes to the front, and only the PASSWORD_HISTORY_SIZE - 1 newest survive
 * (the new current password makes up the fifth).
 */
export function nextHistory(oldHash: string, history: string[] | undefined): string[] {
  return [oldHash, ...(history ?? [])].filter(Boolean).slice(0, PASSWORD_HISTORY_SIZE - 1);
}
