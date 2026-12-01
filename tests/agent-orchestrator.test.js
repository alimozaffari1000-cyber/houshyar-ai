import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentPlan, runAgentCollaboration } from "../functions/api/_lib/agent-orchestrator.js";

test("creates primary and reviewer stages for coding tasks", () => {
  const plan = buildAgentPlan("این کد JavaScript را بررسی و debug کن");
  assert.equal(plan.mode, "sequential_specialist_review");
  assert.deepEqual(plan.steps.map(step => step.agentId), ["developer", "analyst"]);
});

test("creates research and analysis stages for research requests", () => {
  const plan = buildAgentPlan("برای این موضوع تحقیق کن و منابع را بررسی کن");
  assert.deepEqual(plan.steps.map(step => step.agentId), ["research", "analyst"]);
});

test("keeps all plans bounded and uses known specialist identifiers", () => {
  for (const message of ["سلام", "برای سفر برنامه بده", "این متن را ترجمه کن", "علائم پزشکی چیست؟"]) {
    const plan = buildAgentPlan(message);
    assert.equal(plan.steps.length, 2);
    assert.ok(plan.steps.every(step => typeof step.objective === "string" && step.objective.length > 0));
  }
});

test("runs two sequential specialist passes and uses a second configured provider", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), body: JSON.parse(options.body) });
    if (String(url).includes("api.anthropic.com")) {
      return new Response(JSON.stringify({
        model: "claude-test",
        content: [{ type: "text", text: "پاسخ نهایی بازبینی‌شده" }],
        usage: { input_tokens: 11, output_tokens: 7 }
      }), { status: 200 });
    }
    return new Response(JSON.stringify({
      model: "groq-test",
      choices: [{ message: { content: "پیش‌نویس متخصص اول" } }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }
    }), { status: 200 });
  };
  try {
    const plan = buildAgentPlan("این کد JavaScript را بررسی و debug کن");
    const result = await runAgentCollaboration({
      plan, provider: "groq",
      env: { GROQ_API_KEY: "test-groq", CLAUDE_API_KEY: "test-claude" },
      messages: [
        { role: "system", content: "قواعد هسته هوش‌یار" },
        { role: "user", content: "این کد را بررسی کن" }
      ],
      model: "llama-test",
      signal: new AbortController().signal,
      baseSystemInstruction: "قواعد هسته هوش‌یار"
    });
    assert.equal(calls.length, 2);
    assert.match(calls[0].url, /api.groq.com/);
    assert.match(calls[1].url, /api.anthropic.com/);
    assert.match(calls[0].body.messages[0].content, /قواعد هسته هوش‌یار/);
    assert.match(calls[1].body.system, /تحلیلگر/);
    assert.match(calls[1].body.messages[0].content, /پیش‌نویس متخصص اول/);
    assert.equal(result.reply, "پاسخ نهایی بازبینی‌شده");
    assert.equal(result.execution.modelCalls, 2);
    assert.equal(result.execution.distinctProviders, true);
    assert.deepEqual(result.usage, { promptTokens: 21, completionTokens: 12, totalTokens: 27 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("falls back to the same configured provider when no second provider exists", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({
      choices: [{ message: { content: "پاسخ مرحله " + calls } }]
    }), { status: 200 });
  };
  try {
    const result = await runAgentCollaboration({
      plan: buildAgentPlan("سلام"),
      provider: "groq",
      env: { GROQ_API_KEY: "test-groq" },
      messages: [{ role: "user", content: "سلام" }],
      model: "llama-test"
    });
    assert.equal(calls, 2);
    assert.equal(result.execution.distinctProviders, false);
    assert.equal(result.reply, "پاسخ مرحله 2");
    assert.equal(result.usage, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
