import type {
  ReportPoint,
  ReportRange,
  ReportResponse,
  ReportSummary,
  RetentionDays,
} from "@phonebox/shared";
import type { PersistedMetricMinute } from "../metrics/collector.js";
import type { ReportRepository } from "./repository.js";

const rangeConfiguration: Record<
  ReportRange,
  { durationSeconds: number; bucketSeconds: number }
> = {
  "1h": { durationSeconds: 3_600, bucketSeconds: 60 },
  "24h": { durationSeconds: 86_400, bucketSeconds: 300 },
  "7d": { durationSeconds: 604_800, bucketSeconds: 3_600 },
  "30d": { durationSeconds: 2_592_000, bucketSeconds: 21_600 },
};

export class RetentionConfirmationRequiredError extends Error {}
export class ReportDeletionConfirmationRequiredError extends Error {}

export type RetentionResult = {
  retentionDays: RetentionDays;
  deletedRows: number;
};

export class ReportService {
  constructor(
    private readonly repository: ReportRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  getRange(range: ReportRange): ReportResponse {
    const configuration = rangeConfiguration[range];
    const end = this.now();
    const start = new Date(
      end.getTime() - configuration.durationSeconds * 1_000,
    );
    const rows = this.repository.listBetween(
      start.toISOString(),
      end.toISOString(),
    );
    const points = buildBuckets(
      rows,
      start,
      configuration.durationSeconds,
      configuration.bucketSeconds,
    );
    const generatedAt = end.toISOString();
    const summary = summarize(
      rows,
      range,
      start.toISOString(),
      end.toISOString(),
      generatedAt,
      configuration.durationSeconds,
    );
    return {
      contractVersion: 1,
      range,
      generatedAt,
      points,
      summary,
    };
  }

  getRetention(): RetentionDays {
    return this.repository.getRetentionDays() as RetentionDays;
  }

  setRetention(days: RetentionDays, confirmed: boolean): RetentionResult {
    const current = this.getRetention();
    if (days < current && !confirmed) {
      throw new RetentionConfirmationRequiredError(
        "Shorter retention requires confirmation",
      );
    }
    this.repository.setRetentionDays(days);
    const deletedRows = this.cleanup();
    return { retentionDays: days, deletedRows };
  }

  cleanup(): number {
    const cutoff = new Date(
      this.now().getTime() - this.getRetention() * 86_400_000,
    ).toISOString();
    return this.repository.deleteBefore(cutoff);
  }

  deleteHistory(confirmation: string): number {
    if (confirmation !== "delete-report-history") {
      throw new ReportDeletionConfirmationRequiredError(
        "Report deletion requires confirmation",
      );
    }
    return this.repository.deleteAll();
  }
}

function buildBuckets(
  rows: PersistedMetricMinute[],
  start: Date,
  durationSeconds: number,
  bucketSeconds: number,
): Array<ReportPoint | null> {
  const bucketCount = durationSeconds / bucketSeconds;
  const buckets = Array.from(
    { length: bucketCount },
    () => [] as PersistedMetricMinute[],
  );
  for (const row of rows) {
    const index = Math.floor(
      (new Date(row.timestamp).getTime() - start.getTime()) /
        (bucketSeconds * 1_000),
    );
    if (index >= 0 && index < buckets.length) buckets[index]!.push(row);
  }

  return buckets.map((bucket, index) => {
    if (bucket.length === 0) return null;
    const sampleCount = bucket.reduce((sum, row) => sum + row.sampleCount, 0);
    const latest = bucket.at(-1)!;
    return {
      timestamp: new Date(
        start.getTime() + index * bucketSeconds * 1_000,
      ).toISOString(),
      cpuMin: Math.min(...bucket.map((row) => row.cpuMin)),
      cpuAverage: weightedAverage(bucket, "cpuAverage"),
      cpuMax: Math.max(...bucket.map((row) => row.cpuMax)),
      memoryMin: Math.min(...bucket.map((row) => row.memoryMin)),
      memoryAverage: weightedAverage(bucket, "memoryAverage"),
      memoryMax: Math.max(...bucket.map((row) => row.memoryMax)),
      systemDiskPercent: latest.systemDiskPercent,
      uptimeSeconds: latest.uptimeSeconds,
      sampleCount,
    };
  });
}

function summarize(
  rows: PersistedMetricMinute[],
  range: ReportRange,
  startAt: string,
  endAt: string,
  generatedAt: string,
  durationSeconds: number,
): ReportSummary {
  if (rows.length === 0) {
    return {
      contractVersion: 1,
      range,
      startAt,
      endAt,
      generatedAt,
      cpuMin: null,
      cpuAverage: null,
      cpuMax: null,
      memoryMin: null,
      memoryAverage: null,
      memoryMax: null,
      currentSystemDiskPercent: null,
      currentUptimeSeconds: null,
      gapSeconds: durationSeconds,
    };
  }
  const latest = rows.at(-1)!;
  return {
    contractVersion: 1,
    range,
    startAt,
    endAt,
    generatedAt,
    cpuMin: Math.min(...rows.map((row) => row.cpuMin)),
    cpuAverage: weightedAverage(rows, "cpuAverage"),
    cpuMax: Math.max(...rows.map((row) => row.cpuMax)),
    memoryMin: Math.min(...rows.map((row) => row.memoryMin)),
    memoryAverage: weightedAverage(rows, "memoryAverage"),
    memoryMax: Math.max(...rows.map((row) => row.memoryMax)),
    currentSystemDiskPercent: latest.systemDiskPercent,
    currentUptimeSeconds: latest.uptimeSeconds,
    gapSeconds: Math.max(0, durationSeconds - rows.length * 60),
  };
}

function weightedAverage(
  rows: PersistedMetricMinute[],
  field: "cpuAverage" | "memoryAverage",
): number {
  const samples = rows.reduce((sum, row) => sum + row.sampleCount, 0);
  return (
    rows.reduce((sum, row) => sum + row[field] * row.sampleCount, 0) / samples
  );
}
