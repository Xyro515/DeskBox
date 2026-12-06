import si from "systeminformation";
import type { PcMetrics } from "@phonebox/shared";

export async function getMetrics(): Promise<PcMetrics> {
  const [load, mem, fsInfo, time] = await Promise.all([
    si.currentLoad(),
    si.mem(),
    si.fsSize(),
    si.time()
  ]);
  const systemDisk = fsInfo.find(d => d.mount === "C:" || d.mount === "/") ?? fsInfo[0];
  return {
    timestamp: new Date().toISOString(),
    cpuPercent: Math.round(load.currentLoad * 10) / 10,
    memoryPercent: mem.total ? Math.round((mem.used / mem.total) * 1000) / 10 : 0,
    memoryUsedBytes: mem.used,
    memoryTotalBytes: mem.total,
    ...(systemDisk ? { diskPercent: Math.round(systemDisk.use * 10) / 10 } : {}),
    uptimeSeconds: time.uptime
  };
}
