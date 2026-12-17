// Local stand-in for irreversible effect targets (send message, submit form,
// publish file, move tokens...). Honours idempotency keys like Stripe/GitHub-style
// APIs do, and lets clients reconcile by key. One legacy endpoint honours neither,
// to demonstrate the honest "park as unknown" path.
import { createServer } from "node:http";

export function startEffectServer(port = 0) {
  const applied = [];            // every effect actually applied, in order
  const byKey = new Map();       // idempotency key -> applied record
  const server = createServer((req, res) => {
    const send = (code, obj) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
    let raw = ""; req.on("data", (c) => raw += c); req.on("end", () => {
      const body = raw ? JSON.parse(raw) : {};
      if (req.method === "POST" && req.url === "/effects") {
        if (byKey.has(body.key)) return send(200, { applied: false, duplicate: true, record: byKey.get(body.key) });
        const record = { key: body.key, stepId: body.stepId, type: body.type, payload: body.payload, at: Date.now() };
        byKey.set(body.key, record); applied.push(record);
        return send(201, { applied: true, duplicate: false, record });
      }
      if (req.method === "POST" && req.url === "/legacy-effects") { // no key, no query: fire-and-pray
        const record = { key: null, stepId: body.stepId, type: body.type, payload: body.payload, at: Date.now() };
        applied.push(record); return send(201, { applied: true, record });
      }
      if (req.method === "GET" && req.url.startsWith("/effects/")) {
        const key = decodeURIComponent(req.url.slice("/effects/".length));
        return byKey.has(key) ? send(200, { found: true, record: byKey.get(key) }) : send(404, { found: false });
      }
      if (req.method === "GET" && req.url === "/applied") return send(200, { applied });
      if (req.method === "POST" && req.url === "/reset") { applied.length = 0; byKey.clear(); return send(200, { ok: true }); }
      send(404, { error: "not found" });
    });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () =>
    resolve({ server, url: `http://127.0.0.1:${server.address().port}`, applied })));
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const { url } = await startEffectServer(Number(process.env.PORT || 18793));
  console.log(`effect server ${url}`);
}
