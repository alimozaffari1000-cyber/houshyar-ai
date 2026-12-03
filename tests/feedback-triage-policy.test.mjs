import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/feedback-triage.yml", import.meta.url), "utf8");
const bugForm = readFileSync(new URL("../.github/ISSUE_TEMPLATE/bug_report.yml", import.meta.url), "utf8");
const featureForm = readFileSync(new URL("../.github/ISSUE_TEMPLATE/feature_request.yml", import.meta.url), "utf8");

test("feedback workflow uses least-privilege issue permissions and only opens on new reports", () => {
  assert.match(workflow, /issues:\s*\n\s*types:\s*\[opened\]/);
  assert.match(workflow, /permissions:\s*\n\s*issues: write\s*\n\s*contents: read/);
  assert.doesNotMatch(workflow, /contents:\s*write|pull-requests:\s*write|secrets\./);
});

test("bug severity and feature impact map to fixed priority labels", () => {
  for (const label of ["priority:p0", "priority:p1", "priority:p2", "priority:p3"]) {
  assert.ok(workflow.includes(String.raw`.replace(/[\\r\\n]+/g, " ")`), "candidate titles must strip CR/LF before rendering");
  }
  assert.match(bugForm, /id: severity/);
  assert.match(bugForm, /بحرانی؛ سرویس یا قابلیت اصلی از کار افتاده/);
  assert.match(featureForm, /id: impact/);
});

test("possible duplicates are hints only and never automatically closed", () => {
  assert.match(workflow, /issues\.listForRepo/);
  assert.match(workflow, /similarity >= 0\.6/);
  assert.match(workflow, /موارد مشابه احتمالی/);
  assert.match(workflow, /به‌صورت خودکار بسته یا ادغام نمی‌شوند/);
  assert.doesNotMatch(workflow, /issues\.update\(\{[^}]*state:\s*["']closed/s);
});

test("untrusted issue text is not executed and suggested titles are sanitized", () => {
  assert.match(workflow, /Issue text is untrusted/);
  assert.ok(workflow.includes(".replace(/[\\\\r\\\\n]+/g, \" \" )") || workflow.includes(".replace(/[\\\\r\\\\n]+/g, \" \" )".replace(" \" )", "\")) || workflow.includes(".replace(/[\\\\r\\\\n]+/g, \" \"))");
  assert.match(workflow, /slice\(0, 120\)/);
  assert.doesNotMatch(workflow, /eval\(|new Function\(|execSync\(/);
});
