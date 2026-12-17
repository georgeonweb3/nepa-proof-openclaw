# NEPA-proof OpenClaw

**NEPA took the light mid-task. My agent finished the job exactly once.**

I build from a phone in Lagos. No PC. Power and network cuts are not edge cases
here; they are Tuesday. When an agent run dies halfway through a job that sends
messages, submits forms, and moves tokens, the usual fix — retry the whole job —
sends everything twice. I measured it:

Killed the runner with SIGKILL at every step boundary and mid-effect
(6 steps × 4 kill points = 24 scenarios), then resumed:

| runner | duplicate actions | lost steps |
|---|---|---|
| naive retry-from-scratch | **72** | 0 |
| NEPA-proof guarded resume | **0** | **0** |

Reproduce it: `npm run eval` (about 20 seconds, no API keys, no network).

## How it works

An OpenClaw skill (`skill/SKILL.md`) plus a deterministic checkpoint ledger.
The model proposes steps; code owns the exactly-once decision.

1. **Intent before effect** — each step is written to an append-only,
   hash-chained ledger and fsynced *before* it fires. The idempotency key is
   born in that intent, once.
2. **Fire with the key** — the effect target dedupes by key.
3. **Receipt after effect** — a receipted step is done forever.
4. **Resume reconciles, never restarts** — intent without receipt? Query the
   target by key. Found: write a recovered receipt, don't re-fire. Not found:
   fire once with the same key. This covers the hard case: killed *after* the
   effect applied but *before* the receipt was written.
5. **Heartbeat resume** — `workspace-template/HEARTBEAT.md` makes a restarted
   OpenClaw gateway notice unfinished work and resume it unprompted.

## The honest weakness

Exactly-once needs a target that honours idempotency keys or can be queried by
key (Stripe-style APIs, many form/message APIs). For a legacy target that does
neither, no client-side trick can distinguish "fired, then died" from "died
before firing" — so NEPA-proof **parks the step as unknown and asks the human**
instead of guessing. In the eval's legacy scenario, killed after-effect:
0 duplicates, step parked, exactly as designed. A duplicate is worse than a pause.

## What is real and what is not

| layer | real or simulated |
|---|---|
| Kill signal | Real SIGKILL, no cleanup handlers |
| Ledger | Real file, fsync before effect, hash chain verified in tests |
| Effect target | Local server standing in for message/form/token APIs; honours idempotency keys and key queries like real APIs do |
| Job steps | A realistic morning-sweep plan (message, form, publish, token move, email, issue); effects applied to the local server, not to live services |
| OpenClaw agent | Real: OpenClaw 2026.12.13, skill installed and visible to the model, live kill/resume session 2026-12-17 (step-3 recovered by key, 6/6 exactly once, chain valid). Demo video shows the eval; session transcript in the DEV post |
| Money | None moved. $0 spent building this |

## Run it

```bash
npm test        # 3 tests, includes the full adversary eval
npm run eval    # the 24-scenario kill table above
```

Install the skill into OpenClaw by copying `skill/` into your workspace skills
folder and adding the heartbeat block. Then give your agent a multi-step job
with irreversible steps and pull the plug whenever you like.

## Why

Agents are being sold as autonomous, but autonomy that duplicates your
messages every time the light blinks is not autonomy, it's a liability.
Exactly-once is a solved shape in distributed systems; this brings it to
personal agents, for the people whose infrastructure needs it most.
