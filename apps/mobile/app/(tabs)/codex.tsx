import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, View, StyleSheet } from "react-native";
import { apiGet } from "../../src/api";

type CodexSummary = {
  available: boolean;
  sessionsDirectoryFound: boolean;
  recentSessionFiles: Array<{ name: string; modifiedAt: string; sizeBytes: number }>;
  note: string;
};

export default function Codex() {
  const [data, setData] = useState<CodexSummary | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      setData(await apiGet<CodexSummary>("/api/v1/codex/summary"));
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load Codex activity");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#5578F6" />}
    >
      <Text style={styles.eyebrow}>LOCAL CODEX</Text>
      <Text style={styles.title}>Session activity</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.statusCard}>
        <View style={[styles.dot, data?.available ? styles.online : styles.offline]} />
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{data?.available ? "Session metadata available" : "No recent metadata"}</Text>
          <Text style={styles.muted}>{data?.note ?? "Loading supported local session data..."}</Text>
        </View>
      </View>
      <Text style={styles.section}>RECENT SESSION FILES</Text>
      {data?.recentSessionFiles.map(file => (
        <View key={`${file.name}-${file.modifiedAt}`} style={styles.fileCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.fileName}>{file.name}</Text>
            <Text style={styles.muted}>{new Date(file.modifiedAt).toLocaleString()}</Text>
          </View>
          <Text style={styles.size}>{Math.max(1, Math.round(file.sizeBytes / 1024))} KB</Text>
        </View>
      ))}
      {!error && data?.recentSessionFiles.length === 0 ? (
        <View style={styles.empty}><Text style={styles.muted}>No supported session files found.</Text></View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#080D18" },
  content: { padding: 22, paddingTop: 64, paddingBottom: 40 },
  eyebrow: { color: "#7C9CFF", fontSize: 11, fontWeight: "800", letterSpacing: 2 },
  title: { color: "#F4F7FF", fontSize: 30, fontWeight: "800", marginTop: 8 },
  error: { color: "#FF8C8C", marginTop: 16 },
  statusCard: { marginTop: 22, backgroundColor: "#121B2D", borderRadius: 18, borderWidth: 1, borderColor: "#202D45", padding: 18, flexDirection: "row", gap: 12 },
  dot: { width: 9, height: 9, borderRadius: 5, marginTop: 5 },
  online: { backgroundColor: "#39D98A" },
  offline: { backgroundColor: "#7B879D" },
  cardTitle: { color: "#F4F7FF", fontSize: 16, fontWeight: "700" },
  muted: { color: "#92A0B9", lineHeight: 18, marginTop: 6 },
  section: { color: "#8290AA", fontSize: 11, fontWeight: "800", letterSpacing: 1.5, marginTop: 28, marginBottom: 12 },
  fileCard: { backgroundColor: "#121B2D", borderRadius: 14, borderWidth: 1, borderColor: "#202D45", padding: 15, marginBottom: 10, flexDirection: "row", alignItems: "center" },
  fileName: { color: "#F4F7FF", fontWeight: "700" },
  size: { color: "#8290AA", fontSize: 12, marginLeft: 12 },
  empty: { backgroundColor: "#121B2D", borderRadius: 14, padding: 18 }
});