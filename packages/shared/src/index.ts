export type GpuMetric = {
  index: number;
  name: string;
  utilizationPercent: number | null;
  memoryUsedMb?: number;
  memoryTotalMb?: number;
  temperatureC?: number;
};

export type NetworkMetric = {
  interfaceName: string;
  downloadMbps: number;
  uploadMbps: number;
  linkSpeedMbps: number | null;
};

export type WifiSpeedTestResult = {
  interfaceName: string;
  downloadMbps: number;
  uploadMbps: number;
  testedAt: string;
};

export type PcMetrics = {
  timestamp: string;
  cpuPercent: number;
  memoryPercent: number;
  memoryUsedBytes: number;
  memoryTotalBytes: number;
  diskPercent?: number;
  uptimeSeconds: number;
  gpus: GpuMetric[];
  network: NetworkMetric | null;
};

export type CodexSummary = {
  available: boolean;
  sessionsDirectoryFound: boolean;
  recentSessionFiles: Array<{
    name: string;
    modifiedAt: string;
    sizeBytes: number;
  }>;
  note: string;
};

export type Shortcut = {
  id: string;
  label: string;
  description: string;
};

export type Report = {
  id: number;
  timestamp: string;
  cpuPercent: number;
  memoryPercent: number;
  diskPercent?: number | null;
  uptimeSeconds?: number | null;
  anomalies: ReportAnomaly[];
};

export type ReportAnomaly = {
  metric: "CPU" | "Memory" | "Disk";
  value: number;
  baselineMedian: number;
  threshold: number;
  severity: "warning" | "critical";
};
