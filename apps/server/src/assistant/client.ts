// Lazily built Anthropic client for the in-app assistant.
import Anthropic from "@anthropic-ai/sdk";

let client: Anthropic | null = null;

/** True when an API key is present. Read at call time so tests and restarts see changes. */
export function assistantConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

export function getAssistantClient(): Anthropic {
  if (!client) {
    client = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
      // A chat answer that has not arrived in two minutes is not coming; the
      // browser shows an error rather than an endless spinner.
      timeout: 120_000,
      maxRetries: 2,
    });
  }
  return client;
}
