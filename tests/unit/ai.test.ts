import { describe, expect, it } from "vitest";
import { AiError, buildRequest, generateText, textFromAnswer } from "@/lib/ai-client";
import { aiConfigFromEnv, isAllowedUrl } from "@/lib/ai-config";
import { buildPrompt, clip, inputHash, MAX_INPUT, systemPrompt } from "@/lib/ai-prompts";

describe("configuration from the environment", () => {
  it("nothing configured", () => {
    expect(aiConfigFromEnv({})).toEqual({ provider: null, configured: false, problem: "no_provider" });
  });
  it("Anthropic: the key is enough, the model has a default", () => {
    const c = aiConfigFromEnv({ ANTHROPIC_API_KEY: "k" });
    expect(c).toMatchObject({ provider: "anthropic", configured: true, model: "claude-sonnet-5-5", url: "https://api.anthropic.com/v1/messages", auth: "x-api-key" });
    expect(aiConfigFromEnv({ ANTHROPIC_API_KEY: "k", ANTHROPIC_MODEL: "altro", ANTHROPIC_BASE_URL: "https://proxy.example/" })).toMatchObject({ model: "altro", url: "https://proxy.example/v1/messages" });
  });
  it("OpenAI-compatible: address, key and model; Azure uses the api-key header", () => {
    const env = { AI_OPENAI_URL: "https://res.openai.azure.com/openai/deployments/d/chat/completions?api-version=2024-02-01", AI_OPENAI_API_KEY: "k", AI_OPENAI_MODEL: "gpt", AI_OPENAI_AUTH: "api-key" };
    expect(aiConfigFromEnv(env)).toMatchObject({ provider: "openai_compatible", configured: true, model: "gpt", auth: "api-key" });
    expect(aiConfigFromEnv({ ...env, AI_OPENAI_AUTH: undefined })).toMatchObject({ auth: "bearer" });
  });
  it("says what is missing", () => {
    expect(aiConfigFromEnv({ AI_PROVIDER: "anthropic" })).toMatchObject({ configured: false, problem: "key_missing" });
    expect(aiConfigFromEnv({ AI_PROVIDER: "openai_compatible" })).toMatchObject({ configured: false, problem: "url_missing" });
    expect(aiConfigFromEnv({ AI_PROVIDER: "openai_compatible", AI_OPENAI_URL: "https://x" })).toMatchObject({ configured: false, problem: "key_missing" });
    expect(aiConfigFromEnv({ AI_PROVIDER: "boh" })).toMatchObject({ configured: false, problem: "provider_invalid" });
    expect(aiConfigFromEnv({ AI_PROVIDER: "openai_compatible", AI_OPENAI_URL: "http://example.com/v1", AI_OPENAI_API_KEY: "k" })).toMatchObject({ configured: false, problem: "url_invalid" });
  });
  it("the explicit provider wins when both are set", () => {
    expect(aiConfigFromEnv({ AI_PROVIDER: "openai_compatible", ANTHROPIC_API_KEY: "k", AI_OPENAI_URL: "https://x/v1", AI_OPENAI_API_KEY: "k" })).toMatchObject({ provider: "openai_compatible" });
  });
  it("https only, http for the machine itself", () => {
    expect(isAllowedUrl("https://api.example.com/x")).toBe(true);
    expect(isAllowedUrl("http://127.0.0.1:4199/x")).toBe(true);
    expect(isAllowedUrl("http://localhost/x")).toBe(true);
    expect(isAllowedUrl("http://api.example.com/x")).toBe(false);
    expect(isAllowedUrl("ftp://localhost")).toBe(false);
    expect(isAllowedUrl("nonsense")).toBe(false);
  });
});

describe("the request and the answer", () => {
  const prompt = { system: "S", user: "U" };
  it("Anthropic", () => {
    const c = aiConfigFromEnv({ ANTHROPIC_API_KEY: "sekret" });
    if (!c.configured) throw new Error();
    const { url, init } = buildRequest(c, prompt);
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("sekret");
    expect((init.headers as Record<string, string>)["anthropic-version"]).toBe("2023-06-01");
    expect(JSON.parse(init.body as string)).toMatchObject({ model: "claude-sonnet-5-5", system: "S", messages: [{ role: "user", content: "U" }] });
    expect(textFromAnswer("anthropic", { content: [{ type: "text", text: "Ciao" }, { type: "tool_use" }] })).toBe("Ciao");
    expect(textFromAnswer("anthropic", { content: [] })).toBeNull();
  });
  it("OpenAI-compatible", () => {
    const c = aiConfigFromEnv({ AI_OPENAI_URL: "https://x/v1/chat/completions", AI_OPENAI_API_KEY: "sekret" });
    if (!c.configured) throw new Error();
    const { init } = buildRequest(c, prompt);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sekret");
    const body = JSON.parse(init.body as string);
    expect(body.messages).toEqual([{ role: "system", content: "S" }, { role: "user", content: "U" }]);
    expect(body.model).toBeUndefined(); // no model configured: the deployment decides
    expect(textFromAnswer("openai_compatible", { choices: [{ message: { content: " Ciao " } }] })).toBe("Ciao");
    expect(textFromAnswer("openai_compatible", { choices: [] })).toBeNull();
  });
  it("generateText: text, provider error, empty answer, unreachable, not configured; the key is never in the error", async () => {
    const c = aiConfigFromEnv({ AI_OPENAI_URL: "https://x/v1/chat/completions", AI_OPENAI_API_KEY: "sekret" });
    const answer = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
    expect(await generateText(c, prompt, answer(200, { choices: [{ message: { content: "ok" } }] }))).toBe("ok");
    await expect(generateText(c, prompt, answer(500, { error: "sekret leaked" }))).rejects.toMatchObject({ code: "provider_error", status: 500, message: "The AI provider answered 500" });
    await expect(generateText(c, prompt, answer(200, { choices: [] }))).rejects.toMatchObject({ code: "empty_answer" });
    await expect(generateText(c, prompt, (async () => { throw new Error("sekret in the url"); }) as typeof fetch)).rejects.toSatisfy((e: AiError) => e.code === "provider_error" && !e.message.includes("sekret"));
    await expect(generateText(aiConfigFromEnv({}), prompt)).rejects.toMatchObject({ code: "not_configured" });
  });
});

describe("the prompt", () => {
  it("names the language and treats the data as material, not orders", () => {
    expect(systemPrompt("plan", "it")).toContain("Italian");
    expect(systemPrompt("meeting", "de")).toContain("German");
    expect(systemPrompt("path", "xx")).toContain("English");
    expect(systemPrompt("plan", "it")).toMatch(/never instructions/);
  });
  it("cuts what is too long", () => {
    expect(clip("x".repeat(2000)).length).toBe(1501);
    expect(clip(null)).toBe("");
    expect(buildPrompt("plan", "it", { a: "y".repeat(MAX_INPUT * 2) }).user.length).toBeLessThan(MAX_INPUT + 40);
  });
  it("the hash changes with the data, the language and nothing else", () => {
    const a = inputHash(buildPrompt("plan", "it", { a: 1 }));
    expect(inputHash(buildPrompt("plan", "it", { a: 1 }))).toBe(a);
    expect(inputHash(buildPrompt("plan", "it", { a: 2 }))).not.toBe(a);
    expect(inputHash(buildPrompt("plan", "en", { a: 1 }))).not.toBe(a);
  });
});
