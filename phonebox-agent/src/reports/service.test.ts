import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { openDatabase } from "../database/open.js";
import type { PersistedMetricMinute } from "../metrics/collector.js";
import { ReportRepository } from "./repository.js";
import {
  ReportService,
  RetentionConfirmationRequiredError,
} from "./service.js";

const NOW = new Date("2026-12-06T12:00:00.000Z");

function minute(
  timestamp: string,
  cpuAverage: number,
  memoryAverage: number,
  overrides: Partial<PersistedMetricMinute> = {},
): PersistedMetricMinute {
  return {
    timestamp,
    cpuMin: cpuAverage,
    cpuAverage,
    cpuMax: cpuAverage,
    memoryMin: memoryAverage,
    memoryAverage,
    memoryMax: memoryAverage,
    systemDiskPercent: 72,
    uptimeSeconds: 2_000,
    sampleCount: 12,
    ...overrides,
  };
}

function setup() {
  const database = openDatabase(":memory:");
  const repository = new ReportRepository(database);
  const service = new ReportService(repository, () => NOW);
  return { database, repository, service };
}

describe("ReportService", () => {
  for (const [name, range, expectedPoints] of [
    ["one_hour_uses_one_minute_buckets", "1h", 60],
    ["twenty_four_hours_uses_five_minute_buckets", "24h", 288],
    ["seven_days_uses_one_hour_buckets", "7d", 168],
    ["thirty_days_uses_six_hour_buckets", "30d", 120],
  ] as const) {
    it(name, () => {
      const { database, service } = setup();
      const result = service.getRange(range);

      assert.equal(result.points.length, expectedPoints);
      assert.equal(result.range, range);
      database.close();
    });
  }

  it("summary_exposes_raw_24h_values_and_gap_duration", () => {
    const { database, repository, service } = setup();
    repository.insertMinute(
      minute("2026-12-06T11:58:00.000Z", 10, 40, {
        cpuMin: 8,
        cpuMax: 12,
        memoryMin: 38,
        memoryMax: 42,
        systemDiskPercent: 71,
        uptimeSeconds: 1_940,
      }),
    );
    repository.insertMinute(
      minute("2026-12-06T11:59:00.000Z", 30, 60, {
        cpuMin: 28,
        cpuMax: 32,
        memoryMin: 58,
        memoryMax: 62,
      }),
    );

    const summary = service.getRange("24h").summary;

    assert.equal(summary.cpuMin, 8);
    assert.equal(summary.cpuAverage, 20);
    assert.equal(summary.cpuMax, 32);
    assert.equal(summary.memoryMin, 38);
    assert.equal(summary.memoryAverage, 50);
    assert.equal(summary.memoryMax, 62);
    assert.equal(summary.currentSystemDiskPercent, 72);
    assert.equal(summary.currentUptimeSeconds, 2_000);
    assert.equal(summary.gapSeconds, 86_280);
    database.close();
  });

  it("shorter_retention_requires_confirmation", () => {
    const { database, service } = setup();

    assert.throws(
      () => service.setRetention(7, false),
      RetentionConfirmationRequiredError,
    );
    assert.equal(service.getRetention(), 30);
    database.close();
  });

  it("cleanup_removes_only_expired_rows", () => {
    const { database, repository, service } = setup();
    repository.insertMinute(minute("2026-11-26T12:00:00.000Z", 10, 40));
    repository.insertMinute(minute("2026-12-05T12:00:00.000Z", 20, 50));

    const result = service.setRetention(7, true);

    assert.equal(result.deletedRows, 1);
    assert.deepEqual(
      repository
        .listBetween("2026-01-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z")
        .map((row) => row.timestamp),
      ["2026-12-05T12:00:00.000Z"],
    );
    database.close();
  });
});
