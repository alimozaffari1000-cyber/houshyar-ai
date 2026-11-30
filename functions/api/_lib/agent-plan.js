import { routeAgentRequest } from "./agent-router.js";

const REVIEW_RULES = [
  ["security", /پرداخت|تراکنش|رمز|کلید|دسترسی|اطلاعات شخصی|production|deploy|release|payment|transaction|credential|secret|personal data/iu],
  ["qa", /پیاده.?سازی|توسعه|کدنویسی|تغییر کد|انتشار|استقرار|ساخت|implement|develop|coding|code change|deploy|release/iu],
  ["analyst", /قیمت|هزینه|بودجه|سرمایه.?گذاری|سود|زیان|قرارداد|مالی|price|cost|budget|investment|profit|financial|contract/iu]
];

const COMPLEXITY = /مرحله.?به.?مرحله|چند.?مرحله|کامل|از صفر|طراحی و اجرا|بررسی و پیاده.?سازی|end.?to.?end|from scratch|full system|multi.?step/iu;

export function buildAgentPlan(message) {
  const safeMessage = typeof message === "string" ? message.trim().slice(0, 6000) : "";
  const specialist = routeAgentRequest(safeMessage);
  const reviewers = REVIEW_RULES
    .filter(([, pattern]) => pattern.test(safeMessage))
    .map(([id]) => id)
    .filter(id => id !== specialist.id)
    .slice(0, 1);
  if (reviewers.length === 0 && COMPLEXITY.test(safeMessage)) reviewers.push("qa");
  const needsReview = reviewers.length > 0;

  return Object.freeze({
    version: "1.0.0",
    mode: needsReview ? "specialist_with_review_plan" : "single_specialist",
    primary: { id: specialist.id, label: specialist.label },
    reviewers,
    estimatedModelCalls: needsReview ? 2 : 1,
    executionMode: needsReview ? "same_model_two_pass_review" : "single_model_specialist",
    autonomousTools: false,
    approvalRequiredFor: ["external_actions", "production_changes", "payments", "account_or_data_changes"]
  });
}
