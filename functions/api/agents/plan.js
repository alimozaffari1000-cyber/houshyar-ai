import { buildAgentPlan } from "../_lib/agent-plan.js";

const MAX_BODY_BYTES = 8192;
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  }
});

async function readLimitedJson(request) {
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

export async function onRequestPost({ request }) {
  const contentType = (request.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return json({ error: "UNSUPPORTED_MEDIA_TYPE" }, 415);
  }

  const parsed = await readLimitedJson(request);
  if (parsed.error === "BODY_TOO_LARGE") return json({ error: "BODY_TOO_LARGE" }, 413);
  if (parsed.error) return json({ error: "INVALID_JSON" }, 400);

  const body = parsed.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "INVALID_BODY" }, 400);
  }
  if (typeof body.message !== "string" || !body.message.trim()) {
    return json({ error: "MESSAGE_REQUIRED" }, 400);
  }
  if (body.message.length > 6000) {
    return json({ error: "MESSAGE_TOO_LONG" }, 413);
  }

  return json({ plan: buildAgentPlan(body.message) });
}
