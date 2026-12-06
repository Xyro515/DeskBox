import type { Report, ReportAnomaly } from "@phonebox/shared";

export type StoredReport = Omit<Report, "anomalies">;
type MetricRule = {
  key: "cpuPercent" | "memoryPercent" | "diskPercent";
  metric: ReportAnomaly["metric"];
  absoluteThreshold: number;
  minimumDeviation: number;
  criticalThreshold: number;
};

const baselineWindowSize = 20;
const minimumBaselineSize = 8;
const metricRules: MetricRule[] = [
  {
    key: "cpuPercent",
    metric: "CPU",
    absoluteThreshold: 85,
    minimumDeviation: 15,
    criticalThreshold: 95
  },
  {
    key: "memoryPercent",
    metric: "Memory",
    absoluteThreshold: 90,
    minimumDeviation: 10,
    criticalThreshold: 97
  },
  {
    key: "diskPercent",
    metric: "Disk",
    absoluteThreshold: 95,
    minimumDeviation: 5,
    criticalThreshold: 99
  }
];

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const left = sorted[middle - 1];
  const right = sorted[middle];
  if (left === undefined || right === undefined) return 0;
  return sorted.length % 2 === 0 ? (left + right) / 2 : right;
}

function roundToTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

export function analyzeReports(reports: StoredReport[]): Report[] {
  const chronological = [...reports].reverse();
  const history = new Map<MetricRule["key"], number[]>(
    metricRules.map((rule) => [rule.key, []])
  );
  const analyzed = chronological.map((report) => {
    const anomalies: ReportAnomaly[] = [];

    for (const rule of metricRules) {
      const value = report[rule.key];
      if (typeof value !== "number" || !Number.isFinite(value)) continue;

      const baseline = history.get(rule.key);
      if (baseline && baseline.length >= minimumBaselineSize) {
        const baselineMedian = median(baseline);
        const deviations = baseline.map((sample) =>
          Math.abs(sample - baselineMedian)
        );
        const medianAbsoluteDeviation = median(deviations);
        const robustDeviation = 3 * 1.4826 * medianAbsoluteDeviation;
        const relativeThreshold =
          baselineMedian + Math.max(rule.minimumDeviation, robustDeviation);
        const isHighAbsolute = value >= rule.absoluteThreshold;
        const isUnusualSpike = value > relativeThreshold;

        if (isHighAbsolute || isUnusualSpike) {
          anomalies.push({
            metric: rule.metric,
            value: roundToTenth(value),
            baselineMedian: roundToTenth(baselineMedian),
            threshold: roundToTenth(
              Math.min(rule.absoluteThreshold, relativeThreshold)
            ),
            severity: value >= rule.criticalThreshold ? "critical" : "warning"
          });
        }
      }

      const samples = history.get(rule.key);
      if (samples) {
        samples.push(value);
        if (samples.length > baselineWindowSize) samples.shift();
      }
    }

    return { ...report, anomalies };
  });

  return analyzed.reverse();
}
