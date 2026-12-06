import Fastify, { type FastifyInstance } from "fastify";
import websocket from "@fastify/websocket";
import { readFileSync } from "node:fs";
import { config } from "./config.js";
import { requireToken } from "./security/auth.js";
import { getCodexSummary } from "./modules/codex.js";
import { listShortcuts, runShortcut } from "./modules/shortcuts.js";
import { reportRepository } from "./database/db.js";
import { MetricCollector } from "./metrics/collector.js";
import { SystemMetricsProvider } from "./metrics/provider.js";
import { registerReportRoutes } from "./reports/routes.js";
import { ReportService } from "./reports/service.js";
import { LiveHub } from "./live/hub.js";
import { registerLiveRoutes } from "./live/routes.js";

export type AppOptions = {
  logger?: boolean;
};

export async function buildApp(
  options: AppOptions = {},
): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? false,
    ...(config.transport === "wifi"
      ? {
          https: {
            key: readFileSync(config.tlsKey!),
            cert: readFileSync(config.tlsCert!),
          },
        }
      : {}),
  });
  const metricProvider = new SystemMetricsProvider();
  const liveHub = new LiveHub();
  const metricCollector = new MetricCollector({
    provider: metricProvider,
    writer: reportRepository,
    onSnapshot: (snapshot) =>
      liveHub.broadcast({ contractVersion: 1, type: "metric", data: snapshot }),
  });
  const reportService = new ReportService(reportRepository);

  app.addHook("onReady", async () => metricCollector.start());
  app.addHook("onClose", async () => metricCollector.stop());

  await app.register(websocket);
  app.get("/api/v1/health", async () => ({
    ok: true,
    name: "PhoneBox Lite Agent",
  }));

  app.addHook("preHandler", async (request, reply) => {
    if (request.url === "/api/v1/health") return;
    await requireToken(request, reply, config.token);
  });

  app.get("/api/v1/metrics", async () => metricProvider.read());
  app.get("/api/v1/codex/summary", async () => getCodexSummary());
  app.get("/api/v1/shortcuts", async () => listShortcuts());
  app.post<{ Params: { id: string } }>(
    "/api/v1/shortcuts/:id",
    async (request, reply) => {
      const ok = runShortcut(request.params.id);
      return ok
        ? { ok: true }
        : reply.code(404).send({ error: "unknown_shortcut" });
    },
  );
  registerReportRoutes(app, reportService);
  registerLiveRoutes(app, liveHub, { expectedToken: config.token });

  return app;
}
