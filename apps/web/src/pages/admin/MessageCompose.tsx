// Reply / Forward composer for one contact message. It fills in To, Cc, Bcc,
// subject and body, then opens the admin's own email program (a mailto: link) —
// nothing is sent from this website, which is why it works without any SMTP
// setup on the server and the mail goes out from the admin's normal mailbox.
import { useEffect, useRef, useState } from "react";
import type { Draft } from "../../utils/inbox";
import { LONG_MAILTO_WARNING, buildComposeHref, parseAddresses } from "../../utils/inbox";

interface Props {
  mode: "reply" | "forward";
  initial: Draft;
  onClose: () => void;
}

export default function MessageCompose({ mode, initial, onClose }: Props) {
  const [to, setTo] = useState(initial.to);
  const [cc, setCc] = useState(initial.cc);
  const [bcc, setBcc] = useState(initial.bcc);
  const [showCc, setShowCc] = useState(!!initial.cc);
  const [showBcc, setShowBcc] = useState(!!initial.bcc);
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.body);
  const [error, setError] = useState("");
  const [opened, setOpened] = useState(false);

  const openInEmailApp = () => {
    setError("");
    const toList = parseAddresses(to);
    const ccList = parseAddresses(cc);
    const bccList = parseAddresses(bcc);

    const bad = [...toList.invalid, ...ccList.invalid, ...bccList.invalid];
    if (bad.length) return setError(`These don't look like email addresses: ${bad.join(", ")}`);
    if (toList.valid.length === 0) return setError("Add at least one address in To.");

    const href = buildComposeHref({ to: toList.valid, cc: ccList.valid, bcc: bccList.valid, subject, body });
    if (href.length > LONG_MAILTO_WARNING) {
      // Still opens, but say so: some mail programs silently cut a very long link.
      setError("This message is long, so your email program may cut it off. Check it before sending.");
    }
    // Hand over to the email program by clicking a temporary link (same effect as
    // following a mailto: link, and leaves the current page untouched).
    const link = document.createElement("a");
    link.href = href;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setOpened(true);
  };

  // Opening Reply / Forward brings the panel into view, whatever the message length.
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { panel.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" }); }, []);

  return (
    <div className="admin-compose" ref={panel} role="group" aria-label={mode === "reply" ? "Reply" : "Forward"}>
      <h3>{mode === "reply" ? "Reply" : "Forward"}</h3>

      <div className="admin-compose-row">
        <label htmlFor={`to-${mode}`}>To</label>
        <input
          id={`to-${mode}`}
          value={to}
          onChange={e => setTo(e.target.value)}
          placeholder={mode === "forward" ? "Type one or more addresses, separated by commas" : ""}
          autoComplete="off"
        />
        <span className="admin-compose-toggles">
          {!showCc && <button type="button" className="link-button" onClick={() => setShowCc(true)}>Cc</button>}
          {!showBcc && <button type="button" className="link-button" onClick={() => setShowBcc(true)}>Bcc</button>}
        </span>
      </div>

      {showCc && (
        <div className="admin-compose-row">
          <label htmlFor={`cc-${mode}`}>Cc</label>
          <input id={`cc-${mode}`} value={cc} onChange={e => setCc(e.target.value)} placeholder="Copy to (comma-separated)" autoComplete="off" />
        </div>
      )}
      {showBcc && (
        <div className="admin-compose-row">
          <label htmlFor={`bcc-${mode}`}>Bcc</label>
          <input id={`bcc-${mode}`} value={bcc} onChange={e => setBcc(e.target.value)} placeholder="Hidden copy to (comma-separated)" autoComplete="off" />
        </div>
      )}

      <div className="admin-compose-row">
        <label htmlFor={`subject-${mode}`}>Subject</label>
        <input id={`subject-${mode}`} value={subject} onChange={e => setSubject(e.target.value)} />
      </div>

      <textarea
        aria-label="Message"
        className="admin-compose-body"
        value={body}
        onChange={e => setBody(e.target.value)}
        rows={10}
      />

      {error && <div className="contact-error">{error}</div>}
      {opened && !error && (
        <p className="admin-modal-note">
          Your email program should have opened with this filled in. If nothing happened, check that a default
          email program is set on this computer.
        </p>
      )}

      <div className="admin-compose-actions">
        <button className="btn-primary" onClick={openInEmailApp}>Open in my email app</button>
        <button className="btn-secondary" onClick={onClose}>Close</button>
        <span className="admin-modal-note">Nothing is sent from this website. Your own email program sends it.</span>
      </div>
    </div>
  );
}
