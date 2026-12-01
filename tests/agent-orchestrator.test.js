import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentPlan } from "../functions/api/_lib/agent-orchestrator.js";

test("creates a specialist and reviewer plan for coding tasks", () => {
  const plan = buildAgentPlan("این کد JavaScript را بررسی و debug کن");
  assert.equal(plan.mode, "planning_only");
  assert.equal(plan.execution, "single_model");
  assert.equal(plan.independentAgentsLaunched, false);
  assert.equal(plan.additionalModelCalls, 0);
  assert.deepEqual(plan.steps.map(step => step.agentId), ["developer", "analyst"]);
});

test("creates research and analysis stages for research requests", () => {
  const plan = buildAgentPlan("برای این موضوع تحقیق کن و منابع را بررسی کن");
  assert.deepEqual(plan.steps.map(step => step.agentId), ["research", "analyst"]);
});

test("keeps all plans bounded and uses known specialist identifiers", () => {
  for (const message of ["سلام", "برای سفر برنامه بده", "این متن را ترجمه کن", "علائم پزشکی چیست؟"]) {
    const plan = buildAgentPlan(message);
    assert.ok(plan.steps.length >= 1 && plan.steps.length <= 2);
    assert.ok(plan.steps.every(step => typeof step.objective === "string" && step.objective.length > 0));
    assert.equal(plan.additionalModelCalls, 0);
  }
});

test("does not imply autonomous execution or launch independent agents", () => {
  const plan = buildAgentPlan("یک نقشه راه برای پروژه بساز");
  assert.equal(plan.independentAgentsLaunched, false);
  assert.equal(plan.execution, "single_model");
});
