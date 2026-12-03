import bcrypt from "bcryptjs";
import {
  MAX_FAILED_ATTEMPTS, LOCK_MINUTES, isLocked, minutesUntilUnlock, lockUntil, shouldLock,
  lockedMessage, isDemoAccount,
} from "../utils/lockout";
import {
  validateNewPassword, isReusedPassword, nextHistory, PASSWORD_HISTORY_SIZE, MIN_PASSWORD_LENGTH,
} from "../utils/passwordPolicy";

describe("lockout helpers", () => {
  const now = new Date("2026-09-24T12:00:00Z");

  it("locks after exactly MAX_FAILED_ATTEMPTS wrong passwords", () => {
    expect(MAX_FAILED_ATTEMPTS).toBe(5);
    expect(shouldLock(4)).toBe(false);
    expect(shouldLock(5)).toBe(true);
    expect(shouldLock(6)).toBe(true);
  });

  it("a lock lasts LOCK_MINUTES and then expires", () => {
    const until = lockUntil(now);
    expect(until.getTime() - now.getTime()).toBe(LOCK_MINUTES * 60000);
    expect(isLocked({ lockedUntil: until }, now)).toBe(true);
    expect(isLocked({ lockedUntil: until }, new Date(until.getTime() - 1))).toBe(true);
    expect(isLocked({ lockedUntil: until }, until)).toBe(false); // the boundary is unlocked
    expect(isLocked({}, now)).toBe(false);
    expect(isLocked({ lockedUntil: null }, now)).toBe(false);
  });

  it("minutesUntilUnlock rounds up and is 0 when not locked", () => {
    const u = { lockedUntil: new Date(now.getTime() + 61 * 1000) };
    expect(minutesUntilUnlock(u, now)).toBe(2);
    expect(minutesUntilUnlock({ lockedUntil: new Date(now.getTime() - 5) }, now)).toBe(0);
  });

  it("the message names the wait and points at Forgot password", () => {
    expect(lockedMessage({ lockedUntil: new Date(now.getTime() + 60000) }, now)).toContain("1 minute,");
    const m = lockedMessage({ lockedUntil: new Date(now.getTime() + 5 * 60000) }, now);
    expect(m).toContain("5 minutes");
    expect(m).toContain("Forgot password");
  });

  it("recognises the shared demo account regardless of case/whitespace", () => {
    expect(isDemoAccount("user_test@demo.com")).toBe(true);
    expect(isDemoAccount("  USER_TEST@Demo.com ")).toBe(true);
    expect(isDemoAccount("someone@example.com")).toBe(false);
    expect(isDemoAccount(undefined)).toBe(false);
  });
});

describe("password policy", () => {
  it("validates length, type and bcrypt's 72-byte limit", () => {
    expect(validateNewPassword("short")).toMatch(String(MIN_PASSWORD_LENGTH));
    expect(validateNewPassword(undefined)).toMatch(/required/);
    expect(validateNewPassword(12345678 as unknown)).toMatch(/required/);
    expect(validateNewPassword("x".repeat(73))).toMatch(/72/);
    expect(validateNewPassword("long-enough-password")).toBeNull();
    expect(validateNewPassword("é".repeat(37))).toMatch(/72/); // 74 bytes, 37 characters
  });

  it("nextHistory keeps the newest 4 previous hashes (current + 4 = last 5)", () => {
    let h: string[] = [];
    for (const old of ["p1", "p2", "p3", "p4", "p5", "p6"]) h = nextHistory(old, h);
    expect(h).toEqual(["p6", "p5", "p4", "p3"]);
    expect(h).toHaveLength(PASSWORD_HISTORY_SIZE - 1);
    expect(nextHistory("", ["a"])).toEqual(["a"]); // ignores an empty hash
  });

  it("isReusedPassword matches the current and remembered passwords only", async () => {
    const cost = 4; // fast for tests
    const [p1, p2, p3, p4, p5, p6] = await Promise.all(["pw-one", "pw-two", "pw-three", "pw-four", "pw-five", "pw-six"].map(p => bcrypt.hash(p, cost)));
    // current = p5; history newest first = p4, p3, p2, p1  -> exactly the last 5
    const history = [p4, p3, p2, p1];
    expect(await isReusedPassword("pw-five", p5, history)).toBe(true);  // current
    expect(await isReusedPassword("pw-one", p5, history)).toBe(true);   // oldest remembered
    expect(await isReusedPassword("pw-six", p5, history)).toBe(false);  // never used
    // once it slides out of the window it is allowed again
    const slid = nextHistory(p5, history); // current becomes p6 -> remembers p5, p4, p3, p2
    expect(await isReusedPassword("pw-one", p6, slid)).toBe(false);
    expect(await isReusedPassword("pw-two", p6, slid)).toBe(true);
  });

  it("tolerates a missing history (accounts created before this feature)", async () => {
    const h = await bcrypt.hash("only-current", 4);
    expect(await isReusedPassword("only-current", h, undefined)).toBe(true);
    expect(await isReusedPassword("something-else", h, undefined)).toBe(false);
  });
});
