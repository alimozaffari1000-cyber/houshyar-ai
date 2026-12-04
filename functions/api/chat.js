import { checkChatRateLimit } from "./_lib/chat-rate-limit.js";
import { getSessionUser } from "./_lib/auth.js";
import { reserveDailyChat, releaseDailyChat } from "./_lib/daily-quota.js";
import { buildCoreContext, getCoreCapabilities } from "./_lib/houshyar-core.js";
import { buildAgentPlan } from "./_lib/agent-plan.js";
import { buildReviewMessages } from "./_lib/agent-review.js";
import { resolveProvider, requestModel, listAvailableProviders } from "./_lib/model-providers.js";

const MAX_BODY_BYTES = 32 * 1024;
const UPSTREAM_TIMEOUT_MS = 45_000;

const json = (body, status = 200, extraHeaders = {}) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders
  }
});

async function readJsonLimited(request) {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return { error: "BODY_TOO_LARGE" };
  }

  if (!request.body) return { error: "INVALID_JSON" };
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return { error: "BODY_TOO_LARGE" };
      }
      chunks.push(value);
    }
  } catch {
    return { error: "INVALID_JSON" };
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return { body: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { error: "INVALID_JSON" };
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.GROQ_API_KEY && !env.CLAUDE_API_KEY && !env.GEMINI_API_KEY && !env.DEEPSEEK_API_KEY && !env.OPENROUTER_API_KEY && !env.OPENAI_API_KEY && !env.HOUSHYAR_MODEL_BASE_URL && typeof env.AI?.run !== "function") return json({ error: "AI_NOT_CONFIGURED", message: "هیچ ارائه‌دهنده هوش مصنوعی پیکربندی نشده است." }, 503);
  const contentType = (request.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return json({ error: "UNSUPPORTED_MEDIA_TYPE", message: "نوع محتوای درخواست باید JSON باشد." }, 415);
  }

  const parsed = await readJsonLimited(request);
  if (parsed.error === "BODY_TOO_LARGE") {
    return json({ error: "BODY_TOO_LARGE", message: "حجم درخواست بیش از حد مجاز است." }, 413);
  }
  if (parsed.error) return json({ error: "INVALID_JSON", message: "درخواست معتبر نیست." }, 400);
  const body = parsed.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "INVALID_BODY", message: "ساختار درخواست معتبر نیست." }, 400);
  }

  const incoming = Array.isArray(body.history) ? body.history : [];
  const latest = typeof body.message === "string" ? body.message.trim() : "";
  if (!latest) return json({ error: "MESSAGE_REQUIRED", message: "متن پیام خالی است." }, 400);
  if (latest.length > 6000) return json({ error: "MESSAGE_TOO_LONG", message: "پیام بیش از حد طولانی است." }, 413);

  // Enable only after the D1 migration and DB binding have been configured.
  if (env.CHAT_RATE_LIMIT_ENABLED === "true") {
    if (!env.DB) {
      return json({ error: "RATE_LIMIT_NOT_CONFIGURED", message: "کنترل امنیتی سرویس هنوز آماده نیست." }, 503);
    }
    try {
      const rate = await checkChatRateLimit({
        db: env.DB,
        clientIp: request.headers.get("cf-connecting-ip") || "unknown",
        limit: Number(env.CHAT_RATE_LIMIT_PER_MINUTE) || 20
      });
      if (!rate.allowed) {
        return json(
          { error: "RATE_LIMITED", message: "تعداد درخواست‌ها بیش از حد مجاز است. کمی بعد دوباره تلاش کنید." },
          429,
          { "Retry-After": String(rate.retryAfter) }
        );
      }
    } catch {
      // Fail closed: do not spend provider credits if the enabled limiter fails.
      return json({ error: "RATE_LIMIT_UNAVAILABLE", message: "کنترل امنیتی موقتاً در دسترس نیست." }, 503);
    }
  }

  let quotaReservation = null;
  let quotaUserId = null;
  let quotaUsageDate = null;
  if (env.CHAT_QUOTA_ENABLED === "true") {
    if (env.AUTH_ENABLED !== "true" || !env.DB) {
      return json({ error: "QUOTA_NOT_CONFIGURED", message: "سهمیه کاربری هنوز راه‌اندازی نشده است." }, 503);
    }
    try {
      const user = await getSessionUser(env.DB, request);
      if (!user) return json({ error: "AUTH_REQUIRED", message: "برای استفاده از این سرویس وارد حساب کاربری شوید." }, 401);
      quotaUserId = user.id;
      quotaReservation = await reserveDailyChat({ db: env.DB, userId: quotaUserId, limit: env.FREE_DAILY_CHAT_LIMIT });
      quotaUsageDate = quotaReservation.usageDate;
      if (!quotaReservation.allowed) {
        return json(
          { error: "DAILY_QUOTA_EXCEEDED", message: "سهمیه روزانه گفتگو به پایان رسیده است.", limit: quotaReservation.limit, resetAt: quotaReservation.resetAt },
          429,
          { "Retry-After": String(Math.max(1, quotaReservation.resetAt - Math.floor(Date.now() / 1000))) }
        );
      }
    } catch {
      return json({ error: "QUOTA_UNAVAILABLE", message: "سامانه سهمیه‌بندی موقتاً در دسترس نیست." }, 503);
    }
  }
  const releaseQuota = async () => {
    if (!quotaReservation?.allowed || !quotaUserId) return;
    try { await releaseDailyChat({ db: env.DB, userId: quotaUserId, usageDate: quotaUsageDate }); } catch { /* generic provider error */ }
    quotaReservation = null;
  };

  const safeHistory = [];
  let historyChars = 0;
  for (const item of incoming.slice(-10)) {
    if (!item || !["user", "assistant"].includes(item.role)) continue;
    const raw = item.content ?? item.text;
    if (typeof raw !== "string" || !raw.trim() || historyChars >= 12000) continue;
    const content = raw.trim().slice(0, Math.min(3000, 12000 - historyChars));
    if (!content) continue;
    safeHistory.push({ role: item.role, content });
    historyChars += content.length;
  }

  const requestedMode = ["fast", "balanced", "deep", "creative"].includes(body.mode) ? body.mode : "balanced";
  const requestedProvider = ["auto", "groq", "anthropic", "google", "deepseek", "openrouter", "cloudflare_ai", "houshyar_local", "openai"].includes(body.provider) ? body.provider : "auto";
  const providerChoice = resolveProvider(env, requestedProvider, requestedMode);
  if (providerChoice.error) {
    await releaseQuota();
    return json({ error: "PROVIDER_NOT_CONFIGURED", provider: providerChoice.provider, message: "ارائه‌دهنده انتخاب‌شده هنوز در تنظیمات سرور فعال نیست." }, 503);
  }
  const groqModelByMode = { fast: env.GROQ_MODEL_FAST, balanced: env.GROQ_MODEL, deep: env.GROQ_MODEL_DEEP, creative: env.GROQ_MODEL_CREATIVE };
  const model = providerChoice.provider === "houshyar_local"
    ? (env.HOUSHYAR_MODEL || providerChoice.model)
    : providerChoice.provider === "cloudflare_ai"
    ? (env.CLOUDFLARE_AI_MODEL || providerChoice.model)
    : providerChoice.provider === "anthropic"
    ? (env.CLAUDE_MODEL || providerChoice.model)
    : providerChoice.provider === "google"
      ? (env.GEMINI_MODEL || providerChoice.model)
      : providerChoice.provider === "deepseek"
        ? (requestedMode === "deep" ? (env.DEEPSEEK_MODEL_DEEP || env.DEEPSEEK_MODEL_PRO || "deepseek-v4-pro") : (env.DEEPSEEK_MODEL || providerChoice.model))
        : providerChoice.provider === "openrouter"
          ? (env.OPENROUTER_MODEL || providerChoice.model)
          : providerChoice.provider === "openai"
            ? (env.OPENAI_MODEL || providerChoice.model)
            : (groqModelByMode[requestedMode] || providerChoice.model);
  const coreContext = buildCoreContext({ message: latest, mode: requestedMode });
  const selectedAgent = coreContext.agent;
  // Planning is deterministic and local: it adds no model call or provider cost.
  const agentPlan = buildAgentPlan(latest);
  const messages = [
    { role: "system", content: coreContext.systemInstruction },
    ...safeHistory,
  ];
  if (messages[messages.length - 1]?.role !== "user" || messages[messages.length - 1]?.content !== latest) {
    messages.push({ role: "user", content: latest });
  }

  if (body.compare === true && !(body.webSearch === true && providerChoice.provider === "google")) {
    let compareTargets;
    if (env.GROQ_API_KEY && env.CLAUDE_API_KEY) {
      compareTargets = [
        { provider: "groq", model: groqModelByMode[requestedMode] || env.GROQ_MODEL || "llama-3.3-70b-versatile" },
        { provider: "anthropic", model: env.CLAUDE_MODEL || "claude-sonnet-5-5" }
      ];
    } else if (env.GROQ_API_KEY && env.DEEPSEEK_API_KEY) {
      compareTargets = [
        { provider: "groq", model: groqModelByMode[requestedMode] || env.GROQ_MODEL || "llama-3.3-70b-versatile" },
        { provider: "deepseek", model: requestedMode === "deep" ? (env.DEEPSEEK_MODEL_DEEP || "deepseek-v4-pro") : (env.DEEPSEEK_MODEL || "deepseek-flash") }
      ];
    } else if (env.GROQ_API_KEY && env.GROQ_MODEL_COMPARE_A && env.GROQ_MODEL_COMPARE_B && env.GROQ_MODEL_COMPARE_A !== env.GROQ_MODEL_COMPARE_B) {
      compareTargets = [
        { provider: "groq", model: env.GROQ_MODEL_COMPARE_A },
        { provider: "groq", model: env.GROQ_MODEL_COMPARE_B }
      ];
    } else {
      await releaseQuota();
      return json({ error: "COMPARE_NOT_CONFIGURED", message: "برای مقایسه، کلید Claude را همراه Groq یا دو مدل متفاوت Groq تنظیم کنید." }, 503);
    }
    const comparisonAttempts = [];
    const runComparison = async target => {
      const compareController = new AbortController();
      const attempt = { controller: compareController, timedOut: false };
      comparisonAttempts.push(attempt);
      const abortFromClient = () => compareController.abort("client_disconnected");
      if (request.signal.aborted) abortFromClient();
      else request.signal.addEventListener("abort", abortFromClient, { once: true });
      const compareTimeout = setTimeout(() => {
        attempt.timedOut = true;
        compareController.abort("upstream_timeout");
      }, UPSTREAM_TIMEOUT_MS);
      try {
        const result = await requestModel({
          provider: target.provider, env, messages, model: target.model,
          signal: compareController.signal, maxTokens: 1200, temperature: 0.5, thinking: requestedMode === "deep"
        });
        return { provider: target.provider, model: result.model, reply: result.reply, usage: result.usage };
      } finally {
        clearTimeout(compareTimeout);
        request.signal.removeEventListener("abort", abortFromClient);
      }
    };
    try {
      const comparison = await Promise.all(compareTargets.map(runComparison));
      const usage = comparison.every(item => item.usage) ? comparison.reduce((sum, item) => ({
        promptTokens: sum.promptTokens + item.usage.promptTokens,
        completionTokens: sum.completionTokens + item.usage.completionTokens,
        totalTokens: sum.totalTokens + item.usage.totalTokens
      }), { promptTokens: 0, completionTokens: 0, totalTokens: 0 }) : null;
      const reply = comparison.map((item, index) => "مدل " + (index + 1) + " (" + item.provider + " / " + item.model + ")\\n" + item.reply).join("\\n\\n━━━━━━━━━━━━━━━━━━━━\\n\\n");
      return json({ reply, compare: true, comparison, usage, provider: "comparison", providers: comparison.map(item => item.provider), agent: { id: selectedAgent.id, label: selectedAgent.label, labelEn: selectedAgent.labelEn }, agentPlan, core: { name: "Houshyar Core", version: coreContext.version, language: coreContext.language } });
    } catch {
      // Stop sibling provider calls when any comparison leg fails.
      for (const attempt of comparisonAttempts) {
        if (!attempt.controller.signal.aborted) attempt.controller.abort("comparison_peer_failed");
      }
      await releaseQuota();
      if (comparisonAttempts.some(attempt => attempt.timedOut)) {
        return json({ error: "UPSTREAM_TIMEOUT", message: "پاسخ یکی از مدل‌ها در زمان مجاز آماده نشد؛ مقایسه متوقف شد." }, 504);
      }
      return json({ error: "COMPARISON_FAILED", message: "مقایسه مدل‌ها کامل نشد. کلیدها، اعتبار حساب و دسترسی مدل‌ها را بررسی کنید." }, 502);
    }
  }

  const controller = new AbortController();
  const abortFromClient = () => controller.abort("client_disconnected");
  if (request.signal.aborted) abortFromClient();
  else request.signal.addEventListener("abort", abortFromClient, { once: true });
  const timeout = setTimeout(() => controller.abort("upstream_timeout"), UPSTREAM_TIMEOUT_MS);
  let result;
  try {
    result = await requestModel({
      provider: providerChoice.provider, env, messages, model,
      signal: controller.signal, maxTokens: 1200, temperature: 0.5,
      webSearch: body.webSearch === true && providerChoice.provider === "google",
      thinking: requestedMode === "deep"
    });
  } catch {
    await releaseQuota();
    if (controller.signal.aborted) {
      return json({ error: "UPSTREAM_TIMEOUT", message: "پاسخ سرویس هوش مصنوعی بیش از زمان مجاز طول کشید." }, 504);
    }
    return json({ error: "UPSTREAM_ERROR", message: "ارائه‌دهنده هوش مصنوعی موقتاً پاسخ‌گو نیست یا تنظیمات آن معتبر نیست." }, 502);
  } finally {
    clearTimeout(timeout);
    request.signal.removeEventListener("abort", abortFromClient);
  }
  let finalReply = result.reply;
  let agentReview = { status: "not_required", reviewer: null, modelCalls: 1, usage: null };

  if (agentPlan.reviewers.length > 0 && !controller.signal.aborted) {
    const reviewerId = agentPlan.reviewers[0];
    const reviewController = new AbortController();
    const abortReviewFromClient = () => reviewController.abort("client_disconnected");
    if (request.signal.aborted) abortReviewFromClient();
    else request.signal.addEventListener("abort", abortReviewFromClient, { once: true });
    const reviewTimeout = setTimeout(() => reviewController.abort("review_timeout"), 20_000);

    try {
      const reviewed = await requestModel({
        provider: providerChoice.provider,
        env,
        messages: buildReviewMessages({ reviewerId, request: latest, draft: result.reply }),
        model,
        signal: reviewController.signal,
        maxTokens: 1200,
        temperature: 0.2,
        thinking: false
      });
      if (typeof reviewed.reply === "string" && reviewed.reply.trim()) {
        finalReply = reviewed.reply.trim();
        agentReview = { status: "completed", reviewer: reviewerId, modelCalls: 2, usage: reviewed.usage || null };
      } else {
        agentReview = { status: "unavailable", reviewer: reviewerId, modelCalls: 2, usage: null };
      }
    } catch {
      // Preserve the primary answer if the optional review fails.
      agentReview = { status: "unavailable", reviewer: reviewerId, modelCalls: 2, usage: null };
    } finally {
      clearTimeout(reviewTimeout);
      request.signal.removeEventListener("abort", abortReviewFromClient);
    }
  }

  return json({
    reply: finalReply,
    mode: requestedMode,
    provider: providerChoice.provider,
    model: result.model,
    usage: result.usage,
    sources: Array.isArray(result.sources) ? result.sources : [],
    agent: { id: selectedAgent.id, label: selectedAgent.label, labelEn: selectedAgent.labelEn },
    agentPlan,
    agentReview,
    core: { name: "Houshyar Core", version: coreContext.version, language: coreContext.language }
  });
}

export async function onRequestGet({ env } = {}) {
  const providers = listAvailableProviders(env || {});
  const configured = providers.some(item => item.available);
  return json({
    service: "Houshyar AI API",
    core: getCoreCapabilities(),
    status: configured ? "ready" : "configuration_required",
    aiConfigured: configured,
    providers: providers.map(({ id, available, defaultModel }) => ({ id, available, defaultModel })),
    method: "POST"
  }, 200);
}
