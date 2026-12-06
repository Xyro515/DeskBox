import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, View, StyleSheet, useWindowDimensions } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiGet, getConnection } from "../../src/api";
import { ScalePressable } from "../../src/ScalePressable";

type Shortcut = { id: string; label: string; description: string };

const brandColors: Array<{ match: RegExp; color: string }> = [
  { match: /notepad/i, color: "#0078D4" },
  { match: /calculator/i, color: "#0078D4" },
  { match: /visual studio code|vs code|vscode/i, color: "#007ACC" },
  { match: /valorant/i, color: "#FF4655" },
  { match: /roblox/i, color: "#F2F2F2" },
  { match: /modrinth/i, color: "#1BD96A" },
  { match: /voicemod/i, color: "#5865F2" },
  { match: /discord/i, color: "#5865F2" },
  { match: /cloudflare/i, color: "#F38020" }
];

function getBrandColor(label: string) {
  return brandColors.find(({ match }) => match.test(label))?.color ?? "#94A3B8";
}

export default function QuickLaunch() {
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const columns = landscape ? (width >= 700 ? 5 : 4) : 2;
  const horizontalPadding = Math.max(16, Math.min(32, width * 0.02));
  const [shortcuts, setShortcuts] = useState<Shortcut[]>([]);
  const [pinned, setPinned] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [launchingId, setLaunchingId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [items, stored] = await Promise.all([
        apiGet<Shortcut[]>("/api/v1/shortcuts"),
        AsyncStorage.getItem("phonebox_pinned_shortcuts")
      ]);
      setShortcuts(items);
      setPinned(stored ? JSON.parse(stored) as string[] : items.map(item => item.id));
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load shortcuts");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function launch(shortcut: Shortcut) {
    setLaunchingId(shortcut.id);
    setStatus("");
    try {
      const { url, token } = await getConnection();
      if (!url || !token) throw new Error("Configure the desktop connection in Settings.");
      const response = await fetch(`${url}/api/v1/shortcuts/${shortcut.id}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!response.ok) throw new Error(`Shortcut returned ${response.status}`);
      setError("");
      setStatus(`${shortcut.label} launched on your desktop.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to launch shortcut");
    } finally {
      setLaunchingId(null);
    }
  }

  const pinnedShortcuts = shortcuts.filter(shortcut => pinned.includes(shortcut.id));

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
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#2BD4C4" />}
    >
      <Text style={styles.eyebrow}>APPROVED ACTIONS</Text>
      <Text style={styles.title}>Quick Launch</Text>
      <Text style={styles.subtitle}>Open your pinned desktop apps with one tap.</Text>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {status ? <Text style={styles.status}>{status}</Text> : null}

      <View style={styles.grid}>
        {pinnedShortcuts.map(shortcut => {
          const color = getBrandColor(shortcut.label);
          const launching = launchingId === shortcut.id;
          const description = shortcut.id.startsWith("open-") ? shortcut.description : "Custom shortcut";
          return (
            <ScalePressable
              key={shortcut.id}
              accessibilityRole="button"
              accessibilityLabel={`Launch ${shortcut.label} on desktop`}
              disabled={launchingId !== null}
              style={[
                styles.shortcut,
                landscape && (columns === 5 ? styles.shortcutLandscapeWide : styles.shortcutLandscape),
                { borderColor: color },
                launching && styles.launching
              ]}
              onPress={() => void launch(shortcut)}
            >
              <View style={[styles.icon, { borderColor: color, backgroundColor: `${color}14` }]}>
                <Text style={[styles.initial, { color }]}>{shortcut.label.slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={styles.shortcutCopy}>
                <Text style={styles.shortcutTitle} numberOfLines={1}>{shortcut.label}</Text>
                <Text style={styles.description} numberOfLines={landscape ? 1 : 2}>{description}</Text>
              </View>
              <Text style={[styles.openLabel, { color }]}>{launching ? "..." : "OPEN"}</Text>
            </ScalePressable>
          );
        })}
      </View>

      {!pinnedShortcuts.length && !error ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No pinned shortcuts</Text>
          <Text style={styles.emptyText}>Pin desktop apps in the Widgets tab to add them here.</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#08090D" },
  content: { width: "100%", alignSelf: "center", paddingBottom: 32 },
  eyebrow: { color: "#8D99AD", fontSize: 10, fontWeight: "800", letterSpacing: 1.8 },
  title: { color: "#F2F4F7", fontSize: 30, fontWeight: "700", marginTop: 18, letterSpacing: -0.5 },
  subtitle: { color: "#818A9A", fontSize: 14, marginTop: 4, marginBottom: 22 },
  error: { color: "#FF8C8C", fontSize: 12, marginBottom: 14 },
  status: { color: "#39D98A", fontSize: 12, marginBottom: 14 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  shortcut: { flexBasis: "47%", flexGrow: 1, minWidth: "46%", minHeight: 100, backgroundColor: "#111317", borderWidth: 1, borderRadius: 14, padding: 10 },
  shortcutLandscape: { flexBasis: "23%", minWidth: "23%", minHeight: 88, padding: 9 },
  shortcutLandscapeWide: { flexBasis: "18%", minWidth: "18%", minHeight: 84, padding: 8 },
  launching: { opacity: 0.65 },
  icon: { width: 28, height: 28, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: 9 },
  initial: { fontSize: 13, fontWeight: "800" },
  shortcutCopy: { flex: 1, marginTop: 8 },
  shortcutTitle: { color: "#E7EAF0", fontSize: 12, fontWeight: "700" },
  description: { color: "#76808E", fontSize: 9, lineHeight: 12, marginTop: 3 },
  openLabel: { position: "absolute", right: 10, top: 14, fontSize: 8, fontWeight: "800", letterSpacing: 0.8 },
  empty: { backgroundColor: "#111317", borderWidth: 1, borderColor: "#25272D", borderRadius: 16, padding: 16 },
  emptyTitle: { color: "#E7EAF0", fontSize: 14, fontWeight: "700" },
  emptyText: { color: "#7A8492", fontSize: 11, lineHeight: 16, marginTop: 7 }
});
