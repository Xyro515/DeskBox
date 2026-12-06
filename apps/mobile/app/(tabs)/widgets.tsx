import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, TextInput, View, StyleSheet, useWindowDimensions } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiGet, getConnection } from "../../src/api";
import { ScalePressable } from "../../src/ScalePressable";

type Shortcut = { id: string; label: string; description: string };
type AvailableApplication = { label: string; target: string };

export default function Widgets() {
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const horizontalPadding = Math.max(16, Math.min(32, width * 0.025));
  const [shortcuts, setShortcuts] = useState<Shortcut[]>([]);
  const [pinned, setPinned] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [kind, setKind] = useState<"application" | "folder" | "url">("application");
  const [label, setLabel] = useState("");
  const [target, setTarget] = useState("");
  const [availableApplications, setAvailableApplications] = useState<AvailableApplication[]>([]);
  const [applicationSearch, setApplicationSearch] = useState("");
  const [showApplications, setShowApplications] = useState(false);
  const [loadingApplications, setLoadingApplications] = useState(false);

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

  async function togglePin(id: string) {
    const next = pinned.includes(id) ? pinned.filter(item => item !== id) : [...pinned, id];
    setPinned(next);
    await AsyncStorage.setItem("phonebox_pinned_shortcuts", JSON.stringify(next));
  }

  async function run(id: string) {
    try {
      const { url, token } = await getConnection();
      if (!url || !token) throw new Error("Configure the desktop connection in Settings.");
      const response = await fetch(`${url}/api/v1/shortcuts/${id}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!response.ok) throw new Error(`Shortcut returned ${response.status}`);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Shortcut failed");
    }
  }

  async function browseApplications() {
    if (showApplications) {
      setShowApplications(false);
      return;
    }
    setShowApplications(true);
    setLoadingApplications(true);
    try {
      setAvailableApplications(await apiGet<AvailableApplication[]>("/api/v1/shortcuts/apps"));
      setApplicationSearch("");
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to browse laptop apps");
    } finally {
      setLoadingApplications(false);
    }
  }

  async function createShortcut(application?: AvailableApplication) {
    try {
      const { url, token } = await getConnection();
      if (!url || !token) throw new Error("Configure the desktop connection in Settings.");
      const response = await fetch(`${url}/api/v1/shortcuts`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: application ? "application" : kind,
          label: application?.label ?? label,
          target: application?.target ?? target
        })
      });
      if (!response.ok) {
        let message = `Unable to add shortcut (${response.status})`;
        const details = await response.text();
        try {
          const body = JSON.parse(details) as { message?: string };
          message = body.message ?? message;
        } catch {
          message = details || message;
        }
        throw new Error(message);
      }
      setLabel("");
      setTarget("");
      setError("");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to add shortcut");
    }
  }

  async function remove(id: string) {
    try {
      const { url, token } = await getConnection();
      if (!url || !token) throw new Error("Configure the desktop connection in Settings.");
      const response = await fetch(`${url}/api/v1/shortcuts/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!response.ok) throw new Error(await response.text());
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to remove shortcut");
    }
  }

  const filteredApplications = availableApplications.filter(application =>
    application.label.toLowerCase().includes(applicationSearch.trim().toLowerCase())
  );
  const canShowApplications = applicationSearch.trim().length >= 2;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        {
          paddingHorizontal: horizontalPadding,
          paddingTop: landscape ? 24 : 54,
          maxWidth: landscape ? 1400 : undefined
        }
      ]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#5578F6" />}
    >
      <Text style={styles.eyebrow}>APPROVED ACTIONS</Text>
      <Text style={styles.title}>Shortcut widgets</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.editor}>
        <Text style={styles.editorTitle}>Add shortcut</Text>
        <ScalePressable style={styles.browseButton} onPress={() => void browseApplications()}>
          <Text style={styles.browseText}>{showApplications ? "Close laptop apps" : "Browse apps on laptop"}</Text>
        </ScalePressable>
        {showApplications ? (
          <View style={styles.applicationBrowser}>
            <Text style={styles.targetHint}>Apps are discovered from the laptop Desktop and Start Menu.</Text>
            <TextInput
              value={applicationSearch}
              onChangeText={setApplicationSearch}
              placeholder="Search apps"
              placeholderTextColor="#65728A"
              style={styles.input}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {loadingApplications ? <Text style={styles.muted}>Loading apps from laptop...</Text> : null}
            {!loadingApplications && !canShowApplications ? (
              <Text style={styles.muted}>Type at least 2 letters to search {availableApplications.length} laptop apps.</Text>
            ) : null}
            {!loadingApplications && canShowApplications && filteredApplications.length === 0 ? (
              <Text style={styles.muted}>No matching app shortcuts found.</Text>
            ) : null}
            {canShowApplications && filteredApplications.map(application => {
              const added = shortcuts.some(item =>
                !item.id.startsWith("open-") && (
                  item.description === `application: ${application.target}` ||
                  item.label.toLowerCase() === application.label.toLowerCase()
                )
              );
              return (
                <View key={application.target} style={styles.applicationRow}>
                  <View style={styles.applicationInfo}>
                    <Text style={styles.cardTitle}>{application.label}</Text>
                    <Text style={styles.applicationPath} numberOfLines={2}>{application.target}</Text>
                  </View>
                  <ScalePressable
                    disabled={added}
                    style={[styles.appAdd, added && styles.appAdded]}
                    onPress={() => void createShortcut(application)}
                  >
                    <Text style={styles.pinText}>{added ? "Added" : "Add"}</Text>
                  </ScalePressable>
                </View>
              );
            })}
          </View>
        ) : null}
        <View style={styles.kindRow}>
          {(["application", "folder", "url"] as const).map(value => (
            <ScalePressable key={value} style={[styles.kind, kind === value && styles.kindActive]} onPress={() => setKind(value)}>
              <Text style={styles.kindText}>{value}</Text>
            </ScalePressable>
          ))}
        </View>
        <TextInput value={label} onChangeText={setLabel} placeholder="Name" placeholderTextColor="#65728A" style={styles.input} />
        <Text style={styles.targetHint}>
          {kind === "application"
            ? "Paste the full path to an .exe or Windows .lnk file on the PC."
            : kind === "folder"
              ? "Paste the full path to an existing folder on the PC."
              : "Enter a full http:// or https:// address."}
        </Text>
        <TextInput
          value={target}
          onChangeText={setTarget}
          placeholder={kind === "url" ? "https://example.com" : kind === "application" ? "C:\\Users\\you\\Desktop\\App.lnk" : "C:\\Users\\you\\Projects"}
          placeholderTextColor="#65728A"
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <ScalePressable style={styles.add} onPress={() => void createShortcut()}><Text style={styles.addText}>Add shortcut</Text></ScalePressable>
      </View>
      {shortcuts.map(item => (
        <View key={item.id} style={styles.card}>
          <ScalePressable style={styles.run} onPress={() => void run(item.id)}>
            <Text style={styles.cardTitle}>{item.label}</Text>
            <Text style={styles.muted}>{item.description}</Text>
          </ScalePressable>
          <ScalePressable style={[styles.pin, pinned.includes(item.id) && styles.pinned]} onPress={() => void togglePin(item.id)}>
            <Text style={styles.pinText}>{pinned.includes(item.id) ? "Pinned" : "Pin"}</Text>
          </ScalePressable>
          {!item.id.startsWith("open-") ? (
            <ScalePressable style={styles.remove} onPress={() => void remove(item.id)}><Text style={styles.removeText}>Remove</Text></ScalePressable>
          ) : null}
        </View>
      ))}
      {!shortcuts.length && !error ? <View style={styles.empty}><Text style={styles.muted}>No approved shortcuts available.</Text></View> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#080D18" },
  content: { width: "100%", alignSelf: "center", paddingBottom: 32 },
  eyebrow: { color: "#7C9CFF", fontSize: 11, fontWeight: "800", letterSpacing: 2 },
  title: { color: "#F4F7FF", fontSize: 30, fontWeight: "800", marginTop: 8 },
  error: { color: "#FF8C8C", marginTop: 16 },
  card: { marginTop: 12, backgroundColor: "#121B2D", borderRadius: 18, borderWidth: 1, borderColor: "#202D45", flexDirection: "row", alignItems: "center" },
  run: { flex: 1, padding: 18 },
  cardTitle: { color: "#F4F7FF", fontSize: 17, fontWeight: "700" },
  muted: { color: "#92A0B9", marginTop: 6, lineHeight: 18 },
  editor: { marginTop: 18, backgroundColor: "#121B2D", borderRadius: 18, borderWidth: 1, borderColor: "#202D45", padding: 16 },
  editorTitle: { color: "#F4F7FF", fontSize: 15, fontWeight: "800", marginBottom: 12 },
  browseButton: { backgroundColor: "#17243B", borderColor: "#34496D", borderWidth: 1, borderRadius: 10, alignItems: "center", justifyContent: "center", minHeight: 44, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 10 },
  browseText: { color: "#DDE6FF", fontWeight: "700" },
  applicationBrowser: { backgroundColor: "#0D1423", borderRadius: 12, padding: 10, marginBottom: 12 },
  applicationRow: { flexDirection: "row", alignItems: "center", borderTopWidth: 1, borderTopColor: "#202D45", paddingVertical: 10, gap: 8 },
  applicationInfo: { flex: 1 },
  applicationPath: { color: "#8290AA", fontSize: 10, marginTop: 4 },
  appAdd: { borderRadius: 10, borderWidth: 1, borderColor: "#5578F6", backgroundColor: "#253B70", minWidth: 58, minHeight: 40, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, paddingVertical: 8 },
  appAdded: { opacity: 0.55 },
  kindRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  kind: { flex: 1, minHeight: 42, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: "#293650", paddingVertical: 8 },
  kindActive: { backgroundColor: "#253B70", borderColor: "#5578F6" },
  kindText: { color: "#DDE6FF", fontSize: 11, fontWeight: "700" },
  input: { backgroundColor: "#0D1423", color: "#F4F7FF", borderRadius: 10, borderWidth: 1, borderColor: "#293650", minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, marginTop: 8 },
  targetHint: { color: "#8290AA", fontSize: 12, lineHeight: 18, marginTop: 6 },
  add: { backgroundColor: "#5578F6", borderRadius: 10, alignItems: "center", justifyContent: "center", minHeight: 46, padding: 12, marginTop: 12 },
  addText: { color: "#FFFFFF", fontWeight: "800" },
  pin: { marginRight: 12, borderRadius: 10, borderWidth: 1, borderColor: "#293650", minHeight: 42, minWidth: 68, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, paddingVertical: 8 },
  pinned: { backgroundColor: "#253B70", borderColor: "#5578F6" },
  pinText: { color: "#DDE6FF", fontSize: 12, fontWeight: "700" },
  remove: { marginRight: 12, borderRadius: 10, borderWidth: 1, borderColor: "#5A3040", minHeight: 42, minWidth: 76, alignItems: "center", justifyContent: "center", paddingHorizontal: 10, paddingVertical: 8 },
  removeText: { color: "#FF8C8C", fontSize: 11, fontWeight: "700" },
  empty: { marginTop: 18, backgroundColor: "#121B2D", borderRadius: 14, padding: 18 }
});