// The demo job: a morning money sweep, the kind of multi-step run George's
// agent does from a phone in Lagos. Every step is irreversible once applied.
export const PLAN = [
  { id: "step-1", type: "send-message",  payload: { to: "team-chat", text: "Morning sweep started" } },
  { id: "step-2", type: "submit-form",   payload: { form: "daily-report", value: 42 } },
  { id: "step-3", type: "publish-file",  payload: { path: "reports/today.md" } },
  { id: "step-4", type: "move-tokens",   payload: { amount: 10, to: "vault" } },
  { id: "step-5", type: "send-email",    payload: { to: "editor@example.com", subject: "Sweep done" } },
  { id: "step-6", type: "create-issue",  payload: { repo: "ops", title: "Follow up sweep" } },
];
export const LEGACY_PLAN = [
  { id: "legacy-1", type: "legacy-webhook", payload: { event: "ping" }, legacy: true },
];
