// In-app AI assistant.
//   GET    /api/assistant/status   whether it is configured, modes, daily limit, data consent
//   POST   /api/assistant/consent  agree to "My numbers" (figures are sent to the AI service)
//   DELETE /api/assistant/consent  withdraw that agreement
//   POST   /api/assistant/chat     { mode, messages, page } -> streamed answer
// The answer streams as newline-delimited JSON events:
//   {"type":"text","text":"..."} | {"type":"reset"} | {"type":"tool","name":"..."}
//   {"type":"refusal"} | {"type":"error","message":"..."} | {"type":"done"}
// Conversations are not stored; the browser sends the whole (short) history each time.
import { Router, Request, Response, NextFunction } from "express";
import rateLimit from "express-rate-limit";
import Anthropic from "@anthropic-ai/sdk";
import { format } from "date-fns";
import { requireLogin } from "../middleware/requireLogin";
import { ASSISTANT_DAILY_LIMIT } from "../config";
import { User } from "../models/User";
import { assistantConfigured } from "../assistant/client";
import { validateChatRequest, type AssistantMode } from "../assistant/prompt";
import { runAssistant, type AssistantEvent } from "../assistant/run";
import { buildDataTools, DATA_RULES, DATA_TOOL_LABELS, type ApiGet } from "../assistant/dataTools";

const router = Router();

const MODES: AssistantMode[] = ["help", "data"];

const userId = (req: Request) => String((req.user as any)?._id);
const consentAt = (req: Request): Date | null => (req.user as any)?.assistantDataConsentAt ?? null;

// Per user, not per address: every answer costs money, and one account behind
// many addresses (or many users behind one office address) should not change that.
const dailyLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  limit: ASSISTANT_DAILY_LIMIT,
  keyGenerator: userId,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "You've reached today's limit for assistant questions. Please try again tomorrow." },
});

router.get("/status", requireLogin, (req, res) => {
  res.json({
    enabled: assistantConfigured(),
    modes: MODES,
    dailyLimit: ASSISTANT_DAILY_LIMIT,
    dataConsentAt: consentAt(req),
    // Plain-language names for the lookups, shown while the assistant checks the data.
    toolLabels: DATA_TOOL_LABELS,
  });
});

router.post("/consent", requireLogin, async (req, res, next) => {
  try {
    const at = new Date();
    await User.updateOne({ _id: userId(req) }, { $set: { assistantDataConsentAt: at } });
    res.json({ dataConsentAt: at });
  } catch (err) { next(err); }
});

router.delete("/consent", requireLogin, async (req, res, next) => {
  try {
    await User.updateOne({ _id: userId(req) }, { $set: { assistantDataConsentAt: null } });
    res.json({ dataConsentAt: null });
  } catch (err) { next(err); }
});

function friendlyError(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return "The assistant isn't set up correctly on the server. Please let the site owner know.";
  }
  if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.InternalServerError) {
    return "The assistant is busy right now. Please try again in a minute.";
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return "The assistant couldn't be reached. Check the internet connection and try again.";
  }
  return "Something went wrong while answering. Please try again.";
}

/**
 * Reads this app's own API as the signed-in user: the same server, the same
 * session cookie, GET only. The port is the one this request arrived on, which
 * is the port the app listens on (also under Render and the desktop shell).
 */
function selfApi(req: Request): ApiGet {
  const port = req.socket.localPort;
  const cookie = req.headers.cookie ?? "";
  return async path => {
    const r = await fetch(`http://127.0.0.1:${port}/api${path}`, {
      headers: { cookie, accept: "application/json" },
      signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok) throw new Error(`Lookup ${path} returned ${r.status}`);
    return r.json();
  };
}

// Checks run before the daily limiter, so a rejected request costs no quota.
function precheck(req: Request, res: Response, next: NextFunction) {
  if (!assistantConfigured()) return res.status(503).json({ message: "The assistant isn't configured on this server." });
  const parsed = validateChatRequest(req.body, MODES);
  if (!parsed.ok) return res.status(400).json({ message: parsed.message });
  if (parsed.mode === "data" && !consentAt(req)) {
    return res.status(403).json({ message: "Agree to share your figures with the assistant first." });
  }
  res.locals.chat = parsed;
  next();
}

router.post("/chat", requireLogin, precheck, dailyLimiter, async (req: Request, res: Response) => {
  const parsed = res.locals.chat as Extract<ReturnType<typeof validateChatRequest>, { ok: true }>;

  res.status(200);
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  // Stops proxies (Render's included) from holding the stream until it ends.
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  const send = (event: AssistantEvent | { type: "error"; message: string } | { type: "done" }) => {
    if (!res.writableEnded) res.write(JSON.stringify(event) + "\n");
  };

  // The user closed the panel or navigated away: stop paying for tokens nobody reads.
  const abort = new AbortController();
  res.on("close", () => abort.abort());

  const data = parsed.mode === "data";
  try {
    await runAssistant({
      mode: parsed.mode,
      turns: parsed.turns,
      page: parsed.page,
      userId: userId(req),
      ...(data ? { tools: buildDataTools(selfApi(req)), dataRules: DATA_RULES, today: format(new Date(), "yyyy-MM-dd") } : {}),
      emit: send,
      signal: abort.signal,
    });
    send({ type: "done" });
  } catch (err) {
    if (!abort.signal.aborted) {
      console.error("Assistant error:", err);
      send({ type: "error", message: friendlyError(err) });
    }
  } finally {
    res.end();
  }
});

export default router;
