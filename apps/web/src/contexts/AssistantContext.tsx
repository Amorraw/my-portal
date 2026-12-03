// State for the in-app assistant, shared by the floating panel and the
// Dashboard card. Conversations live only in memory: closing the tab forgets them.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { api } from "../api";
import { streamChat, type AssistantMode, type AssistantStatus } from "../assistant/stream";
import { historyFor, type AssistantMessage } from "../assistant/history";

export type { AssistantMessage };

interface AssistantApi {
  isOpen: boolean;
  mode: AssistantMode;
  status: AssistantStatus | null;
  messages: AssistantMessage[];
  busy: boolean;
  open: (opts?: { question?: string; mode?: AssistantMode }) => void;
  close: () => void;
  setMode: (mode: AssistantMode) => void;
  ask: (question: string) => void;
  stop: () => void;
  reset: () => void;
  refreshStatus: () => Promise<void>;
  /** Data mode only: the user has not yet agreed to share figures with the AI service. */
  needsConsent: boolean;
  /** A question asked before consent was given; asked as soon as it is. */
  pendingQuestion: string | null;
  giveConsent: () => Promise<void>;
  withdrawConsent: () => Promise<void>;
  toolLabel: (name: string) => string;
}

const AssistantContext = createContext<AssistantApi | null>(null);

export function AssistantProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();
  const [isOpen, setOpen] = useState(false);
  const [mode, setModeState] = useState<AssistantMode>("help");
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [byMode, setByMode] = useState<Record<AssistantMode, AssistantMessage[]>>({ help: [], data: [] });
  const [busy, setBusy] = useState(false);
  const [pendingQuestion, setPending] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      setStatus(await api("/assistant/status"));
    } catch {
      setStatus({ enabled: false, modes: [], dailyLimit: 0 });
    }
  }, []);

  // Signed out: forget everything, including any half-streamed answer.
  useEffect(() => {
    if (user) {
      void refreshStatus();
    } else {
      abortRef.current?.abort();
      setByMode({ help: [], data: [] });
      setPending(null);
      setStatus(null);
      setOpen(false);
    }
  }, [user, refreshStatus]);

  const updateLast = (m: AssistantMode, fn: (msg: AssistantMessage) => AssistantMessage) =>
    setByMode(prev => {
      const list = prev[m].slice();
      list[list.length - 1] = fn(list[list.length - 1]);
      return { ...prev, [m]: list };
    });

  const askIn = useCallback((m: AssistantMode, question: string, consentJustGiven = false) => {
    const q = question.trim();
    if (!q || busy) return;
    if (m === "data" && !status?.dataConsentAt && !consentJustGiven) {
      setPending(q);
      return;
    }
    const history = historyFor(byMode[m], q);
    setByMode(prev => ({ ...prev, [m]: [...prev[m], { role: "user", content: q }, { role: "assistant", content: "" }] }));
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;

    void streamChat({ mode: m, messages: history, page: location.pathname }, event => {
      switch (event.type) {
        case "text":
          updateLast(m, msg => ({ ...msg, content: msg.content + event.text }));
          break;
        case "reset":
          updateLast(m, msg => ({ ...msg, content: "" }));
          break;
        case "tool":
          updateLast(m, msg => ({ ...msg, tools: [...(msg.tools ?? []), event.name] }));
          break;
        case "refusal":
          updateLast(m, msg => ({ ...msg, failed: true, content: "Sorry, I can't help with that question. Try asking it another way." }));
          break;
        case "error":
          updateLast(m, msg => ({ ...msg, failed: true, content: event.message }));
          break;
      }
    }, controller.signal).finally(() => {
      // Stopped before any text arrived: mark it so it is not sent as history.
      updateLast(m, msg => (msg.content.trim() ? msg : { ...msg, failed: true, content: "Stopped." }));
      if (abortRef.current === controller) abortRef.current = null;
      setBusy(false);
    });
  }, [busy, byMode, location.pathname, status?.dataConsentAt]);

  const giveConsent = async () => {
    const { dataConsentAt } = await api("/assistant/consent", { method: "POST" });
    setStatus(s => (s ? { ...s, dataConsentAt } : s));
    if (pendingQuestion) {
      setPending(null);
      askIn("data", pendingQuestion, true);
    }
  };

  const withdrawConsent = async () => {
    abortRef.current?.abort();
    await api("/assistant/consent", { method: "DELETE" });
    setStatus(s => (s ? { ...s, dataConsentAt: null } : s));
    setByMode(prev => ({ ...prev, data: [] }));
    setPending(null);
  };

  const value: AssistantApi = {
    isOpen,
    mode,
    status,
    messages: byMode[mode],
    busy,
    open: opts => {
      const m = opts?.mode ?? mode;
      setModeState(m);
      setOpen(true);
      if (opts?.question) askIn(m, opts.question);
    },
    close: () => setOpen(false),
    setMode: m => { if (!busy) setModeState(m); },
    ask: q => askIn(mode, q),
    stop: () => abortRef.current?.abort(),
    reset: () => { if (!busy) setByMode(prev => ({ ...prev, [mode]: [] })); },
    refreshStatus,
    needsConsent: mode === "data" && !!status?.enabled && !status?.dataConsentAt,
    pendingQuestion,
    giveConsent,
    withdrawConsent,
    toolLabel: name => status?.toolLabels?.[name] ?? "Checking your data",
  };

  return <AssistantContext.Provider value={value}>{children}</AssistantContext.Provider>;
}

export function useAssistant(): AssistantApi {
  const ctx = useContext(AssistantContext);
  if (!ctx) throw new Error("useAssistant must be used inside AssistantProvider");
  return ctx;
}
