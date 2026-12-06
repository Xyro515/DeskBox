import assert from "node:assert/strict";
import { describe, it } from "node:test";
import Fastify from "fastify";
import { openDatabase } from "../database/open.js";
import { ReportRepository } from "./repository.js";
import { registerReportRoutes } from "./routes.js";
import { ReportService } from "./service.js";

describe("report routes", () => {
  it("delete_history_requires_delete_report_history_literal", async () => {
    const database = openDatabase(":memory:");
    const repository = new ReportRepository(database);
    repository.insertMinute({
      timestamp: "2026-12-06T11:59:00.000Z",
      cpuMin: 10,
      cpuAverage: 10,
      cpuMax: 10,
      memoryMin: 40,
      memoryAverage: 40,
      memoryMax: 40,
      systemDiskPercent: 70,
      uptimeSeconds: 100,
      sampleCount: 1,
    });
    const service = new ReportService(
      repository,
      () => new Date("2026-12-06T12:00:00.000Z"),
    );
    const app = Fastify();
    registerReportRoutes(app, service);

    const rejected = await app.inject({
      method: "DELETE",
      url: "/api/v1/reports",
      payload: { confirmation: "delete" },
    });
    assert.equal(rejected.statusCode, 400);
    assert.equal(repository.count(), 1);

    const accepted = await app.inject({
      method: "DELETE",
      url: "/api/v1/reports",
      payload: { confirmation: "delete-report-history" },
    });
    assert.equal(accepted.statusCode, 200);
    assert.deepEqual(accepted.json(), { deletedRows: 1 });
    assert.equal(repository.count(), 0);

    await app.close();
    database.close();
  });
});
