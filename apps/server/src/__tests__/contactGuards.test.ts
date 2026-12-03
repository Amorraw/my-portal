import { isHoneypotTripped, isSubmittedTooFast } from "../utils/contactGuards";

describe("isHoneypotTripped", () => {
  it("is false when the field is empty, missing, or not a string", () => {
    expect(isHoneypotTripped("")).toBe(false);
    expect(isHoneypotTripped("   ")).toBe(false);
    expect(isHoneypotTripped(undefined)).toBe(false);
    expect(isHoneypotTripped(null)).toBe(false);
    expect(isHoneypotTripped(42)).toBe(false);
  });

  it("is true when a script filled in the hidden field", () => {
    expect(isHoneypotTripped("http://spam.example")).toBe(true);
    expect(isHoneypotTripped("  filled  ")).toBe(true);
  });
});

describe("isSubmittedTooFast", () => {
  const now = 1_000_000;
  const minFillTimeMs = 3000;

  it("is true when the timestamp is missing or not a number", () => {
    expect(isSubmittedTooFast(undefined, minFillTimeMs, now)).toBe(true);
    expect(isSubmittedTooFast("not-a-number", minFillTimeMs, now)).toBe(true);
    expect(isSubmittedTooFast(NaN, minFillTimeMs, now)).toBe(true);
  });

  it("is true when the form was submitted before the minimum fill time elapsed", () => {
    expect(isSubmittedTooFast(now - 1, minFillTimeMs, now)).toBe(true);
    expect(isSubmittedTooFast(now - 2999, minFillTimeMs, now)).toBe(true);
  });

  it("is false once at least the minimum fill time has passed", () => {
    expect(isSubmittedTooFast(now - 3000, minFillTimeMs, now)).toBe(false);
    expect(isSubmittedTooFast(now - 10000, minFillTimeMs, now)).toBe(false);
  });
});
