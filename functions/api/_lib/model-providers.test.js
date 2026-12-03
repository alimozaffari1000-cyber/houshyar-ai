import test from "node:test";
import assert from "node:assert/strict";
import { listAvailableProviders, resolveProvider, requestModel } from "./model-providers.js";

test("self-hosted provider is hidden until a base URL is configured", () => {
  assert.equal(listAvailableProviders({}).find(item => item.id === "houshyar_local").available, false);
  assert.equal(listAvailableProviders({ HOUSHYAR_MODEL_BASE_URL: "https://llm.example.com" }).find(item => item.id === "houshyar_local").available, true);
});

test("auto routing prefers the configured Houshyar-hosted model", () => {
  const selected = resolveProvider({ HOUSHYAR_MODEL_BASE_URL: "https://llm.example.com" }, "auto", "balanced");
  assert.equal(selected.provider, "houshyar_local");
  assert.equal(selected.model, "houshyar-local");
});

test("self-hosted adapter uses OpenAI-compatible HTTPS endpoint and parses reply", async () => {
  const originalFetch = globalThis.fetch;
  let observed;
  globalThis.fetch = async (url, options) => {
    observed = { url, options };
    return new Response(JSON.stringify({
      model: "qwen2.5:7b",
      choices: [{ message: { content: "سلام، من هوش‌یار هستم." } }],
      usage: { prompt_tokens: 10, completion_tokens: 8, total_tokens: 18 }
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const result = await requestModel({
      provider: "houshyar_local",
      env: {
        HOUSHYAR_MODEL_BASE_URL: "https://llm.example.com",
        HOUSHYAR_MODEL_API_KEY: "test-secret",
        HOUSHYAR_MODEL: "qwen2.5:7b"
      },
      messages: [{ role: "user", content: "سلام" }]
    });
    assert.equal(observed.url, "https://llm.example.com/v1/chat/completions");
    assert.equal(observed.options.headers.Authorization, "Bearer test-secret");
    assert.equal(result.reply, "سلام، من هوش‌یار هستم.");
    assert.equal(result.model, "qwen2.5:7b");
    assert.equal(result.usage.totalTokens, 18);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("self-hosted adapter rejects non-HTTPS endpoints", async () => {
  await assert.rejects(
    requestModel({
      provider: "houshyar_local",
      env: { HOUSHYAR_MODEL_BASE_URL: "http://llm.example.com" },
      messages: [{ role: "user", content: "test" }]
    }),
    /invalid_local_model_url/
  );
});

test("automatic routing selects the configured default only when it is available", () => {
  const env = {
    AI_DEFAULT_PROVIDER: "google",
    GEMINI_API_KEY: "configured-google",
    GROQ_API_KEY: "configured-groq"
  };
  assert.equal(resolveProvider(env, "auto", "balanced").provider, "google");
});

test("automatic routing falls back safely when the configured default is unavailable", () => {
  const env = {
    AI_DEFAULT_PROVIDER: "anthropic",
    GROQ_API_KEY: "configured-groq"
  };
  assert.equal(resolveProvider(env, "auto", "balanced").provider, "groq");
});

test("deep mode prefers Anthropic, then DeepSeek, when configured", () => {
  assert.equal(resolveProvider({
    GROQ_API_KEY: "configured-groq",
    CLAUDE_API_KEY: "configured-claude",
    DEEPSEEK_API_KEY: "configured-deepseek"
  }, "auto", "deep").provider, "anthropic");
  assert.equal(resolveProvider({
    GROQ_API_KEY: "configured-groq",
    DEEPSEEK_API_KEY: "configured-deepseek"
  }, "auto", "deep").provider, "deepseek");
});

test("explicit provider selection never silently switches to another provider", () => {
  const result = resolveProvider({ GROQ_API_KEY: "configured-groq" }, "anthropic", "balanced");
  assert.deepEqual(result, { error: "PROVIDER_NOT_CONFIGURED", provider: "anthropic" });
});

test("automatic routing uses the documented provider priority when no default is configured", () => {
  const result = resolveProvider({
    OPENROUTER_API_KEY: "configured-openrouter",
    GROQ_API_KEY: "configured-groq",
    DEEPSEEK_API_KEY: "configured-deepseek"
  }, "auto", "balanced");
  assert.equal(result.provider, "openrouter");
});


test("Arena provider is available only when an API key is configured", () => {
  assert.equal(listAvailableProviders({}).find(item => item.id === "arena").available, false);
  assert.equal(listAvailableProviders({ ARENA_API_KEY: "test-key" }).find(item => item.id === "arena").available, false);
  assert.equal(listAvailableProviders({ ARENA_API_KEY: "test-key", ARENA_MODEL: "example-model" }).find(item => item.id === "arena").available, true);
});

test("Arena can be selected explicitly and uses the configured model", () => {
  const selected = resolveProvider({ ARENA_API_KEY: "test-key", ARENA_MODEL: "example-model" }, "arena", "balanced");
  assert.deepEqual(selected, { provider: "arena", model: "example-model" });
});

test("Arena adapter sends an OpenAI-compatible request and parses its response", async () => {
  const originalFetch = globalThis.fetch;
  let observed;
  globalThis.fetch = async (url, options) => {
    observed = { url, options };
    return new Response(JSON.stringify({
      model: "example-model",
      choices: [{ message: { content: "Arena connected." } }],
      usage: { prompt_tokens: 12, completion_tokens: 7, total_tokens: 19 }
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const result = await requestModel({
      provider: "arena",
      env: { ARENA_API_KEY: "test-key", ARENA_MODEL: "example-model" },
      messages: [{ role: "user", content: "hello" }]
    });
    assert.equal(observed.url, "https://api.arena.ai/v1/chat/completions");
    assert.equal(observed.options.headers.Authorization, "Bearer test-key");
    assert.equal(JSON.parse(observed.options.body).model, "example-model");
    assert.equal(result.reply, "Arena connected.");
    assert.equal(result.usage.totalTokens, 19);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
