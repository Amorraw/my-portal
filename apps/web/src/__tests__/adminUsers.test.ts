import { describe, it, expect } from "vitest";
import { displayName, formatLastLogin, minutesLeft, isDemoEmail } from "../utils/adminUsers";

describe("displayName", () => {
  it("joins first and last, tolerating either or neither", () => {
    expect(displayName({ firstName: "Ada", lastName: "Lovelace" })).toBe("Ada Lovelace");
    expect(displayName({ firstName: "Ada" })).toBe("Ada");
    expect(displayName({ lastName: "Lovelace" })).toBe("Lovelace");
    expect(displayName({})).toBe("—");
  });
});

describe("formatLastLogin", () => {
  const now = new Date(2026, 8, 24, 12, 0, 0); // 24 Sep 2026, local time

  it("says Never for accounts that have not logged in", () => {
    expect(formatLastLogin(undefined, now)).toBe("Never");
    expect(formatLastLogin(null, now)).toBe("Never");
    expect(formatLastLogin("", now)).toBe("Never");
  });

  it("says Today / Yesterday by calendar day, not by 24-hour distance", () => {
    expect(formatLastLogin(new Date(2026, 8, 24, 0, 5).toISOString(), now)).toBe("Today");
    expect(formatLastLogin(new Date(2026, 8, 23, 23, 55).toISOString(), now)).toBe("Yesterday");
    expect(formatLastLogin(new Date(2026, 8, 23, 0, 5).toISOString(), now)).toBe("Yesterday");
  });

  it("falls back to the date after that, and survives junk", () => {
    const old = new Date(2026, 7, 1, 9, 0);
    expect(formatLastLogin(old.toISOString(), now)).toBe(old.toLocaleDateString());
    expect(formatLastLogin("not-a-date", now)).toBe("—");
  });
});

describe("minutesLeft", () => {
  const now = new Date("2026-09-24T12:00:00Z");
  it("rounds up and is 0 without an active lock", () => {
    expect(minutesLeft(new Date(now.getTime() + 61_000).toISOString(), now)).toBe(2);
    expect(minutesLeft(new Date(now.getTime() + 14 * 60_000).toISOString(), now)).toBe(14);
    expect(minutesLeft(new Date(now.getTime() - 1).toISOString(), now)).toBe(0);
    expect(minutesLeft(null, now)).toBe(0);
    expect(minutesLeft(undefined, now)).toBe(0);
  });
});

describe("isDemoEmail", () => {
  it("recognises the shared demo login", () => {
    expect(isDemoEmail("user_test@demo.com")).toBe(true);
    expect(isDemoEmail(" USER_TEST@demo.com ")).toBe(true);
    expect(isDemoEmail("user_test@test.com")).toBe(false);
    expect(isDemoEmail(undefined)).toBe(false);
  });
});
