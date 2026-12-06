import type Database from "better-sqlite3";
import type {
  MetricMinuteWriter,
  PersistedMetricMinute,
} from "../metrics/collector.js";

export class ReportRepository implements MetricMinuteWriter {
  private readonly insertStatement: Database.Statement;

  constructor(private readonly database: Database.Database) {
    this.insertStatement = database.prepare(`
      INSERT INTO metric_minutes (
        timestamp, cpu_min, cpu_average, cpu_max,
        memory_min, memory_average, memory_max,
        system_disk_percent, uptime_seconds, sample_count
      ) VALUES (
        @timestamp, @cpuMin, @cpuAverage, @cpuMax,
        @memoryMin, @memoryAverage, @memoryMax,
        @systemDiskPercent, @uptimeSeconds, @sampleCount
      )
      ON CONFLICT(timestamp) DO UPDATE SET
        cpu_min = excluded.cpu_min,
        cpu_average = excluded.cpu_average,
        cpu_max = excluded.cpu_max,
        memory_min = excluded.memory_min,
        memory_average = excluded.memory_average,
        memory_max = excluded.memory_max,
        system_disk_percent = excluded.system_disk_percent,
        uptime_seconds = excluded.uptime_seconds,
        sample_count = excluded.sample_count
    `);
  }

  insertMinute(minute: PersistedMetricMinute): void {
    this.insertStatement.run(minute);
  }

  listRecent(limit = 100): PersistedMetricMinute[] {
    return this.database
      .prepare(
        `SELECT timestamp,
          cpu_min AS cpuMin, cpu_average AS cpuAverage, cpu_max AS cpuMax,
          memory_min AS memoryMin, memory_average AS memoryAverage,
          memory_max AS memoryMax, system_disk_percent AS systemDiskPercent,
          uptime_seconds AS uptimeSeconds, sample_count AS sampleCount
        FROM metric_minutes ORDER BY timestamp DESC LIMIT ?`,
      )
      .all(limit) as PersistedMetricMinute[];
  }

  listBetween(startAt: string, endAt: string): PersistedMetricMinute[] {
    return this.database
      .prepare(
        `SELECT timestamp,
          cpu_min AS cpuMin, cpu_average AS cpuAverage, cpu_max AS cpuMax,
          memory_min AS memoryMin, memory_average AS memoryAverage,
          memory_max AS memoryMax, system_disk_percent AS systemDiskPercent,
          uptime_seconds AS uptimeSeconds, sample_count AS sampleCount
        FROM metric_minutes
        WHERE timestamp >= ? AND timestamp < ?
        ORDER BY timestamp ASC`,
      )
      .all(startAt, endAt) as PersistedMetricMinute[];
  }

  getRetentionDays(): number {
    const row = this.database
      .prepare("SELECT value FROM app_settings WHERE key = ?")
      .get("report_retention_days") as { value: string };
    return Number(row.value);
  }

  setRetentionDays(days: number): void {
    this.database
      .prepare("UPDATE app_settings SET value = ? WHERE key = ?")
      .run(String(days), "report_retention_days");
  }

  deleteBefore(timestamp: string): number {
    return this.database
      .prepare("DELETE FROM metric_minutes WHERE timestamp < ?")
      .run(timestamp).changes;
  }

  deleteAll(): number {
    return this.database.prepare("DELETE FROM metric_minutes").run().changes;
  }

  count(): number {
    return (
      this.database
        .prepare("SELECT COUNT(*) AS count FROM metric_minutes")
        .get() as {
        count: number;
      }
    ).count;
  }
}
