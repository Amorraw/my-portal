import { describe, it, expect } from "vitest";
import { payloadFromStateChange } from "../utils/altcha";

// Shape taken from altcha 3.x: dispatch("statechange", { payload, state }).
describe("payloadFromStateChange", () => {
  it("returns the payload once the widget is verified", () => {
    expect(payloadFromStateChange({ state: "verified", payload: "eyJhbGciOiJ..." })).toBe("eyJhbGciOiJ...");
  });

  it("regression: does not depend on a `verified` boolean, which the widget never sends", () => {
    // The old handler required detail.verified === true, so a genuinely verified
    // widget still left the form saying "complete the verification".
    const realDetail = { state: "verified", payload: "abc" };
    expect("verified" in realDetail).toBe(false);
    expect(payloadFromStateChange(realDetail)).toBe("abc");
  });

  it.each(["unverified", "verifying", "expired", "error", "code"])(
    "returns null while the state is %s, even if a stale payload is present",
    (state) => {
      expect(payloadFromStateChange({ state, payload: "stale" })).toBeNull();
    }
  );

  it("returns null when verified but the payload is missing or empty", () => {
    expect(payloadFromStateChange({ state: "verified" })).toBeNull();
    expect(payloadFromStateChange({ state: "verified", payload: null })).toBeNull();
    expect(payloadFromStateChange({ state: "verified", payload: "" })).toBeNull();
  });

  it("returns null for a missing detail", () => {
    expect(payloadFromStateChange(undefined)).toBeNull();
    expect(payloadFromStateChange(null)).toBeNull();
  });
});
