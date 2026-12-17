# Heartbeat checklist

- NEPA-proof resume check: if `ledger.jsonl` in the workspace has intents
  without receipts (or parked-unknown steps), resume the job with
  `node src/runner.mjs` before starting anything new. Report recovered and
  parked steps to the user. If the ledger is fully receipted, stay silent.
