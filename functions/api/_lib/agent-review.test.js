import test from "node:test";
import assert from "node:assert/strict";
import { buildReviewMessages } from "./agent-review.js";

test("builds an independent security review with bounded untrusted inputs", () => {
  const request = "بررسی امنیت سایت";
  const draft = "پاسخ اولیه";
  const messages = buildReviewMessages({ reviewerId: "security", request, draft });
  assert.equal(messages.length, 2);
  assert.equal(messages[0].role, "system");
  assert.match(messages[0].content, /independent Houshyar response reviewer/);
  assert.match(messages[1].content, /<<<REQUEST>>>/);
  assert.match(messages[1].content, /<<<DRAFT>>>/);
  assert.match(messages[1].content, /پاسخ اولیه/);
});

test("rejects unknown reviewers and invalid payload types", () => {
  assert.throws(() => buildReviewMessages({ reviewerId: "general", request: "x", draft: "y" }), TypeError);
  assert.throws(() => buildReviewMessages({ reviewerId: "qa", request: null, draft: "y" }), TypeError);
});
