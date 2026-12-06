import type { MetricSnapshot } from "@phonebox/shared";
import type { MetricsProvider } from "./provider.js";

export type PersistedMetricMinute = {
  timestamp: string;
  cpuMin: number;
  cpuAverage: number;
  cpuMax: number;
  memoryMin: number;
  memoryAverage: number;
  memoryMax: number;
  systemDiskPercent: number;
  uptimeSeconds: number;
  sampleCount: number;
};

export interface MetricMinuteWriter {
  insertMinute(minute: PersistedMetricMinute): void;
}

export interface IntervalScheduler {
  setInterval(
    callback: () => void | Promise<void>,
    intervalMs: number,
  ): unknown;
  clearInterval(handle: unknown): void;
}

const systemScheduler: IntervalScheduler = {
  setInterval: (callback, intervalMs) => setInterval(callback, intervalMs),
  clearInterval: (handle) => clearInterval(handle as NodeJS.Timeout),
};

export class MinuteAccumulator {
  private minuteTimestamp: string | undefined;
  private samples: MetricSnapshot[] = [];

  add(snapshot: MetricSnapshot): PersistedMetricMinute | null {
    const minuteTimestamp = floorToUtcMinute(snapshot.timestamp);
    if (!this.minuteTimestamp) {
      this.minuteTimestamp = minuteTimestamp;
      this.samples.push(snapshot);
      return null;
    }
    if (minuteTimestamp === this.minuteTimestamp) {
      this.samples.push(snapshot);
      return null;
    }

    const completed = aggregateMinute(this.minuteTimestamp, this.samples);
    this.minuteTimestamp = minuteTimestamp;
    this.samples = [snapshot];
    return completed;
  }
}

export class MetricCollector {
  private readonly accumulator = new MinuteAccumulator();
  private readonly provider: MetricsProvider;
  private readonly writer: MetricMinuteWriter;
  private readonly scheduler: IntervalScheduler;
  private readonly onSnapshot: (snapshot: MetricSnapshot) => void;
  private intervalHandle: unknown;
  private collecting = false;

  constructor(options: {
    provider: MetricsProvider;
    writer: MetricMinuteWriter;
    scheduler?: IntervalScheduler;
    onSnapshot: (snapshot: MetricSnapshot) => void;
  }) {
    this.provider = options.provider;
    this.writer = options.writer;
    this.scheduler = options.scheduler ?? systemScheduler;
    this.onSnapshot = options.onSnapshot;
  }

  start(): void {
    if (this.intervalHandle) return;
    this.intervalHandle = this.scheduler.setInterval(
      () => this.collectOnce(),
      5_000,
    );
  }

  stop(): void {
    if (!this.intervalHandle) return;
    this.scheduler.clearInterval(this.intervalHandle);
    this.intervalHandle = undefined;
  }

  private async collectOnce(): Promise<void> {
    if (this.collecting) return;
    this.collecting = true;
    try {
      const snapshot = await this.provider.read();
      this.onSnapshot(snapshot);
      const completed = this.accumulator.add(snapshot);
      if (completed) this.writer.insertMinute(completed);
    } catch {
      // Sensor failures remain report gaps. Never persist a false zero sample.
    } finally {
      this.collecting = false;
    }
  }
}

function floorToUtcMinute(timestamp: string): string {
  const date = new Date(timestamp);
  date.setUTCSeconds(0, 0);
  return date.toISOString();
}

function aggregateMinute(
  timestamp: string,
  samples: MetricSnapshot[],
): PersistedMetricMinute {
  const cpu = samples.map((sample) => sample.cpuPercent);
  const memory = samples.map((sample) => sample.memoryPercent);
  const latest = samples.at(-1)!;
  return {
    timestamp,
    cpuMin: Math.min(...cpu),
    cpuAverage: average(cpu),
    cpuMax: Math.max(...cpu),
    memoryMin: Math.min(...memory),
    memoryAverage: average(memory),
    memoryMax: Math.max(...memory),
    systemDiskPercent: latest.systemDiskPercent,
    uptimeSeconds: latest.uptimeSeconds,
    sampleCount: samples.length,
  };
}

function average(values: number[]): number {
  return values.reduce((total, value) => total + value, 0) / values.length;
}
