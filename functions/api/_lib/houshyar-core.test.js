import test from "node:test";
import assert from "node:assert/strict";
import { buildCoreContext, detectResponseLanguage, getCoreCapabilities, HOUSHYAR_CORE_VERSION } from "./houshyar-core.js";
import { listAgents, routeAgentRequest } from "./agent-router.js";

test("detects Persian and English response languages", () => {
  assert.equal(detectResponseLanguage("سلام، حالت چطوره؟"), "fa");
  assert.equal(detectResponseLanguage("Hello, how are you?"), "en");
});

test("routes specialist requests and normalizes execution mode", () => {
  const context = buildCoreContext({ message: "این متن را به انگلیسی ترجمه کن", mode: "invalid" });
  assert.equal(context.agent.id, "translator");
  assert.equal(context.language, "fa");
  assert.equal(context.mode, "balanced");
  assert.match(context.systemInstruction, /Houshyar Core/);
  assert.match(context.systemInstruction, /global all-in-one assistant/);
  assert.match(context.systemInstruction, /100-language translation goal/);
  assert.match(context.systemInstruction, /Treat model providers as interchangeable engines/);
  assert.match(context.systemInstruction, /Never spend paid credits/);
});

test("routes the new security, QA, SEO and commerce specialist roles", () => {
  assert.equal(routeAgentRequest("امنیت و بررسی آسیب‌پذیری سایت").id, "security");
  assert.equal(routeAgentRequest("طراحی تست بازگشتی و سناریوهای QA").id, "qa");
  assert.equal(routeAgentRequest("بهبود سئو و تحقیق کلمات کلیدی").id, "seo");
  assert.equal(routeAgentRequest("ساخت بازارگاه برای خریدار و فروشنده").id, "commerce");
});

test("lists the expanded specialist team without claiming autonomous tools", () => {
  const agents = listAgents();
  for (const id of ["security", "qa", "seo", "commerce"]) {
    assert.ok(agents.some(agent => agent.id === id));
  }
  assert.equal(routeAgentRequest("یک سؤال عمومی دارم").autonomousTools, false);
});

test("exposes honest orchestration capability metadata", () => {
  assert.equal(HOUSHYAR_CORE_VERSION, "1.0.0");
  assert.equal(getCoreCapabilities().independentBaseModel, false);
});
