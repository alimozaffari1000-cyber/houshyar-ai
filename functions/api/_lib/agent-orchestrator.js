import { routeAgentRequest } from "./agent-router.js";

const SECONDARY_REVIEWER = Object.freeze({
  developer: "analyst",
  analyst: "research",
  research: "analyst",
  planner: "analyst",
  content: "general",
  translator: "general",
  tutor: "general",
  wellness: "general",
  travel: "analyst",
  productivity: "planner"
});

const OBJECTIVES = Object.freeze({
  general: "پاسخ را با توجه به هدف کاربر ساختاربندی کن.",
  research: "واقعیت‌ها، فرضیه‌ها و محدودیت شواهد را از هم جدا کن.",
  analyst: "فرض‌ها، ریسک‌ها، تناقض‌ها و نتیجه‌گیری را بررسی کن.",
  content: "کیفیت، وضوح، ساختار و تناسب خروجی با مخاطب را بررسی کن.",
  translator: "دقت معنایی، لحن و اصطلاحات را حفظ کن.",
  planner: "مراحل، وابستگی‌ها، اولویت‌ها و معیار پایان را مشخص کن.",
  developer: "امنیت، مدیریت خطا، نگهداشت‌پذیری و تست را بررسی کن.",
  tutor: "توضیح را متناسب با سطح مخاطب و همراه مثال تنظیم کن.",
  wellness: "احتیاط پزشکی، عدم قطعیت و علائم هشدار را لحاظ کن.",
  travel: "زمان، بودجه، مسیر و تازگی اطلاعات را لحاظ کن.",
  productivity: "کارها را به گام‌های کوچک و قابل پیگیری تبدیل کن."
});

/**
 * Builds a deterministic, zero-extra-model-call collaboration plan.
 * This is a planning foundation, not execution by independent AI agents.
 */
export function buildAgentPlan(message) {
  const primary = routeAgentRequest(message);
  const reviewerId = SECONDARY_REVIEWER[primary.id];
  const steps = [{
    agentId: primary.id,
    label: primary.label,
    objective: OBJECTIVES[primary.id]
  }];

  if (reviewerId && reviewerId !== primary.id) {
    const reviewer = routeAgentRequestForId(reviewerId);
    steps.push({
      agentId: reviewer.id,
      label: reviewer.label,
      objective: OBJECTIVES[reviewer.id]
    });
  }

  return Object.freeze({
    version: "0.1.0",
    mode: "planning_only",
    execution: "single_model",
    independentAgentsLaunched: false,
    additionalModelCalls: 0,
    steps
  });
}

function routeAgentRequestForId(id) {
  // Resolve labels from the same authoritative specialist catalog.
  const labels = {
    general: "دستیار عمومی",
    research: "پژوهشگر",
    analyst: "تحلیلگر",
    content: "نویسنده محتوا",
    translator: "مترجم چندزبانه",
    planner: "برنامه‌ریز",
    developer: "برنامه‌نویس",
    tutor: "آموزگار",
    wellness: "راهنمای سلامت عمومی",
    travel: "برنامه‌ریز سفر",
    productivity: "دستیار بهره‌وری"
  };
  return { id, label: labels[id] || "دستیار عمومی" };
}
