import { buildAgentPlan } from "../_lib/agent-plan.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  }
});

export async function onRequestPost({ request }) {
  const contentType = (request.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return json({ error: "UNSUPPORTED_MEDIA_TYPE" }, 415);
  }

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > 8192) {
    return json({ error: "BODY_TOO_LARGE" }, 413);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "INVALID_JSON" }, 400);
  }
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
