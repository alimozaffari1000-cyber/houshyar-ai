import { routeAgentRequest } from "./agent-router.js";
import { listAvailableProviders, requestModel } from "./model-providers.js";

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

const AGENT_LABELS = Object.freeze({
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

function reviewerFor(primaryId) {
  const id = SECONDARY_REVIEWER[primaryId] || "analyst";
  return { agentId: id, label: AGENT_LABELS[id], objective: OBJECTIVES[id] };
}

export function buildAgentPlan(message) {
  const primary = routeAgentRequest(message);
  const reviewer = reviewerFor(primary.id);
  return Object.freeze({
    version: "0.2.0",
    mode: "sequential_specialist_review",
    steps: [
      { agentId: primary.id, label: primary.label, objective: OBJECTIVES[primary.id] },
      reviewer
    ]
  });
}

function pickReviewProvider(env, primaryProvider, mode) {
  const available = listAvailableProviders(env).filter(item => item.available && item.id !== primaryProvider);
  const preference = mode === "deep"
    ? ["anthropic", "deepseek", "google", "openrouter", "groq", "cloudflare_ai", "houshyar_local"]
    : ["groq", "google", "deepseek", "openrouter", "anthropic", "cloudflare_ai", "houshyar_local"];
  return preference.map(id => available.find(item => item.id === id)).find(Boolean) || null;
}

function sumUsage(first, second) {
  if (!first || !second) return null;
  return {
    promptTokens: first.promptTokens + second.promptTokens,
    completionTokens: first.completionTokens + second.completionTokens,
    totalTokens: first.totalTokens + second.totalTokens
  };
}

/**
 * Executes two bounded specialist passes. If another provider is configured,
 * the reviewer uses it; otherwise both roles use the selected provider.
 * This is opt-in and performs exactly two model requests.
 */
export async function runAgentCollaboration({
  plan, provider, env, messages, model, signal, maxTokens = 1200,
  temperature = 0.5, thinking = false, baseSystemInstruction = ""
}) {
  if (!plan || !Array.isArray(plan.steps) || plan.steps.length !== 2) {
    throw new Error("invalid_collaboration_plan");
  }
  const [primary, reviewer] = plan.steps;
  const reviewProvider = pickReviewProvider(env, provider, thinking ? "deep" : "balanced");
  const reviewerProvider = reviewProvider?.id || provider;
  const reviewerModel = reviewProvider?.defaultModel || model;

  const firstMessages = [
    {
      role: "system",
      content: [
        baseSystemInstruction,
        "You are the primary Houshyar specialist.",
        "Specialist role: " + primary.label,
        "Objective: " + primary.objective,
        "Solve the user's request. State uncertainty and do not invent tool use or sources."
      ].join("\n")
    },
    ...messages.filter(item => item.role !== "system")
  ];
  const first = await requestModel({
    provider, env, messages: firstMessages, model, signal,
    maxTokens, temperature, thinking
  });

  const reviewMessages = [
    {
      role: "system",
      content: [
        baseSystemInstruction,
        "You are the independent reviewing Houshyar specialist.",
        "Specialist role: " + reviewer.label,
        "Objective: " + reviewer.objective,
        "Review the draft for factual errors, omissions, safety, and clarity.",
        "Correct material problems and return one polished final answer to the user.",
        "Do not claim external tools, browsing, or independent execution unless actually provided."
      ].join("\n")
    },
    {
      role: "user",
      content: "Original conversation:\n" +
        messages.filter(item => item.role !== "system").map(item => item.role.toUpperCase() + ": " + item.content).join("\n\n") +
        "\n\nPrimary specialist draft:\n" + first.reply
    }
  ];
  const second = await requestModel({
    provider: reviewerProvider, env, messages: reviewMessages,
    model: reviewerModel, signal, maxTokens, temperature, thinking
  });

  return {
    reply: second.reply,
    model: second.model,
    usage: sumUsage(first.usage, second.usage),
    execution: {
      mode: "sequential_specialist_review",
      modelCalls: 2,
      distinctProviders: provider !== reviewerProvider,
      stages: [
        { agentId: primary.agentId, provider, model: first.model },
        { agentId: reviewer.agentId, provider: reviewerProvider, model: second.model }
      ]
    }
  };
}
