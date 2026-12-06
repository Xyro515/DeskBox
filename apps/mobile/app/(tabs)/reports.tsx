import { useCallback, useEffect, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  Text,
  View,
  Share,
  StyleSheet
} from "react-native";
import { apiGet, getConnection } from "../../src/api";
import { ScalePressable } from "../../src/ScalePressable";

type ReportAnomaly = {
  metric: "CPU" | "Memory" | "Disk";
  value: number;
  baselineMedian: number;
  threshold: number;
  severity: "warning" | "critical";
};
type Report = {
  id: number;
  timestamp: string;
  cpuPercent: number;
  memoryPercent: number;
  diskPercent?: number | null;
  uptimeSeconds?: number | null;
  anomalies?: ReportAnomaly[];
};

export default function Reports() {
  const [reports, setReports] = useState<Report[]>([]);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [range, setRange] = useState<"1m" | "5m" | "15m">("5m");

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      setReports(await apiGet<Report[]>("/api/v1/reports"));
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to load reports"
      );
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function exportReports(format: "json" | "csv") {
    try {
      const { url, token } = await getConnection();
      if (!url || !token)
        throw new Error("Configure the desktop connection in Settings.");
      const response = await fetch(
        `${url}/api/v1/reports/export?format=${format}`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      if (!response.ok) throw new Error(`Export returned ${response.status}`);
      const content =
        format === "json"
          ? JSON.stringify(await response.json(), null, 2)
          : await response.text();
      await Share.share({
        title: `DeskBox reports (${format})`,
        message: content
      });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to export reports"
      );
    }
  }

  const filtered = reports.filter((report) => {
    const age = Date.now() - new Date(report.timestamp).getTime();
    const limit = range === "1m" ? 60000 : range === "5m" ? 300000 : 900000;
    return age <= limit;
  });
  const anomalies = filtered.flatMap((report) =>
    (report.anomalies ?? []).map((anomaly) => ({ report, anomaly }))
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor="#5578F6"
        />
      }
    >
      <Text style={styles.eyebrow}>HISTORY</Text>
      <Text style={styles.title}>PC reports</Text>
      <Text style={styles.subtitle}>Performance samples every 1.5 seconds</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.rangeRow}>
        {(["1m", "5m", "15m"] as const).map((value) => (
          <ScalePressable
            key={value}
            style={[styles.range, range === value && styles.rangeActive]}
            onPress={() => setRange(value)}
          >
            <Text style={styles.rangeText}>{value}</Text>
          </ScalePressable>
        ))}
      </View>
      <View style={styles.summary}>
        <View style={styles.metric}>
          <Text style={styles.muted}>SAMPLES</Text>
          <Text style={styles.value}>{filtered.length}</Text>
        </View>
        <View style={styles.metric}>
          <Text style={styles.muted}>CPU AVG</Text>
          <Text style={styles.value}>
            {average(filtered.map((r) => r.cpuPercent))}%
          </Text>
        </View>
        <View style={styles.metric}>
          <Text style={styles.muted}>RAM AVG</Text>
          <Text style={styles.value}>
            {average(filtered.map((r) => r.memoryPercent))}%
          </Text>
        </View>
      </View>
      <View style={styles.anomalySummary}>
        <Text style={styles.anomalySummaryLabel}>ANOMALIES</Text>
        <Text style={styles.anomalySummaryValue}>{anomalies.length}</Text>
      </View>
      <View style={styles.exportRow}>
        <ScalePressable
          style={styles.export}
          onPress={() => void exportReports("csv")}
        >
          <Text style={styles.exportText}>Export CSV</Text>
        </ScalePressable>
        <ScalePressable
          style={styles.export}
          onPress={() => void exportReports("json")}
        >
          <Text style={styles.exportText}>Export JSON</Text>
        </ScalePressable>
      </View>
      <Text style={styles.section}>UNUSUAL PERFORMANCE</Text>
      <Text style={styles.sectionHint}>Rolling median + MAD baseline</Text>
      {anomalies.slice(0, 12).map(({ report, anomaly }) => (
        <View
          key={`${report.id}-${anomaly.metric}`}
          style={[
            styles.row,
            anomaly.severity === "critical"
              ? styles.criticalRow
              : styles.warningRow
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>
              {anomaly.metric} unusually high · {anomaly.value.toFixed(1)}%
            </Text>
            <Text style={styles.muted}>
              Baseline {anomaly.baselineMedian.toFixed(1)}% · threshold{" "}
              {anomaly.threshold.toFixed(1)}%
            </Text>
            <Text style={styles.muted}>
              {new Date(report.timestamp).toLocaleTimeString()}
            </Text>
          </View>
          <Text
            style={[
              styles.severity,
              anomaly.severity === "critical"
                ? styles.criticalText
                : styles.warningText
            ]}
          >
            {anomaly.severity.toUpperCase()}
          </Text>
        </View>
      ))}
      {!anomalies.length ? (
        <View style={styles.empty}>
          <Text style={styles.muted}>
            No unusual CPU, memory, or disk spikes in this range.
          </Text>
        </View>
      ) : null}
      <Text style={styles.section}>RECENT SAMPLES</Text>
      {filtered.slice(0, 30).map((report) => (
        <View key={report.id} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>
              {new Date(report.timestamp).toLocaleString()}
            </Text>
            <Text style={styles.muted}>
              {report.uptimeSeconds
                ? `Uptime ${formatUptime(report.uptimeSeconds)}`
                : "Uptime unavailable"}
              {report.diskPercent == null
                ? ""
                : ` · Disk ${report.diskPercent.toFixed(1)}%`}
            </Text>
          </View>
          <Text style={styles.rowValue}>
            CPU {report.cpuPercent}% RAM {report.memoryPercent}%
          </Text>
        </View>
      ))}
      {!reports.length && !error ? (
        <View style={styles.empty}>
          <Text style={styles.muted}>No historical samples yet.</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

function average(values: number[]) {
  if (!values.length) return "—";
  return (
    values.reduce((sum, value) => sum + value, 0) / values.length
  ).toFixed(1);
}

function formatUptime(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const days = Math.floor(hours / 24);
  return days ? `${days}d ${hours % 24}h` : `${hours}h`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#080D18" },
  content: { padding: 22, paddingTop: 64, paddingBottom: 40 },
  eyebrow: {
    color: "#7C9CFF",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 2
  },
  title: { color: "#F4F7FF", fontSize: 30, fontWeight: "800", marginTop: 8 },
  subtitle: { color: "#92A0B9", fontSize: 12, marginTop: 6 },
  error: { color: "#FF8C8C", marginTop: 16 },
  rangeRow: { flexDirection: "row", gap: 8, marginTop: 18 },
  range: {
    flex: 1,
    alignItems: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#293650",
    paddingVertical: 10
  },
  rangeActive: { backgroundColor: "#253B70", borderColor: "#5578F6" },
  rangeText: { color: "#DDE6FF", fontSize: 12, fontWeight: "700" },
  summary: { flexDirection: "row", gap: 8, marginTop: 22 },
  metric: {
    flex: 1,
    minWidth: 0,
    backgroundColor: "#121B2D",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#202D45",
    padding: 12
  },
  anomalySummary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#121B2D",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#202D45",
    padding: 12,
    marginTop: 8
  },
  anomalySummaryLabel: {
    color: "#92A0B9",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1
  },
  anomalySummaryValue: { color: "#F4F7FF", fontSize: 16, fontWeight: "800" },
  exportRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  export: {
    flex: 1,
    alignItems: "center",
    backgroundColor: "#19243A",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#293650",
    paddingVertical: 12
  },
  exportText: { color: "#DDE6FF", fontWeight: "700", fontSize: 12 },
  muted: { color: "#92A0B9", fontSize: 11 },
  value: { color: "#F4F7FF", fontSize: 18, fontWeight: "800", marginTop: 8 },
  section: {
    color: "#8290AA",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.5,
    marginTop: 28,
    marginBottom: 12
  },
  sectionHint: {
    color: "#65738C",
    fontSize: 10,
    marginTop: -7,
    marginBottom: 12
  },
  row: {
    backgroundColor: "#121B2D",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#202D45",
    padding: 15,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center"
  },
  warningRow: { borderColor: "#69532C" },
  criticalRow: { borderColor: "#703845" },
  severity: {
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 0.7,
    marginLeft: 8
  },
  warningText: { color: "#F2C66D" },
  criticalText: { color: "#FF8C8C" },
  rowTitle: { color: "#F4F7FF", fontWeight: "700", fontSize: 12 },
  rowValue: { color: "#8290AA", fontSize: 11, marginLeft: 8 },
  empty: { backgroundColor: "#121B2D", borderRadius: 14, padding: 18 }
});
