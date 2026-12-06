import { execFile } from "node:child_process";
import si from "systeminformation";
import type { GpuMetric, PcMetrics } from "@phonebox/shared";
import { getActiveNetworkMetric } from "./network-monitor.js";
let gpuCounterCache = new Map<number, number>();
let gpuCounterCacheAvailable = false;
let gpuCounterCacheUntil = 0;
type GpuCounterRead = { available: boolean; values: Map<number, number> };
let gpuCounterRequest: Promise<GpuCounterRead> | undefined;

function orderGpuControllers<T extends { vendor: string; model: string }>(controllers: T[]): T[] {
  const ordered = [...controllers];
  if (process.platform === "win32") {
    // Task Manager identifies this laptop's NVIDIA adapter as GPU 0.
    const nvidiaIndex = ordered.findIndex(controller => /nvidia/i.test(`${controller.vendor} ${controller.model}`));
    if (nvidiaIndex > 0) {
      const [nvidiaController] = ordered.splice(nvidiaIndex, 1);
      if (nvidiaController) ordered.unshift(nvidiaController);
    }
  }
  return ordered;
}

const gpuCounterScript = [
  "$ErrorActionPreference = 'Stop'",
  "$samples = (Get-Counter -Counter '\\GPU Engine(*)\\Utilization Percentage' -ErrorAction Stop).CounterSamples",
  "$records = $samples | ForEach-Object { if ($_.Path -match 'phys_(\\d+)_eng_\\d+_engtype_') { [pscustomobject]@{ index = [int]$Matches[1]; utilization = [double]$_.CookedValue } } }",
  "$result = @($records | Group-Object index | ForEach-Object { [pscustomobject]@{ index = [int]$_.Name; utilizationPercent = [math]::Min(100, [math]::Max(0, (($_.Group | Measure-Object utilization -Maximum).Maximum))) } })",
  "ConvertTo-Json -InputObject $result -Compress"
].join("; ");

function parseGpuCounterOutput(output: string): Map<number, number> {
  const parsed: unknown = JSON.parse(output);
  const records = Array.isArray(parsed) ? parsed : [parsed];
  const values = new Map<number, number>();
  for (const record of records) {
    if (!record || typeof record !== "object") continue;
    const item = record as Record<string, unknown>;
    if (typeof item.index === "number" && typeof item.utilizationPercent === "number") {
      values.set(item.index, Math.round(Math.min(100, Math.max(0, item.utilizationPercent)) * 10) / 10);
    }
  }
  return values;
}

function readGpuCounters(): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", gpuCounterScript],
      { timeout: 5000, windowsHide: true, maxBuffer: 1024 * 1024 },
      (error, stdout) => error ? reject(error) : resolve(stdout)
    );
  });
}

async function getWindowsGpuUtilization(): Promise<GpuCounterRead> {
  if (process.platform !== "win32") return { available: false, values: new Map() };
  if (Date.now() < gpuCounterCacheUntil) {
    return { available: gpuCounterCacheAvailable, values: gpuCounterCache };
  }
  if (gpuCounterRequest) return gpuCounterRequest;

  gpuCounterRequest = (async () => {
    try {
      gpuCounterCache = parseGpuCounterOutput(await readGpuCounters());
      gpuCounterCacheAvailable = true;
      gpuCounterCacheUntil = Date.now() + 10000;
    } catch (error) {
      console.warn("Unable to read Windows GPU engine counters:", error);
      gpuCounterCache = new Map();
      gpuCounterCacheAvailable = false;
      gpuCounterCacheUntil = Date.now() + 10000;
    } finally {
      gpuCounterRequest = undefined;
    }
    return { available: gpuCounterCacheAvailable, values: gpuCounterCache };
  })();
  return gpuCounterRequest;
}

type BaseMetrics = Pick<
  PcMetrics,
  "timestamp" | "cpuPercent" | "memoryPercent" | "memoryUsedBytes" | "memoryTotalBytes" | "diskPercent" | "uptimeSeconds"
>;

async function collectBaseMetrics(): Promise<BaseMetrics> {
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

let baseMetricsRequest: Promise<BaseMetrics> | undefined;

function getBaseMetrics(): Promise<BaseMetrics> {
  if (!baseMetricsRequest) {
    baseMetricsRequest = collectBaseMetrics().finally(() => {
      baseMetricsRequest = undefined;
    });
  }
  return baseMetricsRequest;
}

async function collectMetrics(): Promise<PcMetrics> {
  const [base, graphics, networkInterfaces] = await Promise.all([
    getBaseMetrics(),
    si.graphics(),
    si.networkInterfaces()
  ]);
  const windowsGpuCounters = await getWindowsGpuUtilization();
  const gpus: GpuMetric[] = orderGpuControllers(graphics.controllers).map((controller, index) => ({
    index,
    name: controller.name ?? controller.model,
    utilizationPercent: windowsGpuCounters.available
      ? windowsGpuCounters.values.get(index) ?? 0
      : typeof controller.utilizationGpu === "number"
      ? Math.round(controller.utilizationGpu * 10) / 10
      : null,
    ...(typeof controller.memoryUsed === "number" ? { memoryUsedMb: controller.memoryUsed } : {}),
    ...(typeof controller.memoryTotal === "number" ? { memoryTotalMb: controller.memoryTotal } : {}),
    ...(typeof controller.temperatureGpu === "number" ? { temperatureC: controller.temperatureGpu } : {})
  }));
  const network = await getActiveNetworkMetric(networkInterfaces);
  return {
    ...base,
    gpus,
    network
  };
}

let metricsRequest: Promise<PcMetrics> | undefined;

export async function getReportMetrics(): Promise<BaseMetrics> {
  const timestamp = new Date().toISOString();
  const metrics = await getBaseMetrics();
  return { ...metrics, timestamp };
}

export function getMetrics(): Promise<PcMetrics> {
  if (!metricsRequest) {
    metricsRequest = collectMetrics().finally(() => {
      metricsRequest = undefined;
    });
  }
  return metricsRequest;
}
