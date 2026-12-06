import type { ReportResponse } from "@phonebox/shared";

export type ReportExportFormat = "csv" | "json";
export type ExportPayload = {
  body: string;
  contentType: string;
  filename: string;
};

export function exportReport(
  report: ReportResponse,
  format: ReportExportFormat,
): ExportPayload {
  if (format === "json") {
    return {
      body: JSON.stringify(report, null, 2),
      contentType: "application/json; charset=utf-8",
      filename: `phonebox-report-${report.range}.json`,
    };
  }

  const header = [
    "timestamp",
    "cpuMin",
    "cpuAverage",
    "cpuMax",
    "memoryMin",
    "memoryAverage",
    "memoryMax",
    "systemDiskPercent",
    "uptimeSeconds",
    "sampleCount",
  ];
  const rows = report.points.map((point) =>
    point
      ? [
          point.timestamp,
          point.cpuMin,
          point.cpuAverage,
          point.cpuMax,
          point.memoryMin,
          point.memoryAverage,
          point.memoryMax,
          point.systemDiskPercent,
          point.uptimeSeconds,
          point.sampleCount,
        ]
      : ["", "", "", "", "", "", "", "", "", ""],
  );
  return {
    body: [header, ...rows]
      .map((row) => row.map((value) => escapeCsv(String(value))).join(","))
      .join("\r\n"),
    contentType: "text/csv; charset=utf-8",
    filename: `phonebox-report-${report.range}.csv`,
  };
}

export function escapeCsv(value: string): string {
  if (!/[",\r\n]/.test(value)) return value;
  return `"${value.replaceAll('"', '""')}"`;
}
