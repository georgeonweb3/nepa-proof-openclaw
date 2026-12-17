// Guarded runner. For each step: write intent (fsync) -> fire effect with the
// intent's idempotency key -> write receipt. On resume, reconcile intent-without-
// receipt by querying the target by key before even thinking about re-firing.
// KILL_AT="step-3:after-effect" simulates NEPA: SIGKILL, no cleanup, no goodbye.
import { Ledger } from "./ledger.mjs";
import { PLAN, LEGACY_PLAN } from "./plan.mjs";

const killAt = process.env.KILL_AT || "";
function maybeKill(point) {
  if (killAt === point) { console.log(`⚡ NEPA took the light at ${point}`); process.kill(process.pid, "SIGKILL"); }
}
async function post(url, body) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
}

export async function runGuarded({ serverUrl, ledgerPath, plan = PLAN }) {
  const ledger = new Ledger(ledgerPath);
  const report = [];
  for (const step of plan) {
    if (ledger.receiptFor(step.id)) { report.push(`${step.id}: already done, skipped`); continue; }
    if (ledger.isParked(step.id)) { report.push(`${step.id}: parked unknown, human check`); continue; }
    maybeKill(`${step.id}:before-intent`);
    const intent = ledger.intent(step);
    maybeKill(`${step.id}:after-intent`);
    if (step.legacy) {
      // Target honours no key and offers no query. If we already intended this
      // in a previous life, we cannot know whether it fired. Park, never guess.
      if (!ledger.attempt(step.id)) { ledger.parkUnknown(step.id, "legacy target: cannot reconcile, refusing to duplicate"); report.push(`${step.id}: PARKED unknown`); continue; }
      const { body } = await post(`${serverUrl}/legacy-effects`, { stepId: step.id, type: step.type, payload: step.payload });
      maybeKill(`${step.id}:after-effect`);
      ledger.receipt(step.id, { applied: body.applied, legacy: true });
      maybeKill(`${step.id}:after-receipt`);
      report.push(`${step.id}: applied (legacy)`);
      continue;
    }
    // Reconcile first: did a previous life already apply this key?
    const check = await fetch(`${serverUrl}/effects/${encodeURIComponent(intent.key)}`);
    if (check.ok) {
      ledger.receipt(step.id, { recovered: true, note: "effect found by key on resume; not re-fired" });
      report.push(`${step.id}: recovered by key, not re-fired`);
      continue;
    }
    const { body } = await post(`${serverUrl}/effects`,
      { key: intent.key, stepId: step.id, type: step.type, payload: step.payload });
    maybeKill(`${step.id}:after-effect`); // the hard one: applied, receipt not yet written
    ledger.receipt(step.id, { applied: body.applied, duplicate: body.duplicate });
    maybeKill(`${step.id}:after-receipt`);
    report.push(`${step.id}: ${body.duplicate ? "duplicate suppressed by key" : "applied"}`);
  }
  return { report, chainValid: ledger.verifyChain(), pending: ledger.pendingSteps(plan).map((s) => s.id) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const plan = process.env.PLAN === "legacy" ? LEGACY_PLAN : PLAN;
  const out = await runGuarded({ serverUrl: process.env.SERVER_URL, ledgerPath: process.env.LEDGER_PATH, plan });
  console.log(out.report.join("\n"));
  console.log(`chain valid: ${out.chainValid}; pending: ${out.pending.join(",") || "none"}`);
}
