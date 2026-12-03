// Floating "Ask" button and the assistant panel it opens, on every signed-in page.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import Icon from "./Icon";
import { useAssistant, type AssistantMessage } from "../contexts/AssistantContext";
import { parseMarkdown, type Inline } from "../assistant/markdown";
import { ALL_LINKED_ITEMS } from "../nav/stages";
import "./AssistantPanel.css";

function Inlines({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) =>
        p.kind === "bold" ? <strong key={i}>{p.text}</strong>
        : p.kind === "link" ? <Link key={i} to={p.to}>{p.text}</Link>
        : <span key={i}>{p.text}</span>,
      )}
    </>
  );
}

export function AssistantAnswer({ text }: { text: string }) {
  return (
    <>
      {parseMarkdown(text).map((b, i) =>
        b.kind === "p" ? <p key={i}><Inlines parts={b.inlines} /></p>
        : b.kind === "ul" ? <ul key={i}>{b.items.map((it, j) => <li key={j}><Inlines parts={it} /></li>)}</ul>
        : <ol key={i}>{b.items.map((it, j) => <li key={j}><Inlines parts={it} /></li>)}</ol>,
      )}
    </>
  );
}

function pageLabel(pathname: string): string | null {
  return ALL_LINKED_ITEMS.find(i => i.to === pathname)?.label ?? (pathname === "/" ? "Dashboard" : null);
}

export function helpSuggestions(pathname: string): string[] {
  const label = pageLabel(pathname);
  return [
    ...(label ? [`What can I do on the ${label} page?`] : []),
    "Where should I start with this app?",
    "How do I import a bank statement?",
    "How do I set up a budget?",
  ].slice(0, 4);
}

const DATA_SUGGESTIONS = [
  "How am I doing overall this month?",
  "Where is most of my money going?",
  "Which debt should I pay off first?",
  "Am I on track for my goals?",
];

function Message({ m, streaming, label }: { m: AssistantMessage; streaming: boolean; label: (tool: string) => string }) {
  if (m.role === "user") return <div className="asst-msg asst-user">{m.content}</div>;
  return (
    <div className={`asst-msg asst-bot${m.failed ? " asst-failed" : ""}`}>
      {m.tools?.length ? (
        <div className="asst-tools">{[...new Set(m.tools)].map(t => <span key={t}>{label(t)}</span>)}</div>
      ) : null}
      {m.content ? <AssistantAnswer text={m.content} /> : streaming ? <span className="asst-typing" aria-label="Thinking"><i /><i /><i /></span> : null}
    </div>
  );
}

function ConsentNotice() {
  const a = useAssistant();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const agree = async () => {
    setSaving(true);
    setError(null);
    try {
      await a.giveConsent();
    } catch {
      setError("That didn't save. Please try again.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="asst-consent">
      <p><strong>Before the assistant reads your numbers</strong></p>
      <p>To answer questions about your finances, the assistant looks up the figures it needs and sends them to Anthropic, the AI service that writes the answer. That can include:</p>
      <ul>
        <li>account names, balances and totals</li>
        <li>budgets, debts, goals, bills and subscriptions</li>
        <li>transaction dates, descriptions, categories and amounts</li>
      </ul>
      <p>It only reads; it never changes your data. Your password and bank logins are never sent. You can withdraw this any time in <Link to="/settings">Settings</Link>.</p>
      {a.pendingQuestion && <p>Your question will be answered as soon as you agree: <em>{a.pendingQuestion}</em></p>}
      {error && <p className="asst-failed">{error}</p>}
      <div className="asst-consent-actions">
        <button onClick={agree} className="btn btn-primary" disabled={saving}>{saving ? "Saving…" : "I agree"}</button>
        <button onClick={() => a.setMode("help")} className="btn btn-secondary" disabled={saving}>Not now</button>
      </div>
    </div>
  );
}

export default function AssistantPanel() {
  const a = useAssistant();
  const location = useLocation();
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (a.isOpen) inputRef.current?.focus(); }, [a.isOpen, a.mode]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ block: "end" }); }, [a.messages]);

  if (!a.isOpen) {
    return (
      <button className="asst-launcher" onClick={() => a.open()} aria-label="Open the assistant">
        <Icon name="MessageCircleQuestionMark" size={18} /> Ask
      </button>
    );
  }

  const send = () => {
    if (!draft.trim() || a.busy) return;
    a.ask(draft);
    setDraft("");
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
    if (e.key === "Escape") a.close();
  };

  const enabled = a.status?.enabled;
  const dataAvailable = !!a.status?.modes.includes("data");
  const suggestions = a.mode === "help" ? helpSuggestions(location.pathname) : DATA_SUGGESTIONS;

  return (
    <section className="asst-panel" role="dialog" aria-modal="false" aria-label="Assistant">
      <header className="asst-head">
        <div className="asst-tabs" role="tablist">
          <button role="tab" aria-selected={a.mode === "help"} className={a.mode === "help" ? "on" : ""} onClick={() => a.setMode("help")} disabled={a.busy}>How do I…</button>
          {dataAvailable && (
            <button role="tab" aria-selected={a.mode === "data"} className={a.mode === "data" ? "on" : ""} onClick={() => a.setMode("data")} disabled={a.busy}>My numbers</button>
          )}
        </div>
        <div className="asst-actions">
          <button onClick={a.reset} disabled={a.busy || !a.messages.length} title="New conversation" aria-label="New conversation"><Icon name="RotateCcw" size={15} /></button>
          <button onClick={a.close} title="Close" aria-label="Close the assistant"><Icon name="X" size={16} /></button>
        </div>
      </header>

      <div className="asst-body" aria-live="polite">
        {a.status && !enabled ? (
          <div className="asst-empty">
            <p><strong>The assistant isn't set up on this server yet.</strong></p>
            <p>It needs an AI service key. Everything else in the app works without it.</p>
          </div>
        ) : a.needsConsent ? (
          <ConsentNotice />
        ) : a.messages.length === 0 ? (
          <div className="asst-empty">
            <p>
              {a.mode === "help"
                ? "Ask how to do something in the app, what a page or feature is for, or where to find it."
                : "Ask about your own accounts, spending, budgets, debts and goals."}
            </p>
            <div className="asst-suggest">
              {suggestions.map(s => <button key={s} onClick={() => a.ask(s)} disabled={!enabled}>{s}</button>)}
            </div>
          </div>
        ) : (
          a.messages.map((m, i) => <Message key={i} m={m} label={a.toolLabel} streaming={a.busy && i === a.messages.length - 1} />)
        )}
        <div ref={bottomRef} />
      </div>

      <footer className="asst-foot">
        <div className="asst-input">
          <textarea
            ref={inputRef}
            rows={2}
            maxLength={2000}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={onKey}
            placeholder={a.mode === "help" ? "e.g. How do I add a credit card?" : "e.g. Why did my spending go up?"}
            disabled={!enabled || a.needsConsent}
            aria-label="Your question"
          />
          {a.busy
            ? <button onClick={a.stop} className="asst-send" aria-label="Stop answering"><Icon name="Pause" size={16} /></button>
            : <button onClick={send} className="asst-send" disabled={!enabled || !draft.trim()} aria-label="Send"><Icon name="SendHorizontal" size={16} /></button>}
        </div>
        <p className="asst-note">AI answers can be wrong. General education, not financial advice.</p>
      </footer>
    </section>
  );
}
