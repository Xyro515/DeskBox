import si from "systeminformation";
import type { MetricSnapshot } from "@phonebox/shared";

export interface MetricsProvider {
  read(): Promise<MetricSnapshot>;
}

export class SystemMetricsProvider implements MetricsProvider {
  async read(): Promise<MetricSnapshot> {
    const [load, memory, volumes, time] = await Promise.all([
      si.currentLoad(),
      si.mem(),
      si.fsSize(),
      si.time(),
    ]);

    if (memory.total <= 0)
      throw new Error("System memory total is unavailable");
    const systemVolume =
      volumes.find((volume) => volume.mount.toUpperCase().startsWith("C:")) ??
      volumes.find((volume) => volume.mount === "/");
    if (!systemVolume) throw new Error("System volume is unavailable");

    return {
      contractVersion: 1,
      timestamp: new Date().toISOString(),
      cpuPercent: roundPercent(load.currentLoad),
      memoryPercent: roundPercent((memory.used / memory.total) * 100),
      memoryUsedBytes: memory.used,
      memoryTotalBytes: memory.total,
      systemDiskPercent: roundPercent(systemVolume.use),
      uptimeSeconds: time.uptime,
    };
  }
}

function roundPercent(value: number): number {
  return Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
}
