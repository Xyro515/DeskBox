import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ReportResponse } from "@phonebox/shared";
import { escapeCsv, exportReport } from "./export.js";

const report: ReportResponse = {
  contractVersion: 1,
  range: "1h",
  generatedAt: "2026-12-06T12:00:00.000Z",
  points: [null],
  summary: {
    contractVersion: 1,
    range: "1h",
    startAt: "2026-12-06T11:00:00.000Z",
    endAt: "2026-12-06T12:00:00.000Z",
    generatedAt: "2026-12-06T12:00:00.000Z",
    cpuMin: null,
    cpuAverage: null,
    cpuMax: null,
    memoryMin: null,
    memoryAverage: null,
    memoryMax: null,
    currentSystemDiskPercent: null,
    currentUptimeSeconds: null,
    gapSeconds: 3_600,
  },
};

describe("report export", () => {
  it("csv_escapes_fields", () => {
    assert.equal(escapeCsv('Laptop, "Main"'), '"Laptop, ""Main"""');
    assert.equal(escapeCsv("plain"), "plain");
  });

  it("json_export_matches_contract", () => {
    const exported = exportReport(report, "json");

    assert.equal(exported.contentType, "application/json; charset=utf-8");
    assert.deepEqual(JSON.parse(exported.body), report);
  });
});
