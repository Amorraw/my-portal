import { describe, it, expect } from "vitest";
import {
  clean, validateFirstName, validateLastName, validateProvince, validateContactText, profileErrors,
  describeMissing, needsProfile, PROVINCES, NAME_MAX,
} from "../utils/profile";

describe("name rules (same as the server)", () => {
  it("first name: at least 1 character", () => {
    expect(validateFirstName("A")).toBeNull();
    expect(validateFirstName("")).toBe("First name is required");
    expect(validateFirstName("   ")).toBe("First name is required");
    expect(validateFirstName(undefined)).toBe("First name is required");
    expect(validateFirstName(null)).toBe("First name is required");
  });

  it("last name: at least 2 characters, spaces don't count", () => {
    expect(validateLastName("Li")).toBeNull();
    expect(validateLastName("L")).toBe("Last name must be at least 2 characters");
    expect(validateLastName(" L ")).toBe("Last name must be at least 2 characters");
    expect(validateLastName("")).toBe("Last name must be at least 2 characters");
  });

  it("both have an upper limit", () => {
    expect(validateFirstName("x".repeat(NAME_MAX))).toBeNull();
    expect(validateFirstName("x".repeat(NAME_MAX + 1))).toMatch(/or fewer/);
    expect(validateLastName("x".repeat(NAME_MAX + 1))).toMatch(/or fewer/);
  });

  it("clean trims and collapses whitespace", () => {
    expect(clean("  Anne   Marie ")).toBe("Anne Marie");
    expect(clean(undefined)).toBe("");
  });
});

describe("province rule", () => {
  it("has the 13 codes, and requires one to be chosen", () => {
    expect(PROVINCES).toHaveLength(13);
    expect(validateProvince("ON")).toBeNull();
    expect(validateProvince("")).toBe("Province is required");
    expect(validateProvince(undefined)).toBe("Province is required");
    expect(validateProvince("XX")).toBe("Invalid province");
  });
});

describe("contact form text rule", () => {
  it("a subject and a message need at least 3 characters after trimming", () => {
    expect(validateContactText("subject", "Hey")).toBeNull();
    expect(validateContactText("message", "Hi!")).toBeNull();
    expect(validateContactText("subject", "ab")).toBe("A subject of at least 3 characters is required");
    expect(validateContactText("message", "  ab  ")).toBe("A message of at least 3 characters is required");
    expect(validateContactText("message", "")).toBe("A message of at least 3 characters is required");
    expect(validateContactText("subject", undefined)).toBe("A subject of at least 3 characters is required");
  });
});

describe("profileErrors", () => {
  it("is empty when everything is valid", () => {
    expect(profileErrors({ firstName: "A", lastName: "Li", province: "BC" })).toEqual({});
  });

  it("reports each invalid field by name", () => {
    expect(profileErrors({ firstName: "", lastName: "L", province: "" })).toEqual({
      firstName: "First name is required",
      lastName: "Last name must be at least 2 characters",
      province: "Province is required",
    });
    expect(Object.keys(profileErrors({ firstName: "Ada", lastName: "Lovelace", province: "" }))).toEqual(["province"]);
  });
});

describe("describeMissing", () => {
  it("reads naturally for one, two or three fields", () => {
    expect(describeMissing(["province"])).toBe("province");
    expect(describeMissing(["firstName", "lastName"])).toBe("first name and last name");
    expect(describeMissing(["firstName", "lastName", "province"])).toBe("first name, last name and province");
    expect(describeMissing([])).toBe("");
    expect(describeMissing(undefined)).toBe("");
  });
});

describe("needsProfile", () => {
  it("is true only when the server says the profile is incomplete", () => {
    expect(needsProfile({ profileComplete: false })).toBe(true);
    expect(needsProfile({ profileComplete: true })).toBe(false);
    expect(needsProfile({})).toBe(false);        // an older response without the flag never traps a user
    expect(needsProfile(null)).toBe(false);
    expect(needsProfile(undefined)).toBe(false);
  });
});
