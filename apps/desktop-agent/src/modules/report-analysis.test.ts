import { describe, expect, it } from "vitest";
import { analyzeReports } from "./report-analysis.js";

function report(
  id: number,
  cpuPercent: number,
  memoryPercent = 45,
  diskPercent: number | null = 60
) {
  return {
    id,
    timestamp: new Date(id * 1500).toISOString(),
    cpuPercent,
    memoryPercent,
    diskPercent,
    uptimeSeconds: 1000
  };
}

describe("performance report anomaly detection", () => {
  it("flags a high CPU spike against the preceding rolling baseline", () => {
    const reports = Array.from({ length: 10 }, (_, index) =>
      report(index + 1, index === 9 ? 96 : 22)
    ).reverse();

    const result = analyzeReports(reports);

    expect(result[0]?.anomalies).toEqual([
      {
        metric: "CPU",
        value: 96,
        baselineMedian: 22,
        threshold: 37,
        severity: "critical"
      }
    ]);
  });

  it("does not flag normal variation or samples without enough baseline history", () => {
    const reports = [
      report(10, 33),
      report(9, 29),
      report(8, 24),
      report(7, 25),
      report(6, 22),
      report(5, 23),
      report(4, 21),
      report(3, 20),
      report(2, 22),
      report(1, 21)
    ];

    const result = analyzeReports(reports);

    expect(result.every((sample) => sample.anomalies.length === 0)).toBe(true);
  });

  it("ignores unavailable disk readings and preserves newest-first order", () => {
    const reports = [report(2, 25, 45, null), report(1, 24, 45, null)];

    const result = analyzeReports(reports);

    expect(result.map((sample) => sample.id)).toEqual([2, 1]);
    expect(result[0]?.anomalies).toEqual([]);
  });
});
