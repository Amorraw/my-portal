// Public Contact form. Three independent, self-hosted anti-spam defences, none
// of which need a third-party account or API key:
//   1. Altcha (MIT-licensed, open source) proof-of-work widget — a script that
//      skips it has no valid solution to submit.
//   2. A honeypot field, hidden from sighted users by CSS, that a script
//      reading the raw HTML fills in.
//   3. A timing check: rejects submissions faster than a person could
//      plausibly have read the form and typed a message.
// See server/src/routes/contact.ts for the matching server-side checks.
import { useEffect, useRef, useState } from "react";
import "altcha"; // registers the <altcha-widget> custom element
import { api } from "../../api";
import { payloadFromStateChange, type AltchaStateDetail } from "../../utils/altcha";
import Icon from "../../components/Icon";
import { clean, validateContactText, validateFirstName, validateLastName } from "../../utils/profile";
import "./PublicPages.css";

type Status = "idle" | "sending" | "sent" | "error";

export default function Contact() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState(""); // honeypot — a human leaves this empty
  const [challenge, setChallenge] = useState<string | null>(null);
  const [altchaPayload, setAltchaPayload] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const widgetRef = useRef<HTMLElement>(null);
  const renderedAt = useRef(Date.now());

  // Fetch a fresh proof-of-work puzzle through the app's own API wrapper
  // (consistent base URL and error handling) rather than letting the widget
  // make its own separate request.
  useEffect(() => {
    api("/contact/challenge")
      .then(data => setChallenge(JSON.stringify(data)))
      .catch(() => setError("Couldn't load the verification widget. Please refresh the page."));
  }, []);

  // The widget has no typed React event for this, so listen on the DOM node.
  useEffect(() => {
    const el = widgetRef.current;
    if (!el) return;
    const onStateChange = (e: Event) => {
      setAltchaPayload(payloadFromStateChange((e as CustomEvent<AltchaStateDetail>).detail));
    };
    el.addEventListener("statechange", onStateChange);
    return () => el.removeEventListener("statechange", onStateChange);
  }, [challenge]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    // Everything is mandatory, so the admin inbox always has a real name, a subject and
    // a message to read. (The server checks all of this again.)
    const problem =
      validateFirstName(firstName) ||
      validateLastName(lastName) ||
      validateContactText("subject", title) ||
      validateContactText("message", message);
    if (problem) {
      setError(problem);
      return;
    }

    if (!altchaPayload) {
      setError("Please complete the verification above before sending.");
      return;
    }

    setStatus("sending");
    try {
      await api("/contact", {
        method: "POST",
        body: JSON.stringify({
          firstName: clean(firstName),
          lastName: clean(lastName),
          email,
          title: clean(title),
          message: message.trim(),
          website,              // honeypot — always sent, a human always sends it empty
          renderedAt: renderedAt.current,
          altcha: altchaPayload,
        }),
      });
      setStatus("sent");
    } catch (err: any) {
      setStatus("error");
      setError(err.message || "Something went wrong sending your message. Please try again.");
    }
  };

  if (status === "sent") {
    return (
      <div className="public-page">
        <h1>Contact</h1>
        <div className="contact-sent">
          <Icon name="Check" size={28} />
          <p>Thanks — your message is in. We'll get back to you by email.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="public-page">
      <h1>Contact</h1>
      <p className="public-page-note">
        Questions, bug reports, or feature requests — this reaches a real inbox.
      </p>

      <form className="contact-form" onSubmit={handleSubmit}>
        <div className="contact-name-row">
          <label>
            <span>First name <span className="required-mark" aria-hidden="true">*</span></span>
            <input
              type="text"
              value={firstName}
              onChange={e => setFirstName(e.target.value)}
              required
              maxLength={100}
              autoComplete="given-name"
            />
          </label>
          <label>
            <span>Last name <span className="required-mark" aria-hidden="true">*</span></span>
            <input
              type="text"
              value={lastName}
              onChange={e => setLastName(e.target.value)}
              required
              minLength={2}
              maxLength={100}
              autoComplete="family-name"
              placeholder="At least 2 characters"
            />
          </label>
        </div>
        <label>
          <span>Email <span className="required-mark" aria-hidden="true">*</span></span>
          <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            required
            maxLength={320}
            autoComplete="email"
          />
        </label>
        <label>
          <span>Subject <span className="required-mark" aria-hidden="true">*</span></span>
          <input
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value)}
            required
            minLength={3}
            maxLength={150}
            autoComplete="off"
            placeholder="At least 3 characters"
          />
        </label>
        <label>
          <span>Message <span className="required-mark" aria-hidden="true">*</span></span>
          <textarea
            value={message}
            onChange={e => setMessage(e.target.value)}
            required
            minLength={3}
            maxLength={5000}
            rows={6}
            placeholder="At least 3 characters"
          />
        </label>

        {/* Honeypot: invisible to a sighted visitor, but present in the raw HTML
            a script reads. Kept out of the tab order and out of screen readers. */}
        <div className="contact-honeypot" aria-hidden="true">
          <label>
            Leave this field blank
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={e => setWebsite(e.target.value)}
            />
          </label>
        </div>

        {challenge && <altcha-widget ref={widgetRef} challenge={challenge} />}

        {error && <div className="contact-error">{error}</div>}

        <button type="submit" disabled={status === "sending" || !challenge}>
          {status === "sending" ? "Sending…" : "Send message"}
        </button>
      </form>
    </div>
  );
}
