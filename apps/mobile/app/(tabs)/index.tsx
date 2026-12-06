import { useEffect, useState } from "react";
import { Image, ScrollView, Text, View, StyleSheet, useWindowDimensions } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiGet, apiPost, connectLive, getConnection, type LiveMetrics, type WifiSpeedTestResult } from "../../src/api";
import { ScalePressable } from "../../src/ScalePressable";

type Metrics = LiveMetrics;
type Shortcut = { id: string; label: string; description: string };

const accents = ["#2BD4C4", "#91D52B", "#A989FF", "#FF9D35"];

function formatUptime(seconds: number) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  return days ? `${days}d ${hours}h` : `${hours}h`;
}

function MetricCard({
  label,
  value,
  suffix = "%",
  detail,
  color,
  samples = [],
  progress,
  landscape = false
}: {
  label: string;
  value: string;
  suffix?: string;
  detail?: string;
  color: string;
  samples?: number[];
  progress?: number;
  landscape?: boolean;
}) {
  const points = samples.slice(-16);
  const max = Math.max(1, ...points);
  const clampedProgress = progress === undefined ? undefined : Math.max(0, Math.min(100, progress));

  return (
    <View style={[styles.metricCard, landscape && styles.metricCardLandscape]}>
      <View style={styles.metricHeader}>
        <View style={[styles.metricDot, { backgroundColor: color }]} />
        <Text style={styles.metricLabel}>{label}</Text>
      </View>
      <View style={styles.metricValueRow}>
        <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
        {suffix ? <Text style={[styles.metricSuffix, { color }]}>{suffix}</Text> : null}
      </View>
      {detail ? <Text style={styles.metricDetail} numberOfLines={2}>{detail}</Text> : null}
      {points.length > 1 ? (
        <View style={styles.sparkline}>
          {points.map((point, index) => (
            <View
              key={index}
              style={[
                styles.sparkBar,
                {
                  height: Math.max(3, (point / max) * 28),
                  backgroundColor: color,
                  opacity: 0.35 + (0.65 * (index + 1)) / points.length
                }
              ]}
            />
          ))}
        </View>
      ) : <View style={styles.sparklinePlaceholder} />}
      {clampedProgress !== undefined ? (
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${clampedProgress}%`, backgroundColor: color }]} />
        </View>
      ) : null}
    </View>
  );
}

export default function Home() {
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const horizontalPadding = Math.max(16, Math.min(32, width * 0.02));
  const brandLogoWidth = Math.min(196, Math.max(136, width * 0.46));
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [history, setHistory] = useState<Metrics[]>([]);
  const [shortcuts, setShortcuts] = useState<Shortcut[]>([]);
  const [pinned, setPinned] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [liveStatus, setLiveStatus] = useState<"connecting" | "connected" | "offline">("connecting");
  const [speedTest, setSpeedTest] = useState<WifiSpeedTestResult | null>(null);
  const [speedTestError, setSpeedTestError] = useState("");
  const [testingSpeed, setTestingSpeed] = useState(false);

  function recordMetrics(next: Metrics) {
    setMetrics(next);
    setHistory(current => [...current, next].slice(-24));
  }

  async function refresh() {
    try {
      const [nextMetrics, nextShortcuts, stored] = await Promise.all([
        apiGet<Metrics>("/api/v1/metrics"),
        apiGet<Shortcut[]>("/api/v1/shortcuts"),
        AsyncStorage.getItem("phonebox_pinned_shortcuts")
      ]);
      recordMetrics(nextMetrics);
      setShortcuts(nextShortcuts);
      setPinned(stored ? JSON.parse(stored) as string[] : nextShortcuts.map(item => item.id));
      setError("");
      setLiveStatus("connected");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to connect");
    }
  }

  async function runSpeedTest() {
    setTestingSpeed(true);
    setSpeedTestError("");
    try {
      setSpeedTest(await apiPost<WifiSpeedTestResult>("/api/v1/speed-test"));
    } catch (cause) {
      setSpeedTestError(cause instanceof Error ? cause.message : "Wi-Fi speed test failed.");
    } finally {
      setTestingSpeed(false);
    }
  }

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 10000);
    const disconnect = connectLive(
      (live: LiveMetrics) => recordMetrics(live),
      status => setLiveStatus(status)
    );
    return () => {
      clearInterval(timer);
      disconnect();
    };
  }, []);

  const updatedAt = metrics?.timestamp
    ? new Date(metrics.timestamp).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : "Waiting for telemetry";
  const connected = Boolean(metrics) && liveStatus !== "offline";

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        {
          paddingHorizontal: horizontalPadding,
          paddingTop: landscape ? 24 : 54,
          maxWidth: landscape ? 1500 : undefined
        }
      ]}
    >
      <View style={styles.brandRow}>
        <Image
          source={require("../../assets/deskbox-logo.jpg")}
          style={[styles.brandLogo, { width: brandLogoWidth }]}
          resizeMode="contain"
          accessibilityLabel="DeskBox logo"
        />
        <View style={styles.livePill}>
          <View style={[styles.statusDot, { backgroundColor: connected ? "#39D98A" : liveStatus === "connecting" ? "#F3C969" : "#FF7777" }]} />
          <Text style={styles.liveText}>{connected ? "LIVE" : liveStatus === "connecting" ? "LINKING" : "OFFLINE"}</Text>
        </View>
      </View>

      <Text style={styles.title}>Desktop overview</Text>
      <Text style={styles.subtitle}>Your system, at a glance.</Text>

      <View style={styles.statusCard}>
        <View style={styles.statusCopy}>
          <Text style={styles.statusHeading}>{connected ? "DESKTOP CONNECTED" : liveStatus === "connecting" ? "CONNECTING TO DESKTOP" : "DESKTOP OFFLINE"}</Text>
          <Text style={styles.statusDetail}>
            {metrics?.uptimeSeconds ? `UPTIME ${formatUptime(metrics.uptimeSeconds)}  /  ` : ""}UPDATED {updatedAt}
          </Text>
        </View>
        <ScalePressable
          accessibilityRole="button"
          accessibilityLabel="Refresh desktop metrics"
          style={styles.refreshButton}
          onPress={() => void refresh()}
        >
          <Text style={styles.refreshText}>SYNC</Text>
        </ScalePressable>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.sectionHeading}>
        <Text style={styles.section}>PC PERFORMANCE</Text>
        <Text style={styles.sectionHint}>LIVE TELEMETRY</Text>
      </View>
      <View style={styles.metricGrid}>
        <MetricCard
          label="CPU"
          value={metrics ? String(Math.round(metrics.cpuPercent)) : "—"}
          detail="Processor load"
          color={accents[0]}
          samples={history.map(sample => sample.cpuPercent)}
          progress={metrics?.cpuPercent}
          landscape={landscape}
        />
        <MetricCard
          label="MEMORY"
          value={metrics ? String(Math.round(metrics.memoryPercent)) : "—"}
          detail="System memory"
          color={accents[2]}
          samples={history.map(sample => sample.memoryPercent)}
          progress={metrics?.memoryPercent}
          landscape={landscape}
        />
        {metrics?.gpus?.length ? metrics.gpus.map((gpu, index) => (
          <MetricCard
            key={gpu.index}
            label={`GPU ${gpu.index}`}
            value={gpu.utilizationPercent === null ? "N/A" : String(gpu.utilizationPercent)}
            suffix={gpu.utilizationPercent === null ? "" : "%"}
            detail={[
              gpu.name,
              gpu.temperatureC !== undefined ? `${gpu.temperatureC.toFixed(0)}°C` : "",
              gpu.memoryUsedMb !== undefined && gpu.memoryTotalMb !== undefined
                ? `${gpu.memoryUsedMb} / ${gpu.memoryTotalMb} MB`
                : ""
            ].filter(Boolean).join(" · ")}
            color={accents[(index + 1) % accents.length]}
            samples={history.map(sample => sample.gpus?.find(item => item.index === gpu.index)?.utilizationPercent ?? 0)}
            progress={gpu.utilizationPercent ?? undefined}
            landscape={landscape}
          />
        )) : (
          <MetricCard label="GPU" value="—" detail="No GPU telemetry" color={accents[1]} landscape={landscape} />
        )}
        <MetricCard
          label="DISK"
          value={metrics?.diskPercent === undefined ? "—" : String(Math.round(metrics.diskPercent))}
          detail="System storage"
          color={accents[3]}
          samples={history.map(sample => sample.diskPercent ?? 0)}
          progress={metrics?.diskPercent}
          landscape={landscape}
        />
        <MetricCard
          label="UPTIME"
          value={metrics?.uptimeSeconds ? formatUptime(metrics.uptimeSeconds) : "—"}
          suffix=""
          detail="Since last startup"
          color="#7C9CFF"
          landscape={landscape}
        />
        <View style={[styles.networkCard, landscape && styles.networkCardLandscape]}>
          <View style={styles.networkHeader}>
            <View style={styles.networkTitleCopy}>
              <Text style={styles.networkTitle} numberOfLines={1}>{metrics?.network?.interfaceName ?? "Network unavailable"}</Text>
              <Text style={styles.metricDetail}>Active network · live throughput</Text>
            </View>
            <Text style={[styles.networkLink, { color: accents[3] }]}>
              {metrics?.network?.linkSpeedMbps == null ? "—" : `${metrics.network.linkSpeedMbps.toFixed(0)} Mbps`}
            </Text>
          </View>
          <View style={styles.networkStats}>
            <View style={styles.networkStat}>
              <Text style={styles.networkStatLabel}>DOWNLOAD</Text>
              <Text style={[styles.networkStatValue, { color: accents[3] }]}>
                {metrics?.network ? `${metrics.network.downloadMbps.toFixed(1)} Mbps` : "—"}
              </Text>
            </View>
            <View style={styles.networkDivider} />
            <View style={styles.networkStat}>
              <Text style={styles.networkStatLabel}>UPLOAD</Text>
              <Text style={[styles.networkStatValue, { color: "#77B7FF" }]}>
                {metrics?.network ? `${metrics.network.uploadMbps.toFixed(1)} Mbps` : "—"}
              </Text>
            </View>
          </View>
          <View style={[styles.sparkline, styles.networkSparkline]}>
            {history.length > 1 ? history.slice(-16).map((sample, index, samples) => {
                const throughput = (sample.network?.downloadMbps ?? 0) + (sample.network?.uploadMbps ?? 0);
                const maxThroughput = Math.max(1, ...samples.map(item => (item.network?.downloadMbps ?? 0) + (item.network?.uploadMbps ?? 0)));
                return (
                  <View
                    key={index}
                    style={[
                      styles.sparkBar,
                      {
                        height: Math.max(3, (throughput / maxThroughput) * 22),
                        backgroundColor: accents[3],
                        opacity: 0.35 + (0.65 * (index + 1)) / samples.length
                      }
                    ]}
                  />
                );
              }) : <View style={styles.networkSparklinePlaceholder} />}
          </View>
          <View style={styles.speedTestRow}>
            <View style={styles.speedTestCopy}>
              <Text style={styles.speedTestLabel}>
                {speedTestError ? "SPEED TEST FAILED" : speedTest ? `WI-FI TEST · ${speedTest.interfaceName}` : "WI-FI SPEED TEST"}
              </Text>
              <Text style={styles.speedTestDetail} numberOfLines={2}>
                {speedTestError
                  ? speedTestError
                  : testingSpeed
                  ? "Testing the Wi-Fi connection…"
                  : speedTest
                  ? `↓ ${speedTest.downloadMbps.toFixed(1)} Mbps  /  ↑ ${speedTest.uploadMbps.toFixed(1)} Mbps`
                  : "10 MB down + 2 MB up to Cloudflare"}
              </Text>
            </View>
            <ScalePressable
              accessibilityRole="button"
              accessibilityLabel="Run Wi-Fi internet speed test"
              disabled={testingSpeed}
              style={[styles.speedTestButton, testingSpeed && styles.speedTestButtonDisabled]}
              onPress={() => void runSpeedTest()}
            >
              <Text style={styles.speedTestButtonText}>{testingSpeed ? "TESTING" : "RUN TEST"}</Text>
            </ScalePressable>
          </View>
        </View>
      </View>

      <View style={styles.sectionHeading}>
        <Text style={styles.section}>QUICK LAUNCH</Text>
        <Text style={styles.sectionHint}>APPROVED</Text>
      </View>
      <View style={styles.shortcutGrid}>
        {shortcuts.filter(item => pinned.includes(item.id)).map((item, index) => {
          const color = accents[index % accents.length];
          return (
            <ScalePressable
              key={item.id}
              style={[styles.shortcut, landscape && styles.shortcutLandscape, { borderColor: color }]}
              onPress={async () => {
                try {
                  const { url, token } = await getConnection();
                  if (!url || !token) throw new Error("Configure Settings first");
                  await fetch(`${url}/api/v1/shortcuts/${item.id}`, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${token}` }
                  });
                } catch (cause) {
                  setError(cause instanceof Error ? cause.message : "Shortcut failed");
                }
              }}
            >
              <View style={[styles.shortcutIcon, { borderColor: color }]}>
                <Text style={[styles.shortcutInitial, { color }]}>{item.label.slice(0, 1).toUpperCase()}</Text>
              </View>
              <Text style={styles.shortcutText} numberOfLines={1}>{item.label}</Text>
            </ScalePressable>
          );
        })}
        {!shortcuts.filter(item => pinned.includes(item.id)).length ? (
          <View style={styles.emptyShortcuts}>
            <Text style={styles.emptyText}>Pin approved shortcuts in Widgets to add quick launch buttons here.</Text>
          </View>
        ) : null}
      </View>

      <Text style={styles.footer}>LOCAL-FIRST  ·  LIVE METRICS  ·  APPROVED SHORTCUTS</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#08090D" },
  content: { width: "100%", alignSelf: "center", paddingBottom: 32 },
  brandRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brandLogo: { height: 82, borderRadius: 10, backgroundColor: "white" },
  livePill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#14191D", borderWidth: 1, borderColor: "#293238", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  liveText: { color: "#D4DBE4", fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  title: { color: "#F2F4F7", fontSize: 30, fontWeight: "700", marginTop: 18, letterSpacing: -0.5 },
  subtitle: { color: "#818A9A", fontSize: 14, marginTop: 4 },
  statusCard: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#111317", borderWidth: 1, borderColor: "#24262C", borderRadius: 18, padding: 14, marginTop: 20 },
  statusCopy: { flex: 1, paddingRight: 8 },
  statusHeading: { color: "#DCE3EA", fontSize: 11, fontWeight: "800", letterSpacing: 0.8 },
  statusDetail: { color: "#737D8B", fontSize: 10, marginTop: 6 },
  refreshButton: { backgroundColor: "#1C2830", borderWidth: 1, borderColor: "#31545A", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  refreshText: { color: "#2BD4C4", fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  error: { color: "#FF8C8C", fontSize: 12, marginTop: 12 },
  sectionHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 28, marginBottom: 11 },
  section: { color: "#D3D7DF", fontSize: 10, fontWeight: "800", letterSpacing: 1.6 },
  sectionHint: { color: "#59616D", fontSize: 9, fontWeight: "700", letterSpacing: 1.1 },
  metricGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metricCard: { flexBasis: "47%", flexGrow: 1, minWidth: "46%", backgroundColor: "#111317", borderWidth: 1, borderColor: "#25272D", borderRadius: 17, padding: 13, minHeight: 145 },
  metricCardLandscape: { flexBasis: "23%", minWidth: "23%", minHeight: 132 },
  metricHeader: { flexDirection: "row", alignItems: "center", gap: 7 },
  metricDot: { width: 7, height: 7, borderRadius: 4 },
  metricLabel: { color: "#AEB6C2", fontSize: 10, fontWeight: "800", letterSpacing: 1.2 },
  metricValueRow: { flexDirection: "row", alignItems: "baseline", marginTop: 10, gap: 4 },
  metricValue: { color: "#F1F4F8", fontSize: 27, fontWeight: "700", flexShrink: 1 },
  metricSuffix: { fontSize: 12, fontWeight: "700" },
  metricDetail: { color: "#76808E", fontSize: 10, lineHeight: 14, marginTop: 4, minHeight: 14 },
  sparkline: { height: 30, flexDirection: "row", alignItems: "flex-end", gap: 3, marginTop: 8 },
  sparkBar: { flex: 1, minWidth: 2, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  sparklinePlaceholder: { height: 38 },
  progressTrack: { height: 3, backgroundColor: "#282A30", borderRadius: 2, overflow: "hidden", marginTop: 7 },
  progressFill: { height: "100%", borderRadius: 2 },
  networkCard: { flexBasis: "47%", flexGrow: 1, minWidth: "46%", minHeight: 145, backgroundColor: "#111317", borderWidth: 1, borderColor: "#25272D", borderRadius: 17, padding: 13 },
  networkCardLandscape: { flexBasis: "23%", minWidth: "23%", minHeight: 132, padding: 11 },
  networkHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  networkTitleCopy: { flex: 1, minWidth: 0, paddingRight: 6 },
  networkTitle: { color: "#E3E7ED", fontSize: 11, fontWeight: "700" },
  networkLink: { fontSize: 10, fontWeight: "800" },
  networkStats: { flexDirection: "row", marginTop: 12, marginBottom: 0 },
  networkStat: { flex: 1 },
  networkStatLabel: { color: "#6E7785", fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  networkStatValue: { fontSize: 12, fontWeight: "700", marginTop: 4 },
  networkDivider: { width: 1, backgroundColor: "#292B31", marginHorizontal: 8 },
  networkSparkline: { height: 22, marginTop: 4 },
  networkSparklinePlaceholder: { height: 22, flex: 1 },
  speedTestRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 10, paddingTop: 9, borderTopWidth: 1, borderTopColor: "#292B31" },
  speedTestCopy: { flex: 1, minWidth: 0 },
  speedTestLabel: { color: "#AEB6C2", fontSize: 8, fontWeight: "800", letterSpacing: 0.8 },
  speedTestDetail: { color: "#76808E", fontSize: 9, lineHeight: 13, marginTop: 3 },
  speedTestButton: { backgroundColor: "#1C2830", borderWidth: 1, borderColor: "#31545A", borderRadius: 9, paddingHorizontal: 9, paddingVertical: 8 },
  speedTestButtonDisabled: { opacity: 0.6 },
  speedTestButtonText: { color: "#2BD4C4", fontSize: 8, fontWeight: "800", letterSpacing: 0.7 },
  shortcutGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  shortcut: { flexBasis: "47%", flexGrow: 1, minWidth: "46%", minHeight: 65, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#111317", borderWidth: 1, borderRadius: 13, paddingHorizontal: 11, paddingVertical: 10 },
  shortcutLandscape: { flexBasis: "23%", minWidth: "23%" },
  shortcutIcon: { width: 32, height: 32, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: 10, backgroundColor: "#1B1D22" },
  shortcutInitial: { fontSize: 14, fontWeight: "800" },
  shortcutText: { color: "#DCE1E8", fontSize: 10, fontWeight: "700", flex: 1 },
  emptyShortcuts: { width: "100%", backgroundColor: "#111317", borderWidth: 1, borderColor: "#25272D", borderRadius: 13, padding: 14 },
  emptyText: { color: "#7A8492", fontSize: 11, lineHeight: 16 },
  footer: { color: "#515966", textAlign: "center", fontSize: 8, fontWeight: "700", letterSpacing: 1, marginTop: 28 }
});
