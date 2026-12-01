import { listAgents } from "./_lib/agent-router.js";

export async function onRequestGet() {
  return new Response(JSON.stringify({
    service: "Houshyar specialist catalog",
    executionMode: "single_model_or_opt_in_two_pass_review",
    collaboration: { enabled: true, mode: "sequential_specialist_review", modelCalls: 2, requiresExplicitOptIn: true },
    autonomousTools: false,
    agents: listAgents()
  }), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
