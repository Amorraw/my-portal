// Settings section: whether the assistant may read this user's figures ("My numbers").
import { useState } from "react";
import { useAssistant } from "../contexts/AssistantContext";

export default function AssistantSettings() {
  const a = useAssistant();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!a.status?.enabled) return null;

  const since = a.status.dataConsentAt ? new Date(a.status.dataConsentAt) : null;
  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      if (since) await a.withdrawConsent();
      else await a.giveConsent();
    } catch {
      setError("That didn't save. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="settings-section">
      <h3>Assistant</h3>
      <p className="settings-intro" style={{ marginTop: 0 }}>
        The <strong>Ask</strong> assistant always answers questions about how the app works. Its
        <strong> My numbers</strong> tab can also read your figures (accounts, budgets, debts, goals,
        bills and transactions) and send the parts it needs to Anthropic, the AI service that writes the
        answer. It only reads, never changes anything.
      </p>
      <p style={{ margin: "0 0 10px" }}>
        {since
          ? <>Sharing your figures: <strong>on</strong> since {since.toLocaleDateString()}.</>
          : <>Sharing your figures: <strong>off</strong>.</>}
      </p>
      <button type="button" className={since ? "btn btn-secondary" : "btn btn-primary"} disabled={busy} onClick={toggle}>
        {busy ? "Saving…" : since ? "Stop sharing my figures" : "Allow My numbers"}
      </button>
      {error && <p className="error-msg">{error}</p>}
    </section>
  );
}
