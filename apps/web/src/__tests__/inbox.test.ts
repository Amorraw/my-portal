import { describe, it, expect } from "vitest";
import {
  truncate, messageTitle, fullTitle, parseAddresses, buildComposeHref, replyDraft, forwardDraft,
  TITLE_PREVIEW_CHARS, MAX_QUOTED_CHARS,
} from "../utils/inbox";

describe("truncate", () => {
  it("leaves short text alone and adds three dots only when it cuts", () => {
    expect(truncate("Hello there")).toBe("Hello there");
    expect(truncate("x".repeat(40))).toBe("x".repeat(40)); // exactly 40: no dots
    expect(truncate("x".repeat(41))).toBe("x".repeat(40) + "...");
  });

  it("flattens line breaks and repeated spaces into one line", () => {
    expect(truncate("Line one\n\nLine   two")).toBe("Line one Line two");
  });

  it("does not leave a dangling space before the dots", () => {
    const text = "a".repeat(39) + " " + "b".repeat(20);
    expect(truncate(text)).toBe("a".repeat(39) + "...");
  });

  it("copes with empty input", () => {
    expect(truncate("")).toBe("");
    expect(truncate(null)).toBe("");
    expect(truncate(undefined)).toBe("");
  });
});

describe("messageTitle / fullTitle", () => {
  it("shows the subject when there is one (also cut at 40)", () => {
    expect(messageTitle({ title: "Refund request", message: "long body text" })).toBe("Refund request");
    expect(messageTitle({ title: "T".repeat(60), message: "m" })).toBe("T".repeat(TITLE_PREVIEW_CHARS) + "...");
  });

  it("falls back to the first 40 characters of the message when the subject is missing or blank", () => {
    const message = "I would like to know how to delete my account and all of my data please";
    const expected = message.slice(0, 40).trimEnd() + "...";
    expect(messageTitle({ message })).toBe(expected);
    expect(messageTitle({ title: "", message })).toBe(expected);
    expect(messageTitle({ title: "   ", message })).toBe(expected);
    expect(messageTitle({ title: null, message })).toBe(expected);
  });

  it("fullTitle shows the whole subject, or a placeholder", () => {
    expect(fullTitle({ title: "A  long   subject line", message: "m" })).toBe("A long subject line");
    expect(fullTitle({ message: "m" })).toBe("(no subject)");
  });
});

describe("parseAddresses", () => {
  it("splits on commas, semicolons and spaces, and de-duplicates ignoring case", () => {
    const r = parseAddresses("a@x.com, B@y.com; c@z.org  a@X.com");
    expect(r.valid).toEqual(["a@x.com", "B@y.com", "c@z.org"]);
    expect(r.invalid).toEqual([]);
  });

  it("separates out the entries that are not email addresses", () => {
    const r = parseAddresses("ok@x.com, nope, @bad.com, also@bad");
    expect(r.valid).toEqual(["ok@x.com"]);
    expect(r.invalid).toEqual(["nope", "@bad.com", "also@bad"]);
  });

  it("returns nothing for blank input", () => {
    expect(parseAddresses("")).toEqual({ valid: [], invalid: [] });
    expect(parseAddresses(" , ; ")).toEqual({ valid: [], invalid: [] });
  });
});

describe("buildComposeHref", () => {
  it("puts To in the path and Cc, Bcc, subject and body in the query", () => {
    const href = buildComposeHref({ to: ["a@x.com", "b@x.com"], cc: ["c@x.com"], bcc: ["d@x.com", "e@x.com"], subject: "Hi there", body: "Line 1\nLine 2" });
    expect(href.startsWith("mailto:a@x.com,b@x.com?")).toBe(true);
    const p = new URLSearchParams(href.split("?")[1]);
    expect(p.get("cc")).toBe("c@x.com");
    expect(p.get("bcc")).toBe("d@x.com,e@x.com");
    expect(p.get("subject")).toBe("Hi there");
    expect(p.get("body")).toBe("Line 1\nLine 2");
  });

  it("omits empty parts and encodes awkward characters", () => {
    const href = buildComposeHref({ to: ["ada+news@example.com"], cc: [], bcc: [], subject: "", body: "a&b=c?d#e" });
    expect(href.startsWith("mailto:ada%2Bnews@example.com?")).toBe(true);
    const p = new URLSearchParams(href.split("?")[1]);
    expect([...p.keys()]).toEqual(["body"]);
    expect(p.get("body")).toBe("a&b=c?d#e");
    expect(buildComposeHref({ to: ["a@x.com"], cc: [], bcc: [], subject: "", body: "" })).toBe("mailto:a@x.com");
  });
});

describe("replyDraft", () => {
  const msg = { name: "Ada", email: "ada@example.com", message: "Line one\nLine two", title: "Refund request", createdAt: "2026-09-20T10:00:00Z" };

  it("addresses the sender, prefixes the subject once, and quotes their message", () => {
    const d = replyDraft(msg);
    expect(d.to).toBe("ada@example.com");
    expect(d.subject).toBe("Re: Refund request");
    expect(d.body).toContain("Hi Ada,");
    expect(d.body).toContain("> Line one\n> Line two");
    expect(d.cc).toBe("");
    expect(d.bcc).toBe("");
  });

  it("does not stack prefixes on an already-prefixed subject", () => {
    expect(replyDraft({ ...msg, title: "Re: Re: Refund request" }).subject).toBe("Re: Refund request");
    expect(replyDraft({ ...msg, title: "Fwd: thing" }).subject).toBe("Re: thing");
  });

  it("uses the start of the message as the subject when there is no title", () => {
    expect(replyDraft({ ...msg, title: undefined }).subject).toBe("Re: Line one Line two");
  });
});

describe("forwardDraft", () => {
  const msg = { name: "Ada", email: "ada@example.com", message: "Please forward this.", title: "Refund request", createdAt: "2026-09-20T10:00:00Z" };

  it("leaves To empty and includes the original with a From / Subject header", () => {
    const d = forwardDraft(msg);
    expect(d.to).toBe("");
    expect(d.subject).toBe("Fwd: Refund request");
    expect(d.body).toContain("---------- Forwarded message ----------");
    expect(d.body).toContain("From: Ada <ada@example.com>");
    expect(d.body).toContain("Subject: Refund request");
    expect(d.body).toContain("> Please forward this.");
  });

  it("shortens a very long message, says so, and keeps the link a workable length", () => {
    const d = forwardDraft({ ...msg, message: "word ".repeat(2000) });
    expect(d.body).toContain("shortened");
    const href = buildComposeHref({ to: ["x@y.com"], cc: [], bcc: [], subject: d.subject, body: d.body });
    expect(href.length).toBeLessThan(MAX_QUOTED_CHARS * 3 + 600);
  });

  it("shows '(no subject)' in the header when there was none", () => {
    expect(forwardDraft({ ...msg, title: undefined }).body).toContain("Subject: (no subject)");
  });
});
