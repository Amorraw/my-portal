// Which earlier turns of an assistant conversation are sent with a new question.
import type { ChatTurn } from "./stream";

export interface AssistantMessage {
  role: "user" | "assistant";
  content: string;
  /** Lookups the assistant ran while answering (data mode). */
  tools?: string[];
  /** Failed or declined answers are shown but never sent back as history. */
  failed?: boolean;
}

const MAX_HISTORY_CHARS = 18000;
const MAX_HISTORY_TURNS = 18;

/**
 * The conversation the server sees: completed question/answer pairs only (a
 * failed answer drops its question too, so turns always alternate), newest kept
 * when it has to be trimmed, then the new question.
 */
export function historyFor(messages: AssistantMessage[], question: string): ChatTurn[] {
  const pairs: ChatTurn[][] = [];
  for (let i = 0; i + 1 < messages.length; i += 2) {
    const [q, a] = [messages[i], messages[i + 1]];
    if (q.role === "user" && a.role === "assistant" && !a.failed && a.content.trim()) {
      pairs.push([{ role: "user", content: q.content }, { role: "assistant", content: a.content }]);
    }
  }
  let kept = pairs.slice(-MAX_HISTORY_TURNS / 2);
  const size = (ps: ChatTurn[][]) => ps.flat().reduce((s, t) => s + t.content.length, 0) + question.length;
  while (kept.length && size(kept) > MAX_HISTORY_CHARS) kept = kept.slice(1);
  return [...kept.flat(), { role: "user", content: question }];
}
