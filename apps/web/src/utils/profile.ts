// Profile rules, mirroring server/src/utils/profile.ts so a form can explain a
// problem before anything is sent (the server still enforces them all):
//
//   first name  at least 1 character
//   last name   at least 2 characters
//   province    one of the 13 Canadian province / territory codes
//   contact form: a subject and a message of at least 3 characters each
//
// Lengths are measured after trimming, so spaces alone never count.

export const FIRST_NAME_MIN = 1;
export const LAST_NAME_MIN = 2;
export const NAME_MAX = 100;
export const CONTACT_TEXT_MIN = 3;

export const PROVINCES = [
  { code: "AB", name: "Alberta" },
  { code: "BC", name: "British Columbia" },
  { code: "MB", name: "Manitoba" },
  { code: "NB", name: "New Brunswick" },
  { code: "NL", name: "Newfoundland and Labrador" },
  { code: "NS", name: "Nova Scotia" },
  { code: "NT", name: "Northwest Territories" },
  { code: "NU", name: "Nunavut" },
  { code: "ON", name: "Ontario" },
  { code: "PE", name: "Prince Edward Island" },
  { code: "QC", name: "Quebec" },
  { code: "SK", name: "Saskatchewan" },
  { code: "YT", name: "Yukon" },
] as const;

export type ProfileField = "firstName" | "lastName" | "province";

export const clean = (v: string | null | undefined): string => (v ?? "").replace(/\s+/g, " ").trim();

export function validateFirstName(v: string | null | undefined): string | null {
  const s = clean(v);
  if (s.length < FIRST_NAME_MIN) return "First name is required";
  if (s.length > NAME_MAX) return `First name must be ${NAME_MAX} characters or fewer`;
  return null;
}

export function validateLastName(v: string | null | undefined): string | null {
  const s = clean(v);
  if (s.length < LAST_NAME_MIN) return `Last name must be at least ${LAST_NAME_MIN} characters`;
  if (s.length > NAME_MAX) return `Last name must be ${NAME_MAX} characters or fewer`;
  return null;
}

export function validateProvince(v: string | null | undefined): string | null {
  if (!v) return "Province is required";
  return PROVINCES.some(p => p.code === v) ? null : "Invalid province";
}

/** Subject and message on the public contact form: at least 3 characters once trimmed. */
export function validateContactText(label: "subject" | "message", v: string | null | undefined): string | null {
  return clean(v).length < CONTACT_TEXT_MIN ? `A ${label} of at least ${CONTACT_TEXT_MIN} characters is required` : null;
}

/** Errors by field for the profile form; empty object means it is valid. */
export function profileErrors(f: { firstName: string; lastName: string; province: string }): Partial<Record<ProfileField, string>> {
  const errors: Partial<Record<ProfileField, string>> = {};
  const first = validateFirstName(f.firstName);
  const last = validateLastName(f.lastName);
  const prov = validateProvince(f.province);
  if (first) errors.firstName = first;
  if (last) errors.lastName = last;
  if (prov) errors.province = prov;
  return errors;
}

const LABELS: Record<ProfileField, string> = { firstName: "first name", lastName: "last name", province: "province" };

/** "first name, last name and province" — for the banner shown on the forced profile page. */
export function describeMissing(missing: ProfileField[] | undefined): string {
  const names = (missing ?? []).map(f => LABELS[f]);
  if (names.length === 0) return "";
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** True when the signed-in user must finish their profile before using the app. */
export function needsProfile(user: { profileComplete?: boolean } | null | undefined): boolean {
  return !!user && user.profileComplete === false;
}
