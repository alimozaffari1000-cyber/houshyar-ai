import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentPlan } from "./agent-plan.js";

test("creates a single-specialist plan without extra model calls", () => {
  const plan = buildAgentPlan("این متن را به انگلیسی ترجمه کن");
  assert.equal(plan.primary.id, "translator");
  assert.equal(plan.mode, "single_specialist");
  assert.equal(plan.estimatedModelCalls, 1);
  assert.equal(plan.executionMode, "single_model_specialist");
  assert.equal(plan.autonomousTools, false);
});

test("adds review roles for code changes and financial risk", () => {
  const plan = buildAgentPlan("کدنویسی و بررسی هزینه و بودجه");
  assert.equal(plan.primary.id, "developer");
  assert.deepEqual(plan.reviewers, ["qa"]);
  assert.equal(plan.estimatedModelCalls, 2);
  const financialPlan = buildAgentPlan("بررسی هزینه و بودجه");
  assert.deepEqual(financialPlan.reviewers, ["analyst"]);
  assert.equal(financialPlan.estimatedModelCalls, 2);
});

test("keeps sensitive actions behind explicit approval", () => {
  const plan = buildAgentPlan("پرداخت و انتشار در production");
  assert.ok(plan.approvalRequiredFor.includes("payments"));
  assert.ok(plan.approvalRequiredFor.includes("production_changes"));
  assert.equal(plan.autonomousTools, false);
});

test("handles non-string and oversized input deterministically", () => {
  assert.equal(buildAgentPlan(null).primary.id, "general");
  assert.equal(buildAgentPlan("x".repeat(7000)).primary.id, "general");
});
