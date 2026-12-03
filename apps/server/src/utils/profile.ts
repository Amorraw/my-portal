// Profile rules: a person's name and province are mandatory, so the admin always
// has a real name to see in the Users list and the Contact inbox.
//
//   first name  at least 1 character
//   last name   at least 2 characters
//   province    one of the 13 Canadian province / territory codes
//
// Lengths are measured after trimming, so spaces alone never count.

import { isDemoAccount } from "./lockout";

export const FIRST_NAME_MIN = 1;
export const LAST_NAME_MIN = 2;
export const NAME_MAX = 100;

export const PROVINCE_CODES = ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"] as const;

export type ProfileField = "firstName" | "lastName" | "province";

/** Trim, and collapse any run of whitespace to a single space ("Anne   Marie" -> "Anne Marie"). */
export const cleanText = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

export function validateFirstName(v: unknown): string | null {
  const s = cleanText(v);
  if (s.length < FIRST_NAME_MIN) return "First name is required";
  if (s.length > NAME_MAX) return `First name must be ${NAME_MAX} characters or fewer`;
  return null;
}

export function validateLastName(v: unknown): string | null {
  const s = cleanText(v);
  if (s.length < LAST_NAME_MIN) return `Last name must be at least ${LAST_NAME_MIN} characters`;
  if (s.length > NAME_MAX) return `Last name must be ${NAME_MAX} characters or fewer`;
  return null;
}

export function validateProvince(v: unknown): string | null {
  if (typeof v !== "string" || !v) return "Province is required";
  return (PROVINCE_CODES as readonly string[]).includes(v) ? null : "Invalid province code";
}

/**
 * The mandatory fields that are missing or invalid on an account. Empty means the
 * profile is complete. The shared public demo login is never asked to complete a
 * profile: reviewers must be able to open the app straight away.
 */
export function missingProfileFields(u: { email?: string; firstName?: string; lastName?: string; province?: string | null }): ProfileField[] {
  if (isDemoAccount(u.email)) return [];
  const missing: ProfileField[] = [];
  if (validateFirstName(u.firstName)) missing.push("firstName");
  if (validateLastName(u.lastName)) missing.push("lastName");
  if (validateProvince(u.province ?? undefined)) missing.push("province");
  return missing;
}

/**
 * The user object sent to the browser — one shape for register, login, /me and
 * profile saves, so the front end never ends up with a partial user (saving a
 * profile used to return a reduced object that dropped `role`).
 *
 * `province` keeps its old behaviour of reading "ON" when unset, because tax pages
 * use it as a default; `missing` says whether it was actually chosen.
 */
export function toClientUser(u: any) {
  const missing = missingProfileFields(u);
  return {
    id: u.id || String(u._id),
    email: u.email,
    firstName: u.firstName,
    lastName: u.lastName,
    province: u.province || "ON",
    demoProfileIndex: u.demoProfileIndex ?? null,
    role: u.role,
    profileComplete: missing.length === 0,
    missing,
  };
}
