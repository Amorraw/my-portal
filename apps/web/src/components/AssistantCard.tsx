// Dashboard entry point to the assistant: type a question or pick one, and the
// panel opens with the answer streaming in.
import { useState, type FormEvent, type KeyboardEvent } from "react";
import Icon from "./Icon";
import { useAssistant } from "../contexts/AssistantContext";
import "./AssistantPanel.css";

const HELP = [
  "Where should I start with this app?",
  "What does Run All Analysis do?",
  "How do I import a bank statement?",
];
const DATA = [
  "How am I doing overall this month?",
  "What did my latest analysis find?",
];

export default function AssistantCard() {
  const a = useAssistant();
  const [q, setQ] = useState("");
  if (!a.status?.enabled) return null;
  const dataOn = a.status.modes.includes("data");

  const send = () => {
    if (!q.trim() || a.busy) return;
    a.open({ question: q, mode: "help" });
    setQ("");
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    send();
  };
  // Enter asks; Shift+Enter starts a new line, as in the panel.
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  return (
    <div className="card asst-card">
      <h3><Icon name="MessageCircleQuestionMark" size={17} /> Ask the assistant</h3>
      <p>
        Questions about how the app works{dataOn ? ", or about your own numbers" : ""}. The
        <strong> Ask</strong> button in the corner opens it from any page.
      </p>
      <form onSubmit={submit}>
        <textarea rows={5} wrap="soft" value={q} onChange={e => setQ(e.target.value)} onKeyDown={onKey} maxLength={2000} placeholder="e.g. How do I track a bill?" aria-label="Ask the assistant" />
        <button type="submit" disabled={!q.trim() || a.busy}>Ask</button>
      </form>
      <div className="asst-card-chips">
        {HELP.map(s => <button key={s} disabled={a.busy} onClick={() => a.open({ question: s, mode: "help" })}>{s}</button>)}
        {dataOn && DATA.map(s => <button key={s} disabled={a.busy} onClick={() => a.open({ question: s, mode: "data" })}>{s}</button>)}
      </div>
    </div>
  );
}
