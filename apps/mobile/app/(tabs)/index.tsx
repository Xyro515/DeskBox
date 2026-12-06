import { useEffect, useState } from "react";
import { ScrollView, Text, View, Pressable, StyleSheet } from "react-native";
import { apiGet } from "../src/api";

type Metrics = { cpuPercent: number; memoryPercent: number; diskPercent?: number; timestamp: string };
type Codex = { available: boolean; recentSessionFiles: Array<{ name: string; modifiedAt: string }>; note: string };

function Metric({ label, value, suffix = "%" }: { label: string; value: number | string; suffix?: string }) {
  return <View style={styles.metric}><Text style={styles.muted}>{label}</Text><Text style={styles.value}>{value}{suffix}</Text></View>;
}

export default function Home() {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [codex, setCodex] = useState<Codex | null>(null);
  const [error, setError] = useState("");
  async function refresh() {
    try {
      const [m, c] = await Promise.all([
        apiGet<Metrics>("/api/v1/metrics"),
        apiGet<Codex>("/api/v1/codex/summary")
      ]);
      setMetrics(m); setCodex(c); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to connect"); }
  }
  useEffect(() => { refresh(); const t = setInterval(refresh, 5000); return () => clearInterval(t); }, []);
  return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <Text style={styles.eyebrow}>PHONEBOX LITE</Text>
    <Text style={styles.title}>Your desktop, at a glance.</Text>
    <View style={styles.status}><View style={styles.dot}/><Text style={styles.statusText}>{metrics ? "Desktop connected" : "Waiting for desktop"}</Text></View>
    {error ? <Text style={styles.error}>{error}</Text> : null}
    <Text style={styles.section}>PC PERFORMANCE</Text>
    <View style={styles.grid}>
      <Metric label="CPU" value={metrics?.cpuPercent ?? "—"}/>
      <Metric label="MEMORY" value={metrics?.memoryPercent ?? "—"}/>
      <Metric label="DISK" value={metrics?.diskPercent ?? "—"}/>
    </View>
    <Text style={styles.section}>CODEX ACTIVITY</Text>
    <View style={styles.card}>
      <Text style={styles.cardTitle}>OpenAI Codex</Text>
      <Text style={styles.muted}>{codex?.available ? `${codex.recentSessionFiles.length} recent session files found` : "Session data not detected yet"}</Text>
      <Text style={styles.note}>{codex?.note ?? "Connect to your Windows agent to load local reports."}</Text>
    </View>
    <Text style={styles.section}>QUICK SHORTCUTS</Text>
    <View style={styles.grid}>
      {["open-vscode", "open-notepad", "open-calculator"].map((id) =>
        <Pressable key={id} style={styles.shortcut} onPress={async () => {
          try {
            const { url, token } = await (await import("expo-secure-store")).getItemAsync("agent_url").then(async url => ({
              url, token: await (await import("expo-secure-store")).getItemAsync("agent_token")
            }));
            if (!url || !token) throw new Error("Configure Settings first");
            await fetch(`${url}/api/v1/shortcuts/${id}`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
          } catch (e) { setError(e instanceof Error ? e.message : "Shortcut failed"); }
        }}>
          <Text style={styles.shortcutText}>{id.replace("open-", "").toUpperCase()}</Text>
        </Pressable>
      )}
    </View>
    <Pressable style={styles.refresh} onPress={refresh}><Text style={styles.refreshText}>Refresh reports</Text></Pressable>
    <Text style={styles.footer}>Local-first • Read-only reports • Approved shortcuts</Text>
  </ScrollView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#080D18" },
  content: { padding: 22, paddingTop: 64, paddingBottom: 40 },
  eyebrow: { color: "#7C9CFF", fontSize: 11, fontWeight: "800", letterSpacing: 2 },
  title: { color: "#F4F7FF", fontSize: 30, fontWeight: "800", marginTop: 10, lineHeight: 36 },
  status: { flexDirection: "row", alignItems: "center", marginTop: 18, gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#39D98A" },
  statusText: { color: "#A8B4CC", fontSize: 13 },
  error: { color: "#FF8C8C", marginTop: 12 },
  section: { color: "#8290AA", fontSize: 11, fontWeight: "800", letterSpacing: 1.5, marginTop: 30, marginBottom: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metric: { backgroundColor: "#121B2D", borderColor: "#202D45", borderWidth: 1, borderRadius: 18, padding: 16, minWidth: "30%", flexGrow: 1 },
  muted: { color: "#92A0B9", fontSize: 12 },
  value: { color: "#F4F7FF", fontSize: 26, fontWeight: "800", marginTop: 8 },
  card: { backgroundColor: "#121B2D", borderColor: "#202D45", borderWidth: 1, borderRadius: 18, padding: 18 },
  cardTitle: { color: "#F4F7FF", fontSize: 17, fontWeight: "700", marginBottom: 8 },
  note: { color: "#71809A", fontSize: 11, marginTop: 12, lineHeight: 16 },
  shortcut: { backgroundColor: "#19243A", borderRadius: 14, padding: 16, flexGrow: 1, minWidth: "30%", alignItems: "center" },
  shortcutText: { color: "#DDE6FF", fontWeight: "700", fontSize: 11 },
  refresh: { backgroundColor: "#5578F6", borderRadius: 14, padding: 16, alignItems: "center", marginTop: 26 },
  refreshText: { color: "white", fontWeight: "800" },
  footer: { color: "#65728A", fontSize: 11, textAlign: "center", marginTop: 24 }
});
