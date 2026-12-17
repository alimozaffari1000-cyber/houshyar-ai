import { createServer } from "node:http";
import { onRequestGet, onRequestPost } from "../functions/api/chat.js";

const MAX_BODY_BYTES = 32 * 1024;
const RATE_WINDOW_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RATE_BUCKETS = 10_000;

function json(res, status, body, headers = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Length": Buffer.byteLength(payload),
    ...headers
  });
  res.end(payload);
}

function allowedOrigins(env) {
  return new Set(String(env.ALLOWED_ORIGINS || "").split(",").map(value => value.trim()).filter(Boolean));
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "600",
    "Vary": "Origin"
  };
}

function clientKey(req, trustProxy) {
  if (trustProxy) {
    // Render's trusted proxy appends the client address to X-Forwarded-For.
    // Use the right-most entry; never trust this header unless TRUST_PROXY=true.
    const forwarded = String(req.headers["x-forwarded-for"] || "").split(",").map(value => value.trim()).filter(Boolean);
    if (forwarded.length) return forwarded[forwarded.length - 1].slice(0, 100);
  }
  return String(req.socket.remoteAddress || "unknown").slice(0, 100);
}

function createRateLimiter(env) {
  const buckets = new Map();
  const perMinute = Math.max(1, Math.min(120, Number(env.CHAT_RATE_LIMIT_PER_MINUTE) || 20));
  const perDay = Math.max(1, Math.min(5000, Number(env.CHAT_DAILY_LIMIT) || 100));
  const trustProxy = env.TRUST_PROXY === "true";

  return function consume(req, now = Date.now()) {
    const key = clientKey(req, trustProxy);
    let bucket = buckets.get(key);
    if (!bucket) {
      if (buckets.size >= MAX_RATE_BUCKETS) {
        for (const [candidate, value] of buckets) {
          if (now - value.dayStart >= DAY_MS) buckets.delete(candidate);
        }
      }
      if (buckets.size >= MAX_RATE_BUCKETS) return { allowed: false, retryAfter: 60, reason: "capacity" };
      bucket = { minuteStart: now, minuteCount: 0, dayStart: now, dayCount: 0 };
      buckets.set(key, bucket);
    }
    if (now - bucket.minuteStart >= RATE_WINDOW_MS) {
      bucket.minuteStart = now;
      bucket.minuteCount = 0;
    }
    if (now - bucket.dayStart >= DAY_MS) {
      bucket.dayStart = now;
      bucket.dayCount = 0;
    }
    if (bucket.minuteCount >= perMinute) {
      return { allowed: false, retryAfter: Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - bucket.minuteStart)) / 1000)), reason: "minute" };
    }
    if (bucket.dayCount >= perDay) {
      return { allowed: false, retryAfter: Math.max(1, Math.ceil((DAY_MS - (now - bucket.dayStart)) / 1000)), reason: "day" };
    }
    bucket.minuteCount += 1;
    bucket.dayCount += 1;
    return { allowed: true };
  };
}

function readBody(req) {
  return new Promise(resolve => {
    const declared = Number(req.headers["content-length"]);
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      req.pause();
      resolve({ error: "BODY_TOO_LARGE" });
      return;
    }
    const chunks = [];
    let size = 0;
    let settled = false;
    req.on("data", chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        settled = true;
        chunks.length = 0;
        req.pause();
        resolve({ error: "BODY_TOO_LARGE" });
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!settled) resolve({ body: Buffer.concat(chunks).toString("utf8") });
    });
    req.on("error", () => {
      if (!settled) resolve({ error: "REQUEST_BODY_UNAVAILABLE" });
    });
    req.on("aborted", () => {
      if (!settled) resolve({ error: "REQUEST_BODY_UNAVAILABLE" });
    });
  });
}

function createRuntimeEnv(source) {
  // D1 and Workers AI bindings do not exist on Render. Keep those features
  // explicitly disabled rather than accidentally enabling incompatible paths.
  return {
    ...source,
    DB: undefined,
    AI: undefined,
    AUTH_ENABLED: "false",
    CHAT_QUOTA_ENABLED: "false",
    CHAT_RATE_LIMIT_ENABLED: "false"
  };
}

export function createApiServer({ env = process.env } = {}) {
  const origins = allowedOrigins(env);
  const consumeRateLimit = createRateLimiter(env);
  const runtimeEnv = createRuntimeEnv(env);

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    if (url.pathname === "/healthz" && req.method === "GET") {
      return json(res, 200, { service: "Houshyar Node API", status: "ok" });
    }

    if (url.pathname !== "/api/chat") {
      return json(res, 404, { error: "NOT_FOUND" });
    }

    const origin = req.headers.origin;
    if (!origin || !origins.has(origin)) {
      return json(res, 403, { error: "ORIGIN_NOT_ALLOWED" });
    }
    const cors = corsHeaders(origin);

    if (req.method === "OPTIONS") {
      res.writeHead(204, cors);
      return res.end();
    }

    if (env.CHAT_API_ENABLED !== "true") {
      return json(res, 503, { error: "CHAT_API_DISABLED", message: "سرویس آزمایشی هنوز فعال نشده است." }, cors);
    }

    if (req.method === "GET") {
      const response = await onRequestGet({ env: runtimeEnv });
      const headers = Object.fromEntries(response.headers.entries());
      return res.writeHead(response.status, { ...headers, ...cors }).end(await response.text());
    }

    if (req.method !== "POST") {
      return json(res, 405, { error: "METHOD_NOT_ALLOWED" }, { ...cors, Allow: "GET, POST, OPTIONS" });
    }

    const rate = consumeRateLimit(req);
    if (!rate.allowed) {
      return json(res, 429, { error: "RATE_LIMITED", message: "تعداد درخواست‌ها بیش از حد مجاز است." }, { ...cors, "Retry-After": String(rate.retryAfter) });
    }

    const contentType = String(req.headers["content-type"] || "").split(";", 1)[0].trim().toLowerCase();
    if (contentType !== "application/json") {
      return json(res, 415, { error: "UNSUPPORTED_MEDIA_TYPE" }, cors);
    }
    const parsed = await readBody(req);
    if (parsed.error) {
      res.once("finish", () => req.socket.destroy());
      return json(res, 413, { error: parsed.error }, { ...cors, Connection: "close" });
    }

    const controller = new AbortController();
    req.on("aborted", () => controller.abort("client_disconnected"));
    res.on("close", () => {
      if (!res.writableEnded) controller.abort("client_disconnected");
    });

    try {
      const headers = new Headers();
      for (const key of ["content-type", "content-length", "cookie", "origin"]) {
        const value = req.headers[key];
        if (typeof value === "string") headers.set(key, value);
      }
      const request = new Request("https://houshyar-render.internal/api/chat", {
        method: "POST",
        headers,
        body: parsed.body,
        signal: controller.signal
      });
      const response = await onRequestPost({ request, env: runtimeEnv });
      const responseHeaders = Object.fromEntries(response.headers.entries());
      const responseBody = await response.text();
      return res.writeHead(response.status, {
        ...responseHeaders,
        ...cors,
        "Content-Length": Buffer.byteLength(responseBody)
      }).end(responseBody);
    } catch {
      if (!res.headersSent) return json(res, 500, { error: "INTERNAL_ERROR" }, cors);
      res.destroy();
    }
  });

  // Bound slow headers, incomplete request bodies, and idle sockets.
  // requestTimeout limits the total time allowed to receive a complete request.
  server.headersTimeout = 15_000;
  server.requestTimeout = 30_000;
  server.timeout = 35_000;
  server.keepAliveTimeout = 5_000;
  return server;
}
