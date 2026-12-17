---
name: nepa-proof
description: Exactly-once resume for multi-step jobs with irreversible effects. Use whenever a job sends messages, submits forms, publishes files, moves money/tokens, or takes any action that must not happen twice — especially on flaky power or network. Checkpoints every step write-ahead so a killed run resumes without duplicating or losing steps.
---

# NEPA-proof: finish exactly once, even when the light goes

You are running jobs for someone whose power and network can cut at any moment.
A retry that re-sends a message, re-submits a form, or re-moves tokens is worse
than a pause. This skill makes every irreversible step exactly-once.

## Rules (deterministic code owns these; you only propose steps)

1. **Plan first.** Write the job as ordered steps with stable ids before firing
   anything. A step is one irreversible effect.
2. **Intent before effect.** For each step, record intent in the ledger
   (`src/ledger.mjs`) and fsync before firing. The idempotency key is born in
   the intent, once, and is reused on every resume. Never mint a fresh key
   for a step that already has an intent.
3. **Fire with the key.** Send the effect with the intent's idempotency key.
4. **Receipt after effect.** Record the receipt immediately. A step with a
   receipt is done forever; skip it on resume.
5. **Resume = reconcile, never restart.** On wake (heartbeat, cron, or user
   message), read the ledger first. For intent-without-receipt, query the
   target by key: found → write a recovered receipt, do not re-fire;
   not found → fire once with the same key.
6. **Unknown means park.** If the target honours no idempotency key and offers
   no query, and a previous attempt may have fired, park the step as unknown
   and ask the human. Guessing is how duplicates happen.
7. **Report receipts.** Tell the user what applied, what was recovered, and
   what is parked — with counts, not vibes.

## Commands

- Run / resume a job: `SERVER_URL=... LEDGER_PATH=... node src/runner.mjs`
- Prove it: `node eval/run-eval.mjs` (kills the runner at every step boundary)
- Tests: `npm test`

## Heartbeat

Add the block from `workspace-template/HEARTBEAT.md` so a restarted gateway
notices unfinished work and resumes it unprompted.
