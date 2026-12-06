export type PcMetrics = {
  timestamp: string;
  cpuPercent: number;
  memoryPercent: number;
  memoryUsedBytes: number;
  memoryTotalBytes: number;
  diskPercent?: number;
  uptimeSeconds: number;
};

export type CodexSummary = {
  available: boolean;
  sessionsDirectoryFound: boolean;
  recentSessionFiles: Array<{ name: string; modifiedAt: string; sizeBytes: number }>;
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
};
