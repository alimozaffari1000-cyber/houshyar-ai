import test from "node:test";
import { request as httpRequest } from "node:http";
import assert from "node:assert/strict";
import { createApiServer } from "../server/app.js";

async function withServer(env, run) {
  const server = createApiServer({ env: { ...env, PORT: "0" } });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test("HTTP server enforces bounded request and socket timeouts", () => {
  const server = createApiServer({ env: {} });
  assert.equal(server.headersTimeout, 15_000);
  assert.equal(server.requestTimeout, 30_000);
  assert.equal(server.timeout, 35_000);
  assert.equal(server.keepAliveTimeout, 5_000);
});

test("health endpoint is available without enabling chat", async () => {
  await withServer({}, async base => {
    const response = await fetch(base + "/healthz");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { service: "Houshyar Node API", status: "ok" });
  });
});

test("chat endpoint is disabled by default", async () => {
  await withServer({ ALLOWED_ORIGINS: "https://houshyar-ai.pages.dev" }, async base => {
    const response = await fetch(base + "/api/chat", {
      method: "POST",
      headers: { Origin: "https://houshyar-ai.pages.dev", "Content-Type": "application/json" },
      body: JSON.stringify({ message: "سلام" })
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("access-control-allow-origin"), "https://houshyar-ai.pages.dev");
    assert.equal((await response.json()).error, "CHAT_API_DISABLED");
  });
});

test("chat endpoint rejects unapproved origins", async () => {
  await withServer({ CHAT_API_ENABLED: "true", ALLOWED_ORIGINS: "https://houshyar-ai.pages.dev" }, async base => {
    const response = await fetch(base + "/api/chat", {
      method: "POST",
      headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
      body: JSON.stringify({ message: "سلام" })
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, "ORIGIN_NOT_ALLOWED");
  });
});

test("chat endpoint supports CORS preflight only for an allowlisted origin", async () => {
  await withServer({ ALLOWED_ORIGINS: "https://houshyar-ai.pages.dev" }, async base => {
    const response = await fetch(base + "/api/chat", {
      method: "OPTIONS",
      headers: { Origin: "https://houshyar-ai.pages.dev", "Access-Control-Request-Method": "POST" }
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("access-control-allow-origin"), "https://houshyar-ai.pages.dev");
  });
});

test("chat endpoint applies the per-minute request limit", async () => {
  await withServer({
    CHAT_API_ENABLED: "true",
    CHAT_RATE_LIMIT_PER_MINUTE: "1",
    ALLOWED_ORIGINS: "https://houshyar-ai.pages.dev"
  }, async base => {
    const send = () => fetch(base + "/api/chat", {
      method: "POST",
      headers: { Origin: "https://houshyar-ai.pages.dev", "Content-Type": "application/json" },
      body: JSON.stringify({ message: "سلام" })
    });
    const first = await send();
    assert.equal(first.status, 503); // No provider keys are configured in this isolated test.
    assert.equal((await first.json()).error, "AI_NOT_CONFIGURED");
    const second = await send();
    assert.equal(second.status, 429);
    assert.equal((await second.json()).error, "RATE_LIMITED");
  });
});

function sendIncompleteRequest(port, headers, bodyChunk) {
  return new Promise((resolve, reject) => {
    const req = httpRequest({
      host: "127.0.0.1",
      port,
      path: "/api/chat",
      method: "POST",
      headers: {
        Origin: "https://houshyar-ai.pages.dev",
        "Content-Type": "application/json",
        ...headers
      }
    }, response => {
      response.resume();
      response.on("end", () => resolve({
        status: response.statusCode,
        connection: response.headers.connection
      }));
    });
    req.setTimeout(3000, () => req.destroy(new Error("request timed out")));
    req.on("error", reject);
    if (bodyChunk) req.write(bodyChunk);
    else req.flushHeaders();
    // Intentionally leave the request body open to verify early rejection.
  });
}

test("oversized declared bodies are rejected without draining the upload", async () => {
  await withServer({
    CHAT_API_ENABLED: "true",
    ALLOWED_ORIGINS: "https://houshyar-ai.pages.dev"
  }, async base => {
    const port = Number(new URL(base).port);
    const result = await sendIncompleteRequest(port, { "Content-Length": String(32 * 1024 + 1) });
    assert.equal(result.status, 413);
    assert.equal(result.connection, "close");
  });
});

test("oversized chunked bodies are rejected as soon as the limit is crossed", async () => {
  await withServer({
    CHAT_API_ENABLED: "true",
    ALLOWED_ORIGINS: "https://houshyar-ai.pages.dev"
  }, async base => {
    const port = Number(new URL(base).port);
    const result = await sendIncompleteRequest(port, {}, Buffer.alloc(32 * 1024 + 1, 97));
    assert.equal(result.status, 413);
    assert.equal(result.connection, "close");
  });
});
