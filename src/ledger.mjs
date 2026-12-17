// Write-ahead intent ledger: append-only JSONL, hash-chained, fsynced.
// Deterministic code owns the exactly-once decision; the model only proposes steps.
import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, openSync, fsyncSync, closeSync } from "node:fs";

const sha = (s) => createHash("sha256").update(s).digest("hex");

export class Ledger {
  constructor(path) { this.path = path; this.entries = this.#read(); }
  #read() {
    if (!existsSync(this.path)) return [];
    return readFileSync(this.path, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  }
  #append(entry) {
    const prev = this.entries.at(-1)?.hash ?? "GENESIS";
    const body = { seq: this.entries.length, ts: new Date().toISOString(), prev, ...entry };
    body.hash = sha(JSON.stringify(body));
    const fd = openSync(this.path, "a");
    appendFileSync(fd, JSON.stringify(body) + "\n");
    fsyncSync(fd); // intent must hit disk BEFORE the effect fires
    closeSync(fd);
    this.entries.push(body);
    return body;
  }
  verifyChain() {
    let prev = "GENESIS";
    for (const e of this.entries) {
      const { hash, ...rest } = e;
      if (e.prev !== prev || sha(JSON.stringify(rest)) !== hash) return false;
      prev = hash;
    }
    return true;
  }
  intent(step) { // recorded before any irreversible effect; key is born here, once
    const existing = this.entries.find((e) => e.kind === "intent" && e.stepId === step.id);
    if (existing) return existing;
    return this.#append({ kind: "intent", stepId: step.id, type: step.type,
      key: `idem-${step.id}-${randomUUID()}`, payload: step.payload });
  }
  receipt(stepId, detail) {
    if (this.receiptFor(stepId)) return this.receiptFor(stepId);
    return this.#append({ kind: "receipt", stepId, ...detail });
  }
  attempt(stepId) { // for legacy targets: durable "we are about to fire, unknowably"
    if (this.entries.some((e) => e.kind === "attempt" && e.stepId === stepId)) return false;
    this.#append({ kind: "attempt", stepId }); return true;
  }
  parkUnknown(stepId, reason) {
    if (this.entries.some((e) => e.kind === "parked" && e.stepId === stepId)) return;
    return this.#append({ kind: "parked", stepId, reason });
  }
  receiptFor(stepId) { return this.entries.find((e) => e.kind === "receipt" && e.stepId === stepId); }
  intentFor(stepId) { return this.entries.find((e) => e.kind === "intent" && e.stepId === stepId); }
  isParked(stepId) { return this.entries.some((e) => e.kind === "parked" && e.stepId === stepId); }
  pendingSteps(plan) {
    return plan.filter((s) => !this.receiptFor(s.id) && !this.isParked(s.id));
  }
}
