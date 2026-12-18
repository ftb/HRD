/**
 * Which AI provider the installation uses, read from the environment (keys never go in the database or to the client).
 *
 *   AI_PROVIDER=anthropic          ANTHROPIC_API_KEY, ANTHROPIC_MODEL (default claude-sonnet-5-5), ANTHROPIC_BASE_URL (default https://api.anthropic.com)
 *   AI_PROVIDER=openai_compatible  AI_OPENAI_URL (the full chat completions address, Azure OpenAI included),
 *                                  AI_OPENAI_API_KEY, AI_OPENAI_MODEL, AI_OPENAI_AUTH=bearer|api-key (Azure: api-key)
 *
 * Without AI_PROVIDER, the provider is Anthropic when ANTHROPIC_API_KEY is set, the OpenAI-compatible one when
 * AI_OPENAI_URL is set, none otherwise. Even when configured, nothing is sent until an administrator switches the
 * feature on (setting `ai_enabled`).
 */

export const AI_ENABLED_KEY = "ai_enabled";
export type AiProvider = "anthropic" | "openai_compatible";

export type AiConfig =
  | { provider: AiProvider; configured: true; model: string; url: string; apiKey: string; auth: "bearer" | "api-key" | "x-api-key" }
  | { provider: AiProvider | null; configured: false; problem: "no_provider" | "provider_invalid" | "key_missing" | "url_missing" | "url_invalid" };

const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-5-5";

/** https everywhere; plain http only for the machine itself (local models, tests). */
export function isAllowedUrl(value: string): boolean {
  try {
    const u = new URL(value);
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  } catch {
    return false;
  }
}

export function aiConfigFromEnv(env: Record<string, string | undefined> = process.env): AiConfig {
  const wanted = env.AI_PROVIDER?.trim().toLowerCase();
  const provider: AiProvider | null =
    wanted === "anthropic" || wanted === "openai_compatible" ? wanted : wanted ? null : env.ANTHROPIC_API_KEY ? "anthropic" : env.AI_OPENAI_URL ? "openai_compatible" : null;
  if (wanted && provider === null) return { provider: null, configured: false, problem: "provider_invalid" };
  if (provider === null) return { provider: null, configured: false, problem: "no_provider" };

  if (provider === "anthropic") {
    const apiKey = env.ANTHROPIC_API_KEY?.trim();
    if (!apiKey) return { provider, configured: false, problem: "key_missing" };
    const base = (env.ANTHROPIC_BASE_URL?.trim() || "https://api.anthropic.com").replace(/\/+$/, "");
    if (!isAllowedUrl(base)) return { provider, configured: false, problem: "url_invalid" };
    return { provider, configured: true, model: env.ANTHROPIC_MODEL?.trim() || DEFAULT_ANTHROPIC_MODEL, url: `${base}/v1/messages`, apiKey, auth: "x-api-key" };
  }

  const url = env.AI_OPENAI_URL?.trim();
  if (!url) return { provider, configured: false, problem: "url_missing" };
  if (!isAllowedUrl(url)) return { provider, configured: false, problem: "url_invalid" };
  const apiKey = env.AI_OPENAI_API_KEY?.trim();
  if (!apiKey) return { provider, configured: false, problem: "key_missing" };
  const auth = env.AI_OPENAI_AUTH?.trim().toLowerCase() === "api-key" ? "api-key" : "bearer";
  return { provider, configured: true, model: env.AI_OPENAI_MODEL?.trim() || "", url, apiKey, auth };
}
