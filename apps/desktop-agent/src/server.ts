import Fastify, { type FastifyInstance } from "fastify";
import websocket from "@fastify/websocket";
import cors from "@fastify/cors";
import { readFileSync } from "node:fs";
import { config } from "./config.js";
import { isValidToken, requireToken } from "./security/auth.js";
import { getMetrics, getReportMetrics } from "./modules/pc-monitor.js";
import { analyzeReports, type StoredReport } from "./modules/report-analysis.js";
import { runWifiSpeedTest } from "./modules/wifi-speed-test.js";
import { getCodexSummary } from "./modules/codex.js";
import { isPairingCodeRedeemed, redeemPairingCode } from "./modules/pairing.js";
import { createCustomShortcut, getShortcutTargetError, listAvailableApplications, listShortcuts, removeCustomShortcut, runShortcut } from "./modules/shortcuts.js";
import { getAudit, insertAudit, insertReport, getReports } from "./database/db.js";

const requestWindows = new Map<string, { count: number; resetAt: number }>();

export async function buildApp(): Promise<FastifyInstance> {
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
  await app.register(cors, {
    origin: ["http://localhost:8081", "http://127.0.0.1:8081"]
  });
  app.get("/api/v1/health", async () => ({ ok: true, name: "DeskBox Agent" }));

  app.addHook("preHandler", async (request, reply) => {
    if (request.url === "/api/v1/health" || request.url === "/api/v1/live") return;
    const key = request.ip;
    const now = Date.now();
    const window = requestWindows.get(key);
    if (!window || now >= window.resetAt) {
      requestWindows.set(key, { count: 1, resetAt: now + 60000 });
    } else {
      window.count += 1;
      if (window.count > 120) {
        insertAudit.run(new Date().toISOString(), "request_rate_limited", "denied", key);
        return reply.code(429).send({ error: "rate_limited" });
      }
    }
    if (request.url === "/api/v1/pairing/exchange" || request.url === "/api/v1/pairing/status") return;
    await requireToken(request, reply);
    if (reply.statusCode === 401) {
      insertAudit.run(new Date().toISOString(), request.url, "denied", key);
    }
  });

  app.post<{ Body: { code?: unknown } }>("/api/v1/pairing/exchange", async (request, reply) => {
    const token = redeemPairingCode(request.body?.code);
    if (!token) {
      return reply.code(400).send({ error: "invalid_pairing_code", message: "The pairing code is invalid, expired, or already used." });
    }
    insertAudit.run(new Date().toISOString(), "pairing_exchange", "success", request.ip);
    return { token };
  });

  app.post<{ Body: { code?: unknown } }>("/api/v1/pairing/status", async request => {
    return { paired: isPairingCodeRedeemed(request.body?.code) };
  });

  app.get("/api/v1/metrics", async () => {
    return getMetrics();
  });
  app.post("/api/v1/speed-test", async (request, reply) => {
    try {
      const result = await runWifiSpeedTest();
      insertAudit.run(new Date().toISOString(), "wifi_speed_test", "success", request.ip);
      return result;
    } catch (error) {
      app.log.warn({ err: error }, "Wi-Fi speed test failed");
      insertAudit.run(new Date().toISOString(), "wifi_speed_test", "failed", request.ip);
      const errorCode = error instanceof Error && "code" in error ? String(error.code) : "";
      const message = ["EACCES", "ECONNREFUSED", "ENETUNREACH", "ETIMEDOUT"].includes(errorCode)
        ? "Could not reach the speed-test service over Wi-Fi. Check the Wi-Fi connection and firewall, then try again."
        : error instanceof Error ? error.message : "The Wi-Fi speed test failed.";
      return reply.code(502).send({
        error: "speed_test_failed",
        message
      });
    }
  });
  app.get("/api/v1/codex/summary", async () => getCodexSummary());
  app.get("/api/v1/shortcuts", async () => listShortcuts());
  app.get("/api/v1/shortcuts/apps", async () => listAvailableApplications());
  app.post<{ Body: { kind: "application" | "folder" | "url"; label: string; target: string } }>(
    "/api/v1/shortcuts",
    async (request, reply) => {
      const shortcut = createCustomShortcut(request.body);
      if (shortcut) insertAudit.run(new Date().toISOString(), "shortcut_create", "success", request.ip);
      if (shortcut) return reply.code(201).send(shortcut);
      const { kind, label, target } = request.body;
      const message = !label?.trim() || label.trim().length > 80
        ? "Enter a name between 1 and 80 characters."
        : getShortcutTargetError(kind, target ?? "") ?? "The shortcut could not be saved.";
      return reply.code(400).send({ error: "invalid_shortcut", message });
    }
  );
  app.post<{ Params: { id: string } }>("/api/v1/shortcuts/:id", async (request, reply) => {
    const ok = runShortcut(request.params.id);
    insertAudit.run(new Date().toISOString(), `shortcut_run:${request.params.id}`, ok ? "success" : "failed", request.ip);
    return ok ? { ok: true } : reply.code(404).send({ error: "unknown_shortcut" });
  });
  app.delete<{ Params: { id: string } }>("/api/v1/shortcuts/:id", async (request, reply) => {
    const removed = removeCustomShortcut(request.params.id);
    insertAudit.run(new Date().toISOString(), `shortcut_delete:${request.params.id}`, removed ? "success" : "failed", request.ip);
    return removed ? { ok: true } : reply.code(404).send({ error: "shortcut_not_found" });
  });
  app.get("/api/v1/reports", async () =>
    analyzeReports(getReports.all() as StoredReport[])
  );
  app.get("/api/v1/audit", async () => getAudit.all());
  app.get<{ Querystring: { format?: "json" | "csv" } }>(
    "/api/v1/reports/export",
    async (request, reply) => {
      const rows = analyzeReports(getReports.all() as StoredReport[]);
      if (request.query.format === "csv") {
        const header = "timestamp,cpuPercent,memoryPercent,diskPercent,uptimeSeconds,anomalies";
        const lines = rows.map(row =>
          [
            row.timestamp,
            row.cpuPercent,
            row.memoryPercent,
            row.diskPercent ?? "",
            row.uptimeSeconds ?? "",
            row.anomalies.map(anomaly => `${anomaly.metric}:${anomaly.value}%`).join("|")
          ].join(",")
        );
        reply.header("Content-Type", "text/csv");
        return `${header}\n${lines.join("\n")}`;
      }
      reply.header("Content-Type", "application/json");
      return rows;
    }
  );

  app.get("/api/v1/live", { websocket: true }, (socket) => {
    let authenticated = false;
    let sendingMetrics = false;
    const timer = setTimeout(() => { if (!authenticated) socket.close(1008, "auth required"); }, 3000);
    socket.on("message", (raw: Buffer | string) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (!authenticated && msg.type === "auth" && isValidToken(msg.token)) {
          authenticated = true;
          clearTimeout(timer);
          socket.send(JSON.stringify({ type: "ready" }));
        }
      } catch { socket.close(1008, "invalid message"); }
    });
    const interval = setInterval(async () => {
      if (!authenticated || sendingMetrics) return;
      sendingMetrics = true;
      try {
        socket.send(JSON.stringify({ type: "metrics", data: await getMetrics() }));
      } catch (error) {
        app.log.warn({ err: error }, "Failed to send live metrics");
      } finally {
        sendingMetrics = false;
      }
    }, 2500);
    socket.on("close", () => { clearTimeout(timer); clearInterval(interval); });
  });

  let reportSampleInFlight = false;
  const reportTimer = setInterval(() => {
    if (!app.server.listening || reportSampleInFlight) return;
    reportSampleInFlight = true;
    void getReportMetrics()
      .then(metrics => {
        insertReport.run(metrics.timestamp, metrics.cpuPercent, metrics.memoryPercent, metrics.diskPercent ?? null, metrics.uptimeSeconds);
      })
      .catch(error => app.log.error({ err: error }, "Failed to record report sample"))
      .finally(() => { reportSampleInFlight = false; });
  }, 1500);
  app.addHook("onClose", async () => clearInterval(reportTimer));

  return app;
}
