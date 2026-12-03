// Configures Passport local strategy with bcrypt verification, serialize/deserialize
import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import bcrypt from "bcryptjs";
import { User } from "./models/User";
import { normalizeEmail } from "./utils/normalizeEmail";
import {
  isLocked, lockedMessage, lockUntil, shouldLock, isDemoAccount, DISABLED_MESSAGE,
} from "./utils/lockout";

const GENERIC_FAILURE = { message: "Invalid email or password" };

// Verify email/password credentials and return the matching user document
passport.use(
  new LocalStrategy(
    { usernameField: "email", passwordField: "password" },
    async (email, password, done) => {
      try {
        if (typeof email !== "string" || typeof password !== "string") {
          return done(null, false, GENERIC_FAILURE);
        }

        // Case/whitespace-insensitive: emails are stored lowercased.
        const user = await User.findOne({ email: normalizeEmail(email) });
        if (!user) return done(null, false, GENERIC_FAILURE);

        const now = new Date();

        // A locked account refuses even the correct password until the lock
        // expires (or an admin unlocks it, or a password reset clears it).
        if (isLocked(user, now)) {
          return done(null, false, { message: lockedMessage(user, now), code: "ACCOUNT_LOCKED" } as any);
        }

        const ok = await bcrypt.compare(password, user.passwordHash);

        if (!ok) {
          // Count the miss atomically so parallel guesses can't dodge the limit.
          // The public demo login is exempt (see utils/lockout.ts).
          if (!isDemoAccount(user.email)) {
            const updated = await User.findOneAndUpdate(
              { _id: user._id },
              { $inc: { failedLoginCount: 1 } },
              { new: true }
            );
            if (updated && shouldLock(updated.failedLoginCount)) {
              const lockedUntil = lockUntil(now);
              await User.updateOne({ _id: user._id }, { $set: { lockedUntil, failedLoginCount: 0 } });
              // Say so on the very attempt that triggers the lock.
              return done(null, false, { message: lockedMessage({ lockedUntil }, now), code: "ACCOUNT_LOCKED" } as any);
            }
          }
          return done(null, false, GENERIC_FAILURE);
        }

        // Right password. Only now reveal that the account is disabled, so a
        // stranger guessing emails learns nothing from the message.
        if (user.disabled) {
          return done(null, false, { message: DISABLED_MESSAGE, code: "ACCOUNT_DISABLED" } as any);
        }

        await User.updateOne(
          { _id: user._id },
          { $set: { failedLoginCount: 0, lastLoginAt: now }, $unset: { lockedUntil: 1 } }
        );
        return done(null, user);
      } catch (err) {
        return done(err);
      }
    }
  )
);

// Store only the user ID in the session cookie
passport.serializeUser((user: any, done) => {
  done(null, user.id);
});

// Reload full user document from DB on every authenticated request.
// A disabled account resolves to "no user", so an admin disabling someone ends
// their session immediately instead of when the 7-day cookie expires.
passport.deserializeUser(async (id: string, done) => {
  try {
    const user = await User.findById(id);
    done(null, user && !user.disabled ? user : false);
  } catch (err) {
    done(err);
  }
});

export default passport;
