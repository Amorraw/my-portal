// Talks to /api/assistant. Answers arrive as newline-delimited JSON events
// (see server/src/routes/assistant.ts), read as they stream in.
const API_URL = import.meta.env.VITE_API_URL || "/api";

export type AssistantMode = "help" | "data";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export type StreamEvent =
  | { type: "text"; text: string }
  | { type: "reset" }
  | { type: "tool"; name: string }
  | { type: "refusal" }
  | { type: "error"; message: string }
  | { type: "done" };

export interface AssistantStatus {
  enabled: boolean;
  modes: AssistantMode[];
  dailyLimit: number;
  /** Data mode only: when the user agreed to share their figures with the AI service. */
  dataConsentAt?: string | null;
  /** Plain-language names for the data lookups, keyed by tool name. */
  toolLabels?: Record<string, string>;
}

/** Splits a growing NDJSON buffer into complete events plus the unfinished tail. */
export function splitEvents(buffer: string): { events: StreamEvent[]; rest: string } {
  const lines = buffer.split("\n");
  const rest = lines.pop() ?? "";
  const events: StreamEvent[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      events.push(JSON.parse(line));
    } catch {
      // A malformed line is skipped rather than ending the whole answer.
    }
  }
  return { events, rest };
}

export async function streamChat(
  body: { mode: AssistantMode; messages: ChatTurn[]; page: string },
  onEvent: (e: StreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/assistant/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (signal.aborted) return;
    onEvent({ type: "error", message: "The assistant couldn't be reached. Check your internet connection." });
    return;
  }
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    onEvent({ type: "error", message: data.message || `The assistant is unavailable (error ${res.status}).` });
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const { events, rest } = splitEvents(buffer);
      buffer = rest;
      events.forEach(onEvent);
    }
    splitEvents(buffer + "\n").events.forEach(onEvent);
  } catch {
    if (!signal.aborted) onEvent({ type: "error", message: "The answer was interrupted. Please try again." });
  }
}
