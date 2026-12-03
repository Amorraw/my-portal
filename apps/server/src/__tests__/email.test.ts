import {
  normalizeSmtpPass,
  normalizeSmtpUser,
  describeMailError,
  MailDeliveryError,
  isMailConfigured,
} from "../utils/email";
import { normalizeEmail } from "../utils/normalizeEmail";

describe("normalizeSmtpPass", () => {
  it("strips the spaces Google shows in a 16-character app password", () => {
    // This is exactly what you get by copying an app password out of a Google
    // account page. Sent verbatim, it produces 535-5.7.8 BadCredentials.
    expect(normalizeSmtpPass("abcd efgh ijkl mnop")).toBe("abcdefghijklmnop");
    expect(normalizeSmtpPass("abcd efgh ijkl mnop")).toHaveLength(16);
  });

  it("strips tabs, newlines and surrounding whitespace from env values", () => {
    expect(normalizeSmtpPass(" abcd\tefgh\nijkl mnop \n")).toBe("abcdefghijklmnop");
  });

  it("leaves a clean password untouched", () => {
    expect(normalizeSmtpPass("abcdefghijklmnop")).toBe("abcdefghijklmnop");
    expect(normalizeSmtpPass("s3cr3t!#$%&*")).toBe("s3cr3t!#$%&*");
  });
});

describe("normalizeSmtpUser", () => {
  it("trims a stray space or newline in the env var", () => {
    expect(normalizeSmtpUser("  me@gmail.com\n")).toBe("me@gmail.com");
  });

  it("does not change case (some providers use case-sensitive usernames)", () => {
    expect(normalizeSmtpUser("Me@Gmail.com")).toBe("Me@Gmail.com");
  });
});

describe("describeMailError", () => {
  const userFacing = (err: unknown) => describeMailError(err).userMessage;

  it("recognises Gmail's 535-5.7.8 rejection as a config fault, not a user fault", () => {
    const gmail = new Error(
      "Invalid login: 535-5.7.8 Username and Password not accepted. For more information, go to " +
        "535 5.7.8  https://support.google.com/mail/?p=BadCredentials d2e1a72fcca58 - gsmtp"
    );
    const described = describeMailError(gmail);
    expect(described).toBeInstanceOf(MailDeliveryError);
    expect(described.userMessage).toMatch(/server configuration problem/i);
    expect(described.userMessage).toMatch(/not a problem with your account/i);
  });

  it("recognises an EAUTH code even when the text is unfamiliar", () => {
    const err = Object.assign(new Error("auth failed"), { code: "EAUTH" });
    expect(userFacing(err)).toMatch(/rejected our credentials/i);
  });

  it("puts the app-password remedy in the loggable detail, not the user message", () => {
    const described = describeMailError(
      Object.assign(new Error("535 5.7.8 BadCredentials"), { code: "EAUTH" })
    );
    expect(described.detail).toMatch(/App Password/);
    expect(described.detail).toMatch(/2-Step Verification/);
    // The provider's raw text is kept for the log…
    expect(described.detail).toContain("BadCredentials");
    // …and kept out of what the browser sees.
    expect(described.userMessage).not.toContain("BadCredentials");
    expect(described.userMessage).not.toMatch(/535/);
  });

  it("never leaks raw provider text to the user for any error shape", () => {
    const secretish = new Error("relay denied for me@gmail.com token=abc123");
    expect(userFacing(secretish)).not.toContain("me@gmail.com");
    expect(userFacing(secretish)).not.toContain("abc123");
  });

  it("distinguishes a connection failure from a credential failure", () => {
    const conn = Object.assign(new Error("connect ETIMEDOUT"), { code: "ETIMEDOUT" });
    expect(userFacing(conn)).toMatch(/couldn't reach the mail server/i);
    expect(userFacing(conn)).not.toMatch(/credentials/i);
  });

  it("falls back to a generic message for an unknown failure", () => {
    expect(userFacing(new Error("something odd"))).toMatch(/try again in a few minutes/i);
    expect(userFacing("not even an error")).toMatch(/try again in a few minutes/i);
  });
});

describe("isMailConfigured", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it("is false when SMTP env vars are missing", () => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    expect(isMailConfigured()).toBe(false);
  });

  it("is false when only some of the three are set", () => {
    process.env.SMTP_HOST = "smtp.gmail.com";
    process.env.SMTP_USER = "me@gmail.com";
    delete process.env.SMTP_PASS;
    expect(isMailConfigured()).toBe(false);
  });

  it("is true once host, user and pass are all present", () => {
    process.env.SMTP_HOST = "smtp.gmail.com";
    process.env.SMTP_USER = "me@gmail.com";
    process.env.SMTP_PASS = "abcd efgh ijkl mnop";
    expect(isMailConfigured()).toBe(true);
  });
});

describe("normalizeEmail", () => {
  it("lowercases to match the stored (lowercased) address", () => {
    expect(normalizeEmail("Foo@Gmail.com")).toBe("foo@gmail.com");
    expect(normalizeEmail("ALLCAPS@EXAMPLE.COM")).toBe("allcaps@example.com");
  });

  it("trims whitespace pasted or autocompleted around the address", () => {
    expect(normalizeEmail("  foo@gmail.com ")).toBe("foo@gmail.com");
    expect(normalizeEmail("foo@gmail.com\n")).toBe("foo@gmail.com");
  });

  it("is idempotent", () => {
    const once = normalizeEmail(" Foo@Gmail.com ");
    expect(normalizeEmail(once)).toBe(once);
  });

  it("leaves the local part otherwise intact", () => {
    expect(normalizeEmail("first.last+tag@example.co.uk")).toBe("first.last+tag@example.co.uk");
  });
});

// ── Regression: the query-vs-setter gap, against a real MongoDB ───────────────
// The schema's `lowercase: true` runs on save, not on find. This exercises that
// difference for real rather than asserting it from memory.

import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { User } from "../models/User";

jest.setTimeout(120000);

describe("email lookups tolerate capitalisation and padding (regression)", () => {
  let mongod: MongoMemoryServer;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  beforeEach(async () => {
    await User.deleteMany({});
  });

  it("stores a mixed-case address lowercased", async () => {
    await User.create({ email: "Foo.Bar@Gmail.COM", passwordHash: "x" });
    const stored = await User.findOne({});
    expect(stored!.email).toBe("foo.bar@gmail.com");
  });

  it("matches a differently-capitalised filter unaided (the schema setter runs on queries)", async () => {
    await User.create({ email: "Foo.Bar@Gmail.COM", passwordHash: "x" });
    // Documents this explicitly because it is easy to assume the opposite:
    // Mongoose casts query filters through the field's setters, so `lowercase`
    // already covers capitalisation. Case was never the broken part.
    expect(await User.findOne({ email: "FOO.BAR@GMAIL.COM" })).not.toBeNull();
  });

  it("misses a padded filter unaided — the gap normalizeEmail closes", async () => {
    await User.create({ email: "casey@example.com", passwordHash: "x" });
    // The schema declares `lowercase` but not `trim`, so whitespace survives
    // into the filter and matches nothing.
    expect(await User.findOne({ email: " casey@example.com " })).toBeNull();
    expect(await User.findOne({ email: "casey@example.com\n" })).toBeNull();
    // Normalised, both find the account.
    expect(await User.findOne({ email: normalizeEmail(" casey@example.com ") })).not.toBeNull();
    expect(await User.findOne({ email: normalizeEmail("casey@example.com\n") })).not.toBeNull();
  });

  it("finds the account when the filter is normalized first", async () => {
    await User.create({ email: "Foo.Bar@Gmail.COM", passwordHash: "x" });
    const found = await User.findOne({ email: normalizeEmail("Foo.Bar@Gmail.COM") });
    expect(found).not.toBeNull();
    expect(found!.email).toBe("foo.bar@gmail.com");
  });

  it("finds it from any capitalisation or padding a user might type", async () => {
    await User.create({ email: "casey@example.com", passwordHash: "x" });
    for (const typed of ["CASEY@EXAMPLE.COM", " Casey@Example.com ", "casey@example.com\n"]) {
      const found = await User.findOne({ email: normalizeEmail(typed) });
      expect(found).not.toBeNull();
    }
  });
});
