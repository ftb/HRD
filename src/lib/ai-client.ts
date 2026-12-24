// The request to the AI provider (Anthropic or an OpenAI-compatible one) that writes the summaries: build it, send it
// with a time limit, and read the text out of the answer. It never logs or returns the key or the provider's answer.
// Used by /api/ai/summaries (see ai-prompts.ts for the text sent and ai-config.ts for the settings).
import type { AiConfig } from "@/lib/ai-config";

/** Why a request to the provider did not give a text. The message never carries the key or the provider's answer. */
export class AiError extends Error {
  constructor(public code: "not_configured" | "provider_error" | "timeout" | "empty_answer", message: string, public status?: number) {
    super(message);
  }
}

/** Longest answer asked of the provider (`max_tokens`). */
export const MAX_OUTPUT_TOKENS = 700;
/** How long to wait for the provider before giving up with a `timeout` AiError, in milliseconds. */
export const REQUEST_TIMEOUT_MS = 45_000;

/** The two texts of a request: the instructions (`system`) and the data to work on (`user`). */
export interface Prompt {
  system: string;
  user: string;
}

// The shape of `fetch`, so the tests can pass a stand-in.
type Fetch = typeof fetch;

/** The request the provider gets (exported for the tests). */
export function buildRequest(config: Extract<AiConfig, { configured: true }>, prompt: Prompt): { url: string; init: RequestInit } {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (config.auth === "x-api-key") {
    headers["x-api-key"] = config.apiKey;
    headers["anthropic-version"] = "2023-06-01";
  } else if (config.auth === "api-key") headers["api-key"] = config.apiKey;
  else headers.Authorization = `Bearer ${config.apiKey}`;

  const body =
    config.provider === "anthropic"
      ? { model: config.model, max_tokens: MAX_OUTPUT_TOKENS, system: prompt.system, messages: [{ role: "user", content: prompt.user }] }
      : {
          ...(config.model ? { model: config.model } : {}),
          max_tokens: MAX_OUTPUT_TOKENS,
          messages: [
            { role: "system", content: prompt.system },
            { role: "user", content: prompt.user },
          ],
        };
  return { url: config.url, init: { method: "POST", headers, body: JSON.stringify(body) } };
}

/** The text in the provider's answer, or null. */
export function textFromAnswer(provider: AiConfig["provider"], answer: unknown): string | null {
  const a = answer as {
    content?: { type?: string; text?: string }[];
    choices?: { message?: { content?: unknown } }[];
  };
  if (provider === "anthropic") {
    const text = (a?.content ?? []).filter((b) => b?.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n");
    return text.trim() || null;
  }
  const content = a?.choices?.[0]?.message?.content;
  return typeof content === "string" && content.trim() ? content.trim() : null;
}

/** Asks the provider for a text. Throws AiError. */
export async function generateText(config: AiConfig, prompt: Prompt, fetchImpl: Fetch = fetch): Promise<string> {
  if (!config.configured) throw new AiError("not_configured", "The AI provider is not configured");
  const { url, init } = buildRequest(config, prompt);
  let res: Response;
  try {
    res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new AiError(timedOut ? "timeout" : "provider_error", timedOut ? "The AI provider did not answer in time" : "The AI provider could not be reached");
  }
  if (!res.ok) throw new AiError("provider_error", `The AI provider answered ${res.status}`, res.status);
  const text = textFromAnswer(config.provider, await res.json().catch(() => null));
  if (!text) throw new AiError("empty_answer", "The AI provider gave no text");
  return text;
}
