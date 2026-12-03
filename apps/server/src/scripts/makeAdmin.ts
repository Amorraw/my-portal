/**
 * Grants the "admin" role to an account — the only way an account ever becomes
 * an admin. There is no signup flow or API route that can set this, on purpose:
 * anyone able to run this script already has direct database access.
 *
 * Promotes an existing account by email:
 *   npm run make-admin -- someone@example.com
 *
 * Or creates a new admin account if that email doesn't exist yet:
 *   npm run make-admin -- someone@example.com "a strong password"
 */

import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import * as dotenv from "dotenv";
import * as path from "path";

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

import { User } from "../models/User";
import { normalizeEmail } from "../utils/normalizeEmail";

const MIN_PASSWORD_LENGTH = 8;

async function main() {
  const [, , rawEmail, password] = process.argv;

  if (!rawEmail) {
    console.error("Usage: npm run make-admin -- <email> [password]");
    process.exit(1);
  }

  const email = normalizeEmail(rawEmail);

  await mongoose.connect(process.env.MONGO_URI || "mongodb://localhost:27017/persfin");
  console.log("Connected\n");

  const existing = await User.findOne({ email });

  if (existing) {
    if (existing.role === "admin") {
      console.log(`${email} is already an admin.`);
    } else {
      existing.role = "admin";
      await existing.save();
      console.log(`${email} promoted to admin.`);
    }
  } else {
    if (!password) {
      console.error(
        `No account exists for ${email}. Pass a password to create one:\n` +
        `  npm run make-admin -- ${rawEmail} "a strong password"`
      );
      process.exit(1);
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      console.error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      process.exit(1);
    }
    const passwordHash = await bcrypt.hash(password, 10);
    await User.create({ email, passwordHash, role: "admin" });
    console.log(`Admin account created for ${email}.`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
