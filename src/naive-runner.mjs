// Naive baseline: what most agent retries do. No ledger, fresh random key per
// attempt, and on restart the whole job runs again from step 1.
import { randomUUID } from "node:crypto";
import { PLAN } from "./plan.mjs";
const killAt = process.env.KILL_AT || "";
function maybeKill(point) {
  if (killAt === point) { console.log(`⚡ NEPA took the light at ${point}`); process.kill(process.pid, "SIGKILL"); }
}
export async function runNaive({ serverUrl, plan = PLAN }) {
  for (const step of plan) {
    maybeKill(`${step.id}:before-intent`);
    maybeKill(`${step.id}:after-intent`);
    await fetch(`${serverUrl}/effects`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: `naive-${randomUUID()}`, stepId: step.id, type: step.type, payload: step.payload }) });
    maybeKill(`${step.id}:after-effect`);
    maybeKill(`${step.id}:after-receipt`);
    console.log(`${step.id}: applied`);
  }
}
if (import.meta.url === `file://${process.argv[1]}`) {
  await runNaive({ serverUrl: process.env.SERVER_URL });
}
