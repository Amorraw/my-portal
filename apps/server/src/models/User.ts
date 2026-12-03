// Mongoose schema for app users: credentials, profile, and province preference
import mongoose, { Schema, Document } from "mongoose";
import type { FinancialHealthTier } from "../utils/financeConstants";

export type UserRole = "user" | "admin";

export interface IUser extends Document {
  email: string;
  passwordHash: string;
  firstName?: string;
  lastName?: string;
  province?: string;
  /** "admin" unlocks the /admin area (contact inbox, user list). Set only via the
   *  make-admin seed script — there is no signup path that can grant it. */
  role: UserRole;
  /** SHA-256 hash of the password-reset token (the plaintext token is only ever emailed) */
  resetTokenHash?: string;
  resetTokenExpires?: Date;
  createdAt: Date;
  /** Admin-set suspension. A disabled account cannot log in, and any live session
   *  ends on its next request (Passport reloads the user on every request). */
  disabled: boolean;
  disabledAt?: Date;
  /** Wrong passwords since the last success or lock. Reaching the limit sets lockedUntil. */
  failedLoginCount: number;
  /** While in the future, logins are refused even with the right password. */
  lockedUntil?: Date;
  lastLoginAt?: Date;
  /** bcrypt hashes of PREVIOUS passwords, newest first (never returned by default —
   *  select it explicitly). Together with passwordHash this is the last 5 passwords. */
  passwordHistory: string[];
  demoProfileIndex?: number;   // 1–10 when user has demo data loaded; undefined otherwise
  demoHistoryYears?: number;   // 1|3|5|7; years of history generated for the active demo profile
  lastFinancialHealthTier?: FinancialHealthTier; // last tier seen by the alert engine, for degradation detection
  /** When the user agreed to let the assistant send their figures to the AI service ("My numbers"). Null = not agreed. */
  assistantDataConsentAt?: Date | null;
}

const userSchema = new Schema<IUser>({
  email: { type: String, required: true, unique: true, lowercase: true },
  passwordHash: { type: String, required: true },
  firstName: String,
  lastName: String,
  // No default: a new account has to CHOOSE a province (Profile & Settings is
  // forced on it until it does). Older accounts already have "ON" stored from when
  // this defaulted, so they count as having one.
  province: String,
  role: { type: String, enum: ["user", "admin"], default: "user" },
  resetTokenHash: String,
  resetTokenExpires: Date,
  createdAt: { type: Date, default: Date.now },
  disabled: { type: Boolean, default: false },
  disabledAt: Date,
  failedLoginCount: { type: Number, default: 0 },
  lockedUntil: Date,
  lastLoginAt: Date,
  passwordHistory: { type: [String], default: [], select: false },
  demoProfileIndex:  { type: Number, default: null },
  demoHistoryYears:  { type: Number, default: null },
  lastFinancialHealthTier: { type: String, default: null },
  assistantDataConsentAt: { type: Date, default: null },
});

export const User = mongoose.model<IUser>("User", userSchema);
