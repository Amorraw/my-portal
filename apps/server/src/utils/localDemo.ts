// Local demo mode (LOCAL_DEMO=1, set by `npm run dev` / tools/dev/run-dev.mjs).
//
// On your own computer the app runs on generated demo data only: one demo
// account, filled from a demo profile, that anyone on this computer is signed
// into automatically. Sign-up is switched off. Nothing here is reachable from
// another machine: the server then listens on 127.0.0.1 only, and the
// automatic sign-in also checks that the request came from this computer.
//
// A hosted (production) server refuses to start with LOCAL_DEMO set.
import bcrypt from "bcryptjs";
import crypto from "crypto";
import type { Request } from "express";
import { User } from "../models/User";
import { DEMO_EMAIL } from "./lockout";

export function isLocalDemo(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.LOCAL_DEMO === "1" || env.LOCAL_DEMO === "true";
}

/** Throws when local demo mode is switched on where it must never be: a hosted server. */
export function assertLocalDemoAllowed(env: NodeJS.ProcessEnv = process.env) {
  if (isLocalDemo(env) && env.NODE_ENV === "production" && !env.DESKTOP_DB_PATH) {
    throw new Error("LOCAL_DEMO is for your own computer only and cannot be used on a production server.");
  }
}

/** The demo profile the local account starts with (1–10; 4 is "The Young Professional"). */
export function localDemoProfile(env: NodeJS.ProcessEnv = process.env): number {
  const n = parseInt(env.LOCAL_DEMO_PROFILE || "4", 10);
  return n >= 1 && n <= 10 ? n : 4;
}

export function isLoopback(req: Request): boolean {
  const a = req.socket.remoteAddress || "";
  return a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1";
}

let ready: Promise<any> | null = null;

/**
 * The local demo account, created and filled with demo data the first time.
 * Its password is random and never shown: the account is only reached through
 * the automatic local sign-in, not the login form.
 */
export function ensureLocalDemoUser(): Promise<any> {
  ready ??= (async () => {
    let user = await User.findOne({ email: DEMO_EMAIL });
    if (!user) {
      user = await User.create({
        email: DEMO_EMAIL,
        passwordHash: await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10),
        firstName: "Demo",
        lastName: "User",
        province: "ON",
      });
    }
    if (!user.demoProfileIndex) {
      const { activateDemoProfile } = await import("../routes/demo");
      const index = localDemoProfile();
      console.log(`Local demo: generating demo profile ${index} (first start only)...`);
      await activateDemoProfile(user._id as any, index, 3);
      user = (await User.findById(user._id))!;
      console.log("Local demo: ready.");
    }
    return user;
  })().catch((err) => { ready = null; throw err; });
  return ready;
}

/** For tests: forget the cached account. */
export function resetLocalDemoForTests() { ready = null; }
