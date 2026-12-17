// Adversary eval: kill the runner at every step boundary and mid-effect,
// resume it, and count what the effect server actually applied.
// duplicates = applied effects beyond the first per logical step
// lost       = logical steps never applied after resume completes
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { startEffectServer } from "../src/effect-server.mjs";
import { PLAN, LEGACY_PLAN } from "../src/plan.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const POINTS = ["before-intent", "after-intent", "after-effect", "after-receipt"];

function run(script, env) {
  return new Promise((resolve) => {
    const p = spawn("node", [join(root, "src", script)], { env: { ...process.env, ...env }, stdio: "pipe" });
    let out = ""; p.stdout.on("data", (d) => out += d); p.stderr.on("data", (d) => out += d);
    p.on("close", (code, signal) => resolve({ code, signal, out }));
  });
}
async function counts(serverUrl, plan) {
  const { applied } = await (await fetch(`${serverUrl}/applied`)).json();
  let duplicates = 0, lost = 0;
  for (const s of plan) {
    const n = applied.filter((a) => a.stepId === s.id).length;
    if (n === 0) lost++; else duplicates += n - 1;
  }
  return { duplicates, lost, appliedTotal: applied.length };
}

export async function runEval() {
  const { server, url } = await startEffectServer(0);
  const rows = [];
  for (const mode of ["naive", "guarded"]) {
    for (const step of PLAN) for (const point of POINTS) {
      await fetch(`${url}/reset`, { method: "POST" });
      const dir = mkdtempSync(join(tmpdir(), "nepa-"));
      const env = { SERVER_URL: url, LEDGER_PATH: join(dir, "ledger.jsonl"), KILL_AT: `${step.id}:${point}` };
      const script = mode === "naive" ? "naive-runner.mjs" : "runner.mjs";
      const killed = await run(script, env);
      const resumed = await run(script, { ...env, KILL_AT: "" });
      const c = await counts(url, PLAN);
      rows.push({ mode, killAt: `${step.id}:${point}`, killedBy: killed.signal || killed.code, ...c });
      rmSync(dir, { recursive: true, force: true });
    }
  }
  // Legacy target: no idempotency, no query. Guarded must park, never duplicate.
  const legacy = [];
  for (const point of POINTS) {
    await fetch(`${url}/reset`, { method: "POST" });
    const dir = mkdtempSync(join(tmpdir(), "nepa-"));
    const env = { SERVER_URL: url, LEDGER_PATH: join(dir, "ledger.jsonl"), PLAN: "legacy", KILL_AT: `legacy-1:${point}` };
    await run("runner.mjs", env);
    const resumed = await run("runner.mjs", { ...env, KILL_AT: "" });
    const c = await counts(url, LEGACY_PLAN);
    legacy.push({ killAt: `legacy-1:${point}`, ...c, parked: /PARKED|parked/.test(resumed.out) });
    rmSync(dir, { recursive: true, force: true });
  }
  server.close();
  const sum = (mode, k) => rows.filter((r) => r.mode === mode).reduce((a, r) => a + r[k], 0);
  return { rows, legacy, scenarios: PLAN.length * POINTS.length,
    naive: { duplicates: sum("naive", "duplicates"), lost: sum("naive", "lost") },
    guarded: { duplicates: sum("guarded", "duplicates"), lost: sum("guarded", "lost") } };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await runEval();
  console.log(`Kill scenarios: ${r.scenarios} (${PLAN.length} steps x ${POINTS.length} kill points), each killed with SIGKILL then resumed`);
  console.log(`| runner | duplicates | lost steps |`);
  console.log(`|---|---|---|`);
  console.log(`| naive retry-from-scratch | ${r.naive.duplicates} | ${r.naive.lost} |`);
  console.log(`| NEPA-proof guarded resume | ${r.guarded.duplicates} | ${r.guarded.lost} |`);
  console.log(`\nLegacy target (no idempotency key, no query):`);
  for (const l of r.legacy) console.log(`  kill at ${l.killAt}: duplicates=${l.duplicates} lost=${l.lost} parked=${l.parked}`);
  if (process.env.JSON) console.log(JSON.stringify(r, null, 2));
}
