const CLAUDE_DEFAULT_MODEL = "claude-sonnet-5-5";
const GEMINI_DEFAULT_MODEL = "gemini-2.5-flash";
const DEEPSEEK_DEFAULT_MODEL = "deepseek-flash";
const OPENROUTER_DEFAULT_MODEL = "openrouter/free";
const OPENAI_DEFAULT_MODEL = "gpt-6.2-sol";
const CLOUDFLARE_AI_DEFAULT_MODEL = "@cf/zai-org/glm-4.7-flash";
const CLOUDFLARE_AI_FALLBACK_MODEL = "@cf/google/gemma-4-26b-a4b-it";

export function listAvailableProviders(env = {}) {
  return [
    { id: "groq", available: Boolean(env.GROQ_API_KEY), defaultModel: env.GROQ_MODEL || "llama-3.3-70b-versatile" },
    { id: "anthropic", available: Boolean(env.CLAUDE_API_KEY), defaultModel: env.CLAUDE_MODEL || CLAUDE_DEFAULT_MODEL },
    { id: "google", available: Boolean(env.GEMINI_API_KEY), defaultModel: env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL },
    { id: "deepseek", available: Boolean(env.DEEPSEEK_API_KEY), defaultModel: env.DEEPSEEK_MODEL || DEEPSEEK_DEFAULT_MODEL },
    { id: "openrouter", available: Boolean(env.OPENROUTER_API_KEY), defaultModel: env.OPENROUTER_MODEL || OPENROUTER_DEFAULT_MODEL },
    { id: "houshyar_local", available: Boolean(env.HOUSHYAR_MODEL_BASE_URL), defaultModel: env.HOUSHYAR_MODEL || "houshyar-local" },
    { id: "cloudflare_ai", available: typeof env.AI?.run === "function", defaultModel: env.CLOUDFLARE_AI_MODEL || CLOUDFLARE_AI_DEFAULT_MODEL },
    { id: "openai", available: Boolean(env.OPENAI_API_KEY), defaultModel: env.OPENAI_MODEL || OPENAI_DEFAULT_MODEL }
  ];
}

export function resolveProvider(env = {}, requested = "auto", mode = "balanced") {
  const available = listAvailableProviders(env);
  const configured = new Set(available.filter(item => item.available).map(item => item.id));
  const requestedId = ["groq", "anthropic", "google", "deepseek", "openrouter", "cloudflare_ai", "houshyar_local", "openai"].includes(requested) ? requested : "auto";
  let selected = requestedId;
  if (requestedId === "auto") {
    if (mode === "deep" && configured.has("anthropic")) selected = "anthropic";
    else if (mode === "deep" && configured.has("deepseek")) selected = "deepseek";
    else if (configured.has(env.AI_DEFAULT_PROVIDER)) selected = env.AI_DEFAULT_PROVIDER;
    else selected = ["openrouter", "houshyar_local", "groq", "anthropic", "google", "deepseek", "cloudflare_ai"].find(id => configured.has(id)) || "groq";
  }
  const provider = available.find(item => item.id === selected);
  if (!provider?.available) return { error: "PROVIDER_NOT_CONFIGURED", provider: selected };
  return { provider: selected, model: provider.defaultModel };
}

export async function requestModel({ provider, env, messages, model, signal, maxTokens = 1200, temperature = 0.5, webSearch = false, thinking = false }) {
  if (provider === "openai") {
    if (!env.OPENAI_API_KEY) throw new Error("provider_not_configured");
    const selectedModel = model || env.OPENAI_MODEL || OPENAI_DEFAULT_MODEL;
    const instructions = messages
      .filter(item => item.role === "system" || item.role === "developer")
      .map(item => item.content)
      .join("\n\n");
    const input = messages
      .filter(item => item.role !== "system" && item.role !== "developer")
      .map(item => ({ role: item.role, content: item.content }));
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + env.OPENAI_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: selectedModel,
        ...(instructions ? { instructions } : {}),
        input,
        max_output_tokens: maxTokens
      }),
      signal
    });
    if (!response.ok) throw new Error("provider_request_failed");
    const data = await response.json();
    const reply = typeof data?.output_text === "string"
      ? data.output_text.trim()
      : Array.isArray(data?.output)
        ? data.output.flatMap(item => Array.isArray(item?.content) ? item.content : [])
          .filter(part => part?.type === "output_text" && typeof part.text === "string")
          .map(part => part.text).join("\\n").trim()
        : "";
    if (!reply) throw new Error("provider_empty_reply");
    const usage = data.usage;
    return {
      reply,
      model: data.model || selectedModel,
      usage: usage ? {
        promptTokens: usage.input_tokens || 0,
        completionTokens: usage.output_tokens || 0,
        totalTokens: usage.total_tokens || 0
      } : null
    };
  }

  if (provider === "openrouter") {
    if (!env.OPENROUTER_API_KEY) throw new Error("provider_not_configured");
    const selectedModel = model || env.OPENROUTER_MODEL || OPENROUTER_DEFAULT_MODEL;
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + env.OPENROUTER_API_KEY,
        "Content-Type": "application/json",
        "HTTP-Referer": env.HOUSHYAR_PUBLIC_URL || "https://houshyar-ai.pages.dev",
        "X-Title": "Houshyar AI"
      },
      body: JSON.stringify({
        model: selectedModel,
        messages,
        max_tokens: maxTokens,
        temperature,
        ...(env.OPENROUTER_FALLBACK_MODELS ? { models: String(env.OPENROUTER_FALLBACK_MODELS).split(",").map(value => value.trim()).filter(Boolean).slice(0, 3) } : {}),
        provider: { allow_fallbacks: true }
      }),
      signal
    });
    if (!response.ok) throw new Error("provider_request_failed");
    const data = await response.json();
    const reply = data?.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) throw new Error("provider_empty_reply");
    return {
      reply: reply.trim(),
      model: data.model || selectedModel,
      usage: data.usage ? {
        promptTokens: data.usage.prompt_tokens || 0,
        completionTokens: data.usage.completion_tokens || 0,
        totalTokens: data.usage.total_tokens || 0
      } : null
    };
  }

  if (provider === "cloudflare_ai") {
    if (typeof env.AI?.run !== "function") throw new Error("provider_not_configured");
    const selectedModel = model || env.CLOUDFLARE_AI_MODEL || CLOUDFLARE_AI_DEFAULT_MODEL;
    const input = { messages, max_completion_tokens: maxTokens, temperature };
    const runWithAbort = async (modelId) => {
      const run = Promise.resolve().then(() => env.AI.run(modelId, input));
      if (!signal) return run;
      let removeAbortListener = () => {};
      try {
        return await Promise.race([
          run,
          new Promise((_, reject) => {
            const abort = () => reject(new Error("upstream_timeout"));
            if (signal.aborted) abort();
            else {
              signal.addEventListener("abort", abort, { once: true });
              removeAbortListener = () => signal.removeEventListener("abort", abort);
            }
          })
        ]);
      } finally {
        removeAbortListener();
      }
    };
    let data;
    let responseModel = selectedModel;
    try {
      data = await runWithAbort(selectedModel);
    } catch (error) {
      if (signal?.aborted) throw error;
      const fallbackModel = env.CLOUDFLARE_AI_FALLBACK_MODEL || CLOUDFLARE_AI_FALLBACK_MODEL;
      if (!fallbackModel || fallbackModel === selectedModel) throw error;
      // Log only model identifiers and error class; never log prompts or credentials.
      console.warn("[houshyar-ai] Cloudflare AI primary model failed; trying fallback", {
        model: selectedModel,
        fallbackModel,
        errorName: error?.name || "Error"
      });
      data = await runWithAbort(fallbackModel);
      responseModel = fallbackModel;
    }
    const rawReply = data?.response ?? data?.choices?.[0]?.message?.content ?? data?.result?.response;
    if (typeof rawReply !== "string" || !rawReply.trim()) throw new Error("provider_empty_reply");
    const usage = data?.usage || data?.result?.usage;
    const promptTokens = usage?.prompt_tokens ?? usage?.input_tokens ?? 0;
    const completionTokens = usage?.completion_tokens ?? usage?.output_tokens ?? 0;
    const totalTokens = usage?.total_tokens ?? (promptTokens + completionTokens);
    return { reply: rawReply.trim(), model: data?.model || responseModel, usage: usage ? { promptTokens, completionTokens, totalTokens } : null };
  }

  if (provider === "houshyar_local") {
    if (!env.HOUSHYAR_MODEL_BASE_URL) throw new Error("provider_not_configured");
    let endpoint;
    try {
      const base = new URL(env.HOUSHYAR_MODEL_BASE_URL);
      if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) {
        throw new Error("invalid_local_model_url");
      }
      endpoint = new URL("v1/chat/completions", base.href.endsWith("/") ? base : base.href + "/");
    } catch {
      throw new Error("invalid_local_model_url");
    }
    const selectedModel = model || env.HOUSHYAR_MODEL || "houshyar-local";
    const headers = { "Content-Type": "application/json" };
    if (env.HOUSHYAR_MODEL_API_KEY) headers.Authorization = "Bearer " + env.HOUSHYAR_MODEL_API_KEY;
    const response = await fetch(endpoint.toString(), {
      method: "POST",
      headers,
      body: JSON.stringify({ model: selectedModel, messages, temperature, max_tokens: maxTokens, stream: false }),
      signal
    });
    if (!response.ok) throw new Error("provider_request_failed");
    const data = await response.json();
    const reply = data?.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) throw new Error("provider_empty_reply");
    return {
      reply: reply.trim(),
      model: data.model || selectedModel,
      usage: data.usage ? {
        promptTokens: data.usage.prompt_tokens || 0,
        completionTokens: data.usage.completion_tokens || 0,
        totalTokens: data.usage.total_tokens || 0
      } : null
    };
  }

  if (provider === "google") {
    if (!env.GEMINI_API_KEY) throw new Error("provider_not_configured");
    const selectedModel = model || env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL;
    const system = messages.filter(item => item.role === "system").map(item => item.content).join("\n\n");
    const contents = messages.filter(item => item.role !== "system").map(item => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: item.content }]
    }));
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(selectedModel) + ":generateContent", {
      method: "POST",
      headers: { "x-goog-api-key": env.GEMINI_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents,
        ...(webSearch ? { tools: [{ google_search: {} }] } : {}),
        generationConfig: { maxOutputTokens: maxTokens, temperature }
      }),
      signal
    });
    if (!response.ok) throw new Error("provider_request_failed");
    const data = await response.json();
    const reply = Array.isArray(data?.candidates?.[0]?.content?.parts)
      ? data.candidates[0].content.parts.filter(part => typeof part?.text === "string").map(part => part.text).join("\n").trim()
      : "";
    if (!reply) throw new Error("provider_empty_reply");
    const usage = data.usageMetadata;
    const groundingChunks = data?.candidates?.[0]?.groundingMetadata?.groundingChunks;
    const sources = Array.isArray(groundingChunks) ? groundingChunks
      .map(chunk => ({ title: typeof chunk?.web?.title === "string" ? chunk.web.title.trim().slice(0, 160) : "", url: typeof chunk?.web?.uri === "string" ? chunk.web.uri.trim().slice(0, 2048) : "" }))
      .filter(source => source.title && (source.url.startsWith("https://") || source.url.startsWith("http://")))
      .filter((source, index, all) => all.findIndex(item => item.url === source.url) === index)
      .slice(0, 5) : [];
    return {
      reply,
      sources,
      model: selectedModel,
      usage: usage ? {
        promptTokens: usage.promptTokenCount || 0,
        completionTokens: usage.candidatesTokenCount || 0,
        totalTokens: usage.totalTokenCount || 0
      } : null
    };
  }


  if (provider === "anthropic") {
    if (!env.CLAUDE_API_KEY) throw new Error("provider_not_configured");
    const system = messages.filter(item => item.role === "system").map(item => item.content).join("\n\n");
    const conversation = messages.filter(item => item.role !== "system");
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": env.CLAUDE_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json"
      },
      // Claude Sonnet 5.5 rejects temperature, top_p, and top_k with HTTP 400.
      // Keep sampling controls provider-specific instead of forwarding Groq settings.
      body: JSON.stringify({
        model: model || env.CLAUDE_MODEL || CLAUDE_DEFAULT_MODEL,
        max_tokens: maxTokens,
        system,
        messages: conversation
      }),
      signal
    });
    if (!response.ok) throw new Error("provider_request_failed");
    const data = await response.json();
    const reply = Array.isArray(data?.content)
      ? data.content.filter(block => block?.type === "text").map(block => block.text).join("\n").trim()
      : "";
    if (!reply) throw new Error("provider_empty_reply");
    return {
      reply,
      model: data.model || model || env.CLAUDE_MODEL || CLAUDE_DEFAULT_MODEL,
      usage: data.usage ? {
        promptTokens: data.usage.input_tokens || 0,
        completionTokens: data.usage.output_tokens || 0,
        totalTokens: (data.usage.input_tokens || 0) + (data.usage.output_tokens || 0)
      } : null
    };
  }

  if (provider === "deepseek") {
    if (!env.DEEPSEEK_API_KEY) throw new Error("provider_not_configured");
    const selectedModel = model || env.DEEPSEEK_MODEL || DEEPSEEK_DEFAULT_MODEL;
    const response = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + env.DEEPSEEK_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: selectedModel,
        messages,
        max_tokens: maxTokens,
        thinking: { type: thinking ? "enabled" : "disabled" },
        ...(!thinking ? { temperature } : {})
      }),
      signal
    });
    if (!response.ok) throw new Error("provider_request_failed");
    const data = await response.json();
    const reply = data?.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) throw new Error("provider_empty_reply");
    return {
      reply: reply.trim(),
      model: data.model || selectedModel,
      usage: data.usage ? {
        promptTokens: data.usage.prompt_tokens || 0,
        completionTokens: data.usage.completion_tokens || 0,
        totalTokens: data.usage.total_tokens || 0
      } : null
    };
  }

  if (provider !== "groq" || !env.GROQ_API_KEY) throw new Error("provider_not_configured");
  const selectedModel = model || env.GROQ_MODEL || "llama-3.3-70b-versatile";
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.GROQ_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: selectedModel, messages, temperature, max_tokens: maxTokens }),
    signal
  });
  if (!response.ok) throw new Error("provider_request_failed");
  const data = await response.json();
  const reply = data?.choices?.[0]?.message?.content;
  if (typeof reply !== "string" || !reply.trim()) throw new Error("provider_empty_reply");
  return {
    reply: reply.trim(),
    model: data.model || selectedModel,
    usage: data.usage ? {
      promptTokens: data.usage.prompt_tokens || 0,
      completionTokens: data.usage.completion_tokens || 0,
      totalTokens: data.usage.total_tokens || 0
    } : null
  };
}
