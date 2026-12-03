import {
  cleanText, validateFirstName, validateLastName, validateProvince, missingProfileFields, toClientUser,
  PROVINCE_CODES, NAME_MAX,
} from "../utils/profile";

describe("cleanText", () => {
  it("trims and collapses whitespace, and treats non-strings as empty", () => {
    expect(cleanText("  Anne   Marie \n")).toBe("Anne Marie");
    expect(cleanText(undefined)).toBe("");
    expect(cleanText(42)).toBe("");
    expect(cleanText({ $ne: "" })).toBe("");
  });
});

describe("name rules", () => {
  it("a first name needs at least 1 character", () => {
    expect(validateFirstName("A")).toBeNull();
    expect(validateFirstName("Ada")).toBeNull();
    expect(validateFirstName("")).toMatch(/required/);
    expect(validateFirstName("   ")).toMatch(/required/);
    expect(validateFirstName(undefined)).toMatch(/required/);
  });

  it("a last name needs at least 2 characters", () => {
    expect(validateLastName("Li")).toBeNull();
    expect(validateLastName("Lovelace")).toBeNull();
    expect(validateLastName("L")).toMatch(/at least 2/);
    expect(validateLastName("")).toMatch(/at least 2/);
    expect(validateLastName(" L ")).toMatch(/at least 2/); // spaces do not count
  });

  it("both have a sane upper limit", () => {
    expect(validateFirstName("x".repeat(NAME_MAX))).toBeNull();
    expect(validateFirstName("x".repeat(NAME_MAX + 1))).toMatch(/or fewer/);
    expect(validateLastName("x".repeat(NAME_MAX + 1))).toMatch(/or fewer/);
  });

  it("rejects non-string input (e.g. an injected object) as missing", () => {
    expect(validateFirstName({ $gt: "" })).toMatch(/required/);
    expect(validateLastName(["Lovelace"])).toMatch(/at least 2/);
  });
});

describe("province rule", () => {
  it("accepts each of the 13 codes and nothing else", () => {
    expect(PROVINCE_CODES).toHaveLength(13);
    for (const code of PROVINCE_CODES) expect(validateProvince(code)).toBeNull();
    expect(validateProvince("")).toMatch(/required/);
    expect(validateProvince(undefined)).toMatch(/required/);
    expect(validateProvince("XX")).toMatch(/Invalid/);
    expect(validateProvince("on")).toMatch(/Invalid/); // codes are upper case
  });
});

describe("missingProfileFields", () => {
  const good = { email: "a@x.com", firstName: "Ada", lastName: "Lovelace", province: "ON" };

  it("is empty for a complete profile", () => {
    expect(missingProfileFields(good)).toEqual([]);
  });

  it("lists exactly what is missing or too short", () => {
    expect(missingProfileFields({ ...good, firstName: undefined })).toEqual(["firstName"]);
    expect(missingProfileFields({ ...good, lastName: "L" })).toEqual(["lastName"]);
    expect(missingProfileFields({ ...good, province: undefined })).toEqual(["province"]);
    expect(missingProfileFields({ ...good, province: null })).toEqual(["province"]);
    expect(missingProfileFields({ email: "a@x.com" })).toEqual(["firstName", "lastName", "province"]);
  });

  it("never asks the shared demo login to complete a profile", () => {
    expect(missingProfileFields({ email: "user_test@demo.com" })).toEqual([]);
    expect(missingProfileFields({ email: "USER_TEST@demo.com", lastName: "L" })).toEqual([]);
  });
});

describe("toClientUser", () => {
  it("always includes role, and reports completeness and what is missing", () => {
    const u = toClientUser({ _id: "abc", email: "a@x.com", firstName: "Ada", lastName: "Lovelace", role: "admin", demoProfileIndex: 3 });
    expect(u).toMatchObject({ id: "abc", role: "admin", demoProfileIndex: 3, profileComplete: false, missing: ["province"] });
  });

  it("keeps the legacy 'ON' for tax defaults while still reporting province as missing", () => {
    const u = toClientUser({ id: "1", email: "a@x.com", firstName: "Ada", lastName: "Lovelace" });
    expect(u.province).toBe("ON");
    expect(u.missing).toEqual(["province"]);
  });

  it("is complete when everything is present", () => {
    const u = toClientUser({ id: "1", email: "a@x.com", firstName: "Ada", lastName: "Lovelace", province: "BC", role: "user" });
    expect(u).toMatchObject({ province: "BC", profileComplete: true, missing: [] });
  });
});
