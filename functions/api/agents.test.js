import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "./agents.js";

test("agents endpoint publishes the specialist catalog with honest execution limits", async () => {
  const response = await onRequestGet();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");

  const body = await response.json();
  assert.equal(body.service, "Houshyar specialist catalog");
  assert.equal(body.executionMode, "single_model_specialist");
  assert.equal(body.autonomousTools, false);

  const ids = new Set(body.agents.map(agent => agent.id));
  for (const id of ["general", "security", "qa", "seo", "commerce", "research", "analyst", "translator", "developer"]) {
    assert.ok(ids.has(id), `missing specialist: ${id}`);
  }
});

test("agents endpoint does not expose prompts, provider keys, or runtime bindings", async () => {
  const response = await onRequestGet();
  const body = await response.text();
  for (const field of ["instruction", "GROQ_API_KEY", "CLAUDE_API_KEY", "GEMINI_API_KEY", "DEEPSEEK_API_KEY", "OPENROUTER_API_KEY", "DB", "AI"]) {
    assert.equal(body.includes(field), false, `unexpected field: ${field}`);
  }
});
