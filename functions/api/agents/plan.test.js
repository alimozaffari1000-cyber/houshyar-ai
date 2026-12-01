import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "./plan.js";
import { buildAgentPlan } from "../_lib/agent-plan.js";

function request(body, contentType = "application/json") {
  return new Request("https://houshyar.invalid/api/agents/plan", {
    method: "POST",
    headers: { "content-type": contentType },
    body
  });
}

test("planner selects one primary specialist and keeps ordinary tasks low-cost", () => {
  const plan = buildAgentPlan("این متن را به انگلیسی ترجمه کن");
  assert.equal(plan.primary.id, "translator");
  assert.equal(plan.mode, "single_specialist");
  assert.equal(plan.estimatedModelCalls, 1);
  assert.deepEqual(plan.reviewers, []);
});

test("planner adds review roles for risky and implementation tasks without executing them", () => {
  const plan = buildAgentPlan("از صفر پرداخت را پیاده‌سازی و در production منتشر کن");
  assert.deepEqual(plan.reviewers, ["security"]);
  assert.equal(plan.estimatedModelCalls, 2);
  assert.equal(plan.executionMode, "same_model_two_pass_review");
  assert.equal(plan.autonomousTools, false);
  assert.ok(plan.approvalRequiredFor.includes("payments"));
});

test("plan endpoint validates requests and returns no-store JSON", async () => {
  const response = await onRequestPost({ request: request(JSON.stringify({ message: "برای سایت سئو انجام بده" })) });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.json()).plan.primary.id, "seo");

  const missing = await onRequestPost({ request: request(JSON.stringify({ message: " " })) });
  assert.equal(missing.status, 400);

  const wrongType = await onRequestPost({ request: request("{}", "text/plain") });
  assert.equal(wrongType.status, 415);
});
