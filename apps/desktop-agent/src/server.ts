import Fastify from "fastify";
import websocket from "@fastify/websocket";
import { readFileSync } from "node:fs";
import { config } from "./config.js";
import { requireToken } from "./security/auth.js";
import { getMetrics } from "./modules/pc-monitor.js";
import { getCodexSummary } from "./modules/codex.js";
import { listShortcuts, runShortcut } from "./modules/shortcuts.js";
import { insertReport, getReports } from "./database/db.js";

const app = Fastify({
  logger: true,
  ...(config.transport === "wifi" ? {
    https: {
      key: readFileSync(config.tlsKey!),
      cert: readFileSync(config.tlsCert!)
    }
  } : {})
});

await app.register(websocket);
app.get("/api/v1/health", async () => ({ ok: true, name: "PhoneBox Lite Agent" }));

app.addHook("preHandler", async (request, reply) => {
  if (request.url === "/api/v1/health") return;
  await requireToken(request, reply);
});

app.get("/api/v1/metrics", async () => {
  const metrics = await getMetrics();
  insertReport.run(metrics.timestamp, metrics.cpuPercent, metrics.memoryPercent);
  return metrics;
});
app.get("/api/v1/codex/summary", async () => getCodexSummary());
app.get("/api/v1/shortcuts", async () => listShortcuts());
app.post<{ Params: { id: string } }>("/api/v1/shortcuts/:id", async (request, reply) => {
  const ok = runShortcut(request.params.id);
  return ok ? { ok: true } : reply.code(404).send({ error: "unknown_shortcut" });
});
app.get("/api/v1/reports", async () => getReports.all());

app.get("/api/v1/live", { websocket: true }, (socket, request) => {
  // Authenticate immediately after upgrade; close unauthenticated sockets.
  let authenticated = false;
  const timer = setTimeout(() => { if (!authenticated) socket.close(1008, "auth required"); }, 3000);
  socket.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (!authenticated && msg.type === "auth" && msg.token === config.token) {
        authenticated = true;
        clearTimeout(timer);
        socket.send(JSON.stringify({ type: "ready" }));
      }
    } catch { socket.close(1008, "invalid message"); }
  });
  const interval = setInterval(async () => {
    if (!authenticated) return;
    try { socket.send(JSON.stringify({ type: "metrics", data: await getMetrics() })); }
    catch { /* transient metric read error */ }
  }, 2500);
  socket.on("close", () => { clearTimeout(timer); clearInterval(interval); });
});

await app.listen({ host: config.host, port: config.port });
