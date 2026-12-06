import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MetricSnapshot } from "@phonebox/shared";
import {
  MetricCollector,
  type IntervalScheduler,
  type MetricMinuteWriter,
  type PersistedMetricMinute,
} from "./collector.js";

function snapshot(
  timestamp: string,
  cpuPercent: number,
  memoryPercent: number,
): MetricSnapshot {
  return {
    contractVersion: 1,
    timestamp,
    cpuPercent,
    memoryPercent,
    memoryUsedBytes: 8_000,
    memoryTotalBytes: 16_000,
    systemDiskPercent: 60,
    uptimeSeconds: 3_600,
  };
}

class ManualScheduler implements IntervalScheduler {
  callback: (() => void) | undefined;
  intervalMs: number | undefined;

  setInterval(callback: () => void, intervalMs: number): object {
    this.callback = callback;
    this.intervalMs = intervalMs;
    return {};
  }

  clearInterval(): void {
    this.callback = undefined;
  }

  async tick(): Promise<void> {
    assert.ok(this.callback);
    await this.callback();
  }
}

class MemoryWriter implements MetricMinuteWriter {
  readonly rows: PersistedMetricMinute[] = [];

  insertMinute(minute: PersistedMetricMinute): void {
    this.rows.push(minute);
  }
}

describe("MetricCollector", () => {
  it("collector_persists_one_minute_aggregate", async () => {
    const values = [
      snapshot("2026-12-06T00:00:05.000Z", 10, 40),
      snapshot("2026-12-06T00:00:10.000Z", 30, 60),
      snapshot("2026-12-06T00:01:00.000Z", 20, 50),
    ];
    const scheduler = new ManualScheduler();
    const writer = new MemoryWriter();
    const collector = new MetricCollector({
      provider: { read: async () => values.shift()! },
      writer,
      scheduler,
      onSnapshot: () => undefined,
    });

    collector.start();
    assert.equal(scheduler.intervalMs, 5_000);
    await scheduler.tick();
    await scheduler.tick();
    await scheduler.tick();

    assert.deepEqual(writer.rows, [
      {
        timestamp: "2026-12-06T00:00:00.000Z",
        cpuMin: 10,
        cpuAverage: 20,
        cpuMax: 30,
        memoryMin: 40,
        memoryAverage: 50,
        memoryMax: 60,
        systemDiskPercent: 60,
        uptimeSeconds: 3_600,
        sampleCount: 2,
      },
    ]);
  });

  it("collector_broadcasts_each_five_second_snapshot", async () => {
    const values = [
      snapshot("2026-12-06T00:00:05.000Z", 10, 40),
      snapshot("2026-12-06T00:00:10.000Z", 30, 60),
    ];
    const scheduler = new ManualScheduler();
    const received: MetricSnapshot[] = [];
    const collector = new MetricCollector({
      provider: { read: async () => values.shift()! },
      writer: new MemoryWriter(),
      scheduler,
      onSnapshot: (value) => received.push(value),
    });

    collector.start();
    await scheduler.tick();
    await scheduler.tick();

    assert.equal(received.length, 2);
    assert.equal(received[0]?.timestamp, "2026-12-06T00:00:05.000Z");
    assert.equal(received[0]?.cpuPercent, 10);
    assert.equal(received[1]?.cpuPercent, 30);
  });

  it("provider_failure_creates_no_zero_sample", async () => {
    const scheduler = new ManualScheduler();
    const writer = new MemoryWriter();
    const received: MetricSnapshot[] = [];
    const collector = new MetricCollector({
      provider: {
        read: async () => Promise.reject(new Error("sensor failed")),
      },
      writer,
      scheduler,
      onSnapshot: (value) => received.push(value),
    });

    collector.start();
    await scheduler.tick();

    assert.deepEqual(writer.rows, []);
    assert.deepEqual(received, []);
  });

  it("missing_interval_is_left_as_a_gap", async () => {
    const values = [
      snapshot("2026-12-06T00:00:05.000Z", 10, 40),
      snapshot("2026-12-06T00:02:00.000Z", 20, 50),
    ];
    const scheduler = new ManualScheduler();
    const writer = new MemoryWriter();
    const collector = new MetricCollector({
      provider: { read: async () => values.shift()! },
      writer,
      scheduler,
      onSnapshot: () => undefined,
    });

    collector.start();
    await scheduler.tick();
    await scheduler.tick();

    assert.equal(writer.rows.length, 1);
    assert.equal(writer.rows[0]?.timestamp, "2026-12-06T00:00:00.000Z");
    assert.notEqual(writer.rows[0]?.timestamp, "2026-12-06T00:01:00.000Z");
  });
});
