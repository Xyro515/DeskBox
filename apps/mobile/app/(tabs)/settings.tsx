import { useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, Alert } from "react-native";
import { saveConnection } from "../src/api";

export default function Settings() {
  const [url, setUrl] = useState("http://127.0.0.1:8787");
  const [token, setToken] = useState("");
  const [mode, setMode] = useState<"USB" | "Wi-Fi">("USB");
  async function save() {
    try {
      await saveConnection(url, token);
      Alert.alert("Saved", "Desktop connection settings saved securely.");
    } catch { Alert.alert("Error", "Could not save connection settings."); }
  }
  return <View style={s.screen}>
    <Text style={s.title}>Connection settings</Text>
    <Text style={s.help}>USB mode requires adb reverse. Wi-Fi mode requires the HTTPS LAN URL and a trusted certificate.</Text>
    <View style={s.row}>
      {(["USB", "Wi-Fi"] as const).map(m => <Pressable key={m} onPress={() => { setMode(m); setUrl(m === "USB" ? "http://127.0.0.1:8787" : "https://192.168.1.10:8787"); }} style={[s.mode, mode === m && s.active]}><Text style={s.modeText}>{m}</Text></Pressable>)}
    </View>
    <Text style={s.label}>Agent URL</Text>
    <TextInput value={url} onChangeText={setUrl} autoCapitalize="none" style={s.input} placeholderTextColor="#65728A"/>
    <Text style={s.label}>Pairing token</Text>
    <TextInput value={token} onChangeText={setToken} secureTextEntry autoCapitalize="none" style={s.input} placeholder="Paste desktop token" placeholderTextColor="#65728A"/>
    <Pressable style={s.save} onPress={save}><Text style={s.saveText}>Save securely</Text></Pressable>
  </View>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#080D18", padding: 22, paddingTop: 64 },
  title: { color: "#F4F7FF", fontSize: 27, fontWeight: "800" },
  help: { color: "#92A0B9", lineHeight: 20, marginTop: 12 },
  row: { flexDirection: "row", gap: 10, marginTop: 24 },
  mode: { borderWidth: 1, borderColor: "#293650", padding: 12, borderRadius: 12, flex: 1, alignItems: "center" },
  active: { backgroundColor: "#253B70", borderColor: "#5578F6" },
  modeText: { color: "#F4F7FF", fontWeight: "700" },
  label: { color: "#A8B4CC", marginTop: 22, marginBottom: 8, fontWeight: "700" },
  input: { backgroundColor: "#121B2D", color: "#F4F7FF", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#293650" },
  save: { backgroundColor: "#5578F6", borderRadius: 12, padding: 16, alignItems: "center", marginTop: 28 },
  saveText: { color: "white", fontWeight: "800" }
});
