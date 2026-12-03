// Pure helpers for the admin Contact inbox: titles, address lists, and the
// reply / forward drafts that open in the admin's own email program.
//
// Sending happens through a `mailto:` link, so it works with no SMTP set up on
// the server and the message goes out from the admin's normal mailbox. The
// trade-off is that mailto URLs have a practical length limit, so long quoted
// text is shortened (see MAX_QUOTED_CHARS).

export const TITLE_PREVIEW_CHARS = 40;
/** Keeps a mailto: URL comfortably under what browsers and mail apps accept. */
export const MAX_QUOTED_CHARS = 1200;
/** Above this many characters some mail programs start cutting a mailto: URL off. */
export const LONG_MAILTO_WARNING = 1900;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Collapse all whitespace to single spaces, cut to `max` characters, add "..." if cut. */
export function truncate(text: string | null | undefined, max: number = TITLE_PREVIEW_CHARS): string {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max).trimEnd()}...` : flat;
}

interface Titled {
  title?: string | null;
  message: string;
}

/**
 * The short title for the list: the subject the visitor typed, or — when they
 * left it blank, and for every message received before subjects existed — the
 * start of the message. Either way at most 40 characters plus "...".
 */
export function messageTitle(m: Titled, max: number = TITLE_PREVIEW_CHARS): string {
  return truncate(m.title?.trim() ? m.title : m.message, max);
}

/** The full subject line for the open message, or a placeholder if there is none. */
export function fullTitle(m: Titled): string {
  return m.title?.trim() ? m.title.replace(/\s+/g, " ").trim() : "(no subject)";
}

export interface ParsedAddresses {
  valid: string[];
  invalid: string[];
}

/** Split "a@x.com, b@y.com; c@z.com" into valid and invalid entries (duplicates removed, case-insensitively). */
export function parseAddresses(input: string): ParsedAddresses {
  const seen = new Set<string>();
  const out: ParsedAddresses = { valid: [], invalid: [] };
  for (const raw of input.split(/[,;\s]+/)) {
    const entry = raw.trim();
    if (!entry) continue;
    const key = entry.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    (EMAIL_RE.test(entry) ? out.valid : out.invalid).push(entry);
  }
  return out;
}

export interface Draft {
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  body: string;
}

const encodeAddress = (a: string) => encodeURIComponent(a).replace(/%40/g, "@");

/** A `mailto:` link with To in the path and Cc, Bcc, subject and body as parameters. */
export function buildComposeHref(d: { to: string[]; cc: string[]; bcc: string[]; subject: string; body: string }): string {
  const params: string[] = [];
  if (d.cc.length) params.push(`cc=${d.cc.map(encodeAddress).join(",")}`);
  if (d.bcc.length) params.push(`bcc=${d.bcc.map(encodeAddress).join(",")}`);
  if (d.subject) params.push(`subject=${encodeURIComponent(d.subject)}`);
  if (d.body) params.push(`body=${encodeURIComponent(d.body)}`);
  return `mailto:${d.to.map(encodeAddress).join(",")}${params.length ? `?${params.join("&")}` : ""}`;
}

function quote(message: string): { text: string; shortened: boolean } {
  const shortened = message.length > MAX_QUOTED_CHARS;
  const text = message
    .slice(0, MAX_QUOTED_CHARS)
    .split(/\r?\n/)
    .map(line => `> ${line}`)
    .join("\n");
  return { text: shortened ? `${text}\n> [...]` : text, shortened };
}

/** "Re: " / "Fwd: " once, however many times the subject was already prefixed. */
function prefixed(prefix: "Re" | "Fwd", subject: string): string {
  const base = subject.replace(/^\s*((re|fwd?)\s*:\s*)+/i, "").trim() || "your message";
  return `${prefix}: ${base}`;
}

interface Sender {
  name: string;
  email: string;
  message: string;
  title?: string | null;
  createdAt: string;
}

const dateOf = (createdAt: string) => {
  const d = new Date(createdAt);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString();
};

/** A reply to the visitor: their address in To, their message quoted underneath. */
export function replyDraft(m: Sender): Draft {
  const when = dateOf(m.createdAt);
  return {
    to: m.email,
    cc: "",
    bcc: "",
    subject: prefixed("Re", messageTitle(m, 80)),
    body: `Hi ${m.name},\n\n\n\n---\nYou wrote${when ? ` on ${when}` : ""}:\n${quote(m.message).text}`,
  };
}

/** A forward: To left empty for the admin to fill in, the original message included with a header. */
export function forwardDraft(m: Sender): Draft {
  const when = dateOf(m.createdAt);
  const q = quote(m.message);
  return {
    to: "",
    cc: "",
    bcc: "",
    subject: prefixed("Fwd", messageTitle(m, 80)),
    body:
      `\n\n---------- Forwarded message ----------\n` +
      `From: ${m.name} <${m.email}>\n` +
      (when ? `Date: ${when}\n` : "") +
      `Subject: ${fullTitle(m)}\n\n` +
      q.text +
      (q.shortened ? "\n\n[The message was shortened here. The full text is in the admin inbox.]" : ""),
  };
}
