import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Ledger } from "../src/ledger.mjs";
import { startEffectServer } from "../src/effect-server.mjs";
import { runGuarded } from "../src/runner.mjs";
import { runEval } from "../eval/run-eval.mjs";

test("ledger intent is born once and chain verifies", () => {
  const dir = mkdtempSync(join(tmpdir(), "nepa-"));
  const l = new Ledger(join(dir, "l.jsonl"));
  const a = l.intent({ id: "s1", type: "x", payload: {} });
  const b = l.intent({ id: "s1", type: "x", payload: {} });
  assert.equal(a.key, b.key);
  l.receipt("s1", { applied: true });
  assert.equal(l.verifyChain(), true);
  assert.equal(new Ledger(join(dir, "l.jsonl")).verifyChain(), true);
});

test("guarded run applies each step once; second run is a no-op", async () => {
  const { server, url, applied } = await startEffectServer(0);
  const dir = mkdtempSync(join(tmpdir(), "nepa-"));
  const ledgerPath = join(dir, "l.jsonl");
  await runGuarded({ serverUrl: url, ledgerPath });
  const again = await runGuarded({ serverUrl: url, ledgerPath });
  assert.equal(applied.length, 6);
  assert.match(again.report.join("\n"), /already done/);
  server.close();
});

test("adversary eval: guarded 0 duplicates 0 lost; naive duplicates", async () => {
  const r = await runEval();
  assert.equal(r.guarded.duplicates, 0);
  assert.equal(r.guarded.lost, 0);
  assert.ok(r.naive.duplicates > 0, `naive duplicates=${r.naive.duplicates}`);
  const hard = r.legacy.find((l) => l.killAt.endsWith("after-effect"));
  assert.equal(hard.duplicates, 0);
  assert.equal(hard.parked, true);
});
