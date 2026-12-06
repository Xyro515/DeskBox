import type { FastifyInstance } from "fastify";
import {
  ReportRangeSchema,
  RetentionDaysSchema,
  type ReportRange,
} from "@phonebox/shared";
import { exportReport } from "./export.js";
import {
  ReportDeletionConfirmationRequiredError,
  ReportService,
  RetentionConfirmationRequiredError,
} from "./service.js";

export function registerReportRoutes(
  app: FastifyInstance,
  service: ReportService,
): void {
  app.get<{ Querystring: { range?: string } }>(
    "/api/v1/reports",
    async (request, reply) => {
      const parsed = ReportRangeSchema.safeParse(request.query.range ?? "24h");
      if (!parsed.success) return invalidRequest(reply, "Invalid report range");
      return service.getRange(parsed.data);
    },
  );

  app.get<{ Querystring: { range?: string } }>(
    "/api/v1/reports/summary",
    async (request, reply) => {
      const parsed = ReportRangeSchema.safeParse(request.query.range ?? "24h");
      if (!parsed.success) return invalidRequest(reply, "Invalid report range");
      return service.getRange(parsed.data).summary;
    },
  );

  app.get<{ Querystring: { range?: string; format?: string } }>(
    "/api/v1/reports/export",
    async (request, reply) => {
      const parsed = ReportRangeSchema.safeParse(request.query.range ?? "24h");
      const format = request.query.format;
      if (!parsed.success || (format !== "csv" && format !== "json")) {
        return invalidRequest(reply, "Invalid report export request");
      }
      const exported = exportReport(service.getRange(parsed.data), format);
      return reply
        .header("content-type", exported.contentType)
        .header(
          "content-disposition",
          `attachment; filename="${exported.filename}"`,
        )
        .send(exported.body);
    },
  );

  app.get("/api/v1/settings/reporting", async () => ({
    retentionDays: service.getRetention(),
  }));

  app.put<{
    Body: { retentionDays?: number; confirmed?: boolean };
  }>("/api/v1/settings/reporting", async (request, reply) => {
    const parsed = RetentionDaysSchema.safeParse(request.body?.retentionDays);
    if (!parsed.success) return invalidRequest(reply, "Invalid retention days");
    try {
      return service.setRetention(parsed.data, request.body.confirmed === true);
    } catch (error) {
      if (error instanceof RetentionConfirmationRequiredError) {
        return invalidRequest(reply, error.message);
      }
      throw error;
    }
  });

  app.delete<{ Body: { confirmation?: string } }>(
    "/api/v1/reports",
    async (request, reply) => {
      try {
        return {
          deletedRows: service.deleteHistory(request.body?.confirmation ?? ""),
        };
      } catch (error) {
        if (error instanceof ReportDeletionConfirmationRequiredError) {
          return invalidRequest(reply, error.message);
        }
        throw error;
      }
    },
  );
}

function invalidRequest(reply: { code(status: number): any }, message: string) {
  return reply.code(400).send({
    error: { code: "invalid_request", message },
  });
}
