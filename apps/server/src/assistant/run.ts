// Runs one assistant answer: streams Claude's text to the caller and, in data
// mode, executes the read-only lookup tools Claude asks for between turns.
import Anthropic from "@anthropic-ai/sdk";
import { getAssistantClient } from "./client";
import { ASSISTANT_MODEL } from "../config";
import { systemPrompt, withPageContext, type AssistantMode, type ChatTurn } from "./prompt";

type MessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type ToolResult = Anthropic.Beta.Messages.BetaToolResultBlockParam;

/** A read-only lookup the model may call. `run` gets only validated input and the signed-in user's id. */
export interface AssistantTool {
  definition: Anthropic.Beta.Messages.BetaTool;
  /** Returns an error string for bad input, or null when the input is usable. */
  validate: (input: unknown) => string | null;
  run: (input: any, ctx: { userId: string }) => Promise<unknown>;
}

export type AssistantEvent =
  | { type: "text"; text: string }
  /** The model declined and a fallback model is answering instead: discard text shown so far. */
  | { type: "reset" }
  /** A lookup started (data mode), so the UI can say what it is checking. */
  | { type: "tool"; name: string }
  | { type: "refusal" };

export interface RunOptions {
  mode: AssistantMode;
  turns: ChatTurn[];
  page: string | null;
  userId: string;
  tools?: AssistantTool[];
  dataRules?: string;
  /** YYYY-MM-DD in the server's time zone; data mode only. */
  today?: string;
  emit: (event: AssistantEvent) => void;
  signal?: AbortSignal;
}

/** Hard stop on lookups per answer, so a confused turn cannot loop up a bill. */
const MAX_TOOL_ROUNDS = 6;

export async function runAssistant(opts: RunOptions): Promise<void> {
  const client = getAssistantClient();
  const tools = opts.tools ?? [];
  const byName = new Map(tools.map(t => [t.definition.name, t]));
  const messages: MessageParam[] = withPageContext(opts.turns, opts.page, opts.today).map(t => ({ role: t.role, content: t.content }));

  for (let round = 0; ; round++) {
    const stream = client.beta.messages.stream(
      {
        model: ASSISTANT_MODEL,
        max_tokens: 16000,
        // Chat answers: app help is a lookup, so low effort is enough; reading
        // someone's numbers takes a little more care.
        output_config: { effort: opts.mode === "help" ? "low" : "medium" },
        system: systemPrompt(opts.mode, opts.dataRules),
        messages,
        ...(tools.length ? { tools: tools.map(t => ({ ...t.definition, eager_input_streaming: true })) } : {}),
        // If a safety classifier declines, the API retries on a fallback model
        // inside the same call instead of returning nothing.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      },
      { signal: opts.signal },
    );

    for await (const event of stream) {
      if (event.type === "content_block_start" && (event.content_block as { type: string }).type === "fallback") {
        opts.emit({ type: "reset" });
      } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        opts.emit({ type: "text", text: event.delta.text });
      }
    }
    const message = await stream.finalMessage();

    if (message.stop_reason === "refusal") {
      opts.emit({ type: "refusal" });
      return;
    }
    if (message.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: message.content });
      continue;
    }

    const toolUses = message.content.filter(
      (b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === "tool_use",
    );
    if (toolUses.length === 0) return;
    // A tool input cut off at max_tokens can still look valid, so never run it.
    if (message.stop_reason === "max_tokens") throw new Error("Assistant answer was cut off.");
    if (round >= MAX_TOOL_ROUNDS) {
      opts.emit({ type: "text", text: "\n\nI had to stop looking things up before finishing. Try a narrower question." });
      return;
    }

    messages.push({ role: "assistant", content: message.content });
    const results: ToolResult[] = await Promise.all(
      toolUses.map(async (use): Promise<ToolResult> => {
        const tool = byName.get(use.name);
        if (!tool) return { type: "tool_result", tool_use_id: use.id, is_error: true, content: `Unknown tool ${use.name}` };
        const problem = tool.validate(use.input);
        if (problem) return { type: "tool_result", tool_use_id: use.id, is_error: true, content: problem };
        opts.emit({ type: "tool", name: use.name });
        try {
          const data = await tool.run(use.input, { userId: opts.userId });
          return { type: "tool_result", tool_use_id: use.id, content: JSON.stringify(data) };
        } catch (err) {
          console.error(`Assistant tool ${use.name} failed:`, err);
          return { type: "tool_result", tool_use_id: use.id, is_error: true, content: "This lookup failed on the server." };
        }
      }),
    );
    messages.push({ role: "user", content: results });
  }
}
