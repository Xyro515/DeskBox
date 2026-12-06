import { useEffect, useRef, useState } from "react";
import { CameraView, useCameraPermissions } from "expo-camera";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Alert,
  ScrollView,
  useWindowDimensions,
  Modal,
  Platform
} from "react-native";
import { getConnection, removeConnection, saveConnection } from "../../src/api";
import { ScalePressable } from "../../src/ScalePressable";

type PairingPayload = {
  type: "phonebox-pair";
  version: 1;
  url: string;
  code: string;
};

function parsePairingPayload(data: string): PairingPayload {
  let value: unknown;
  try {
    value = JSON.parse(data) as unknown;
  } catch {
    throw new Error("This QR code is not a DeskBox pairing code.");
  }
  if (
    typeof value !== "object" ||
    value === null ||
    !("type" in value) ||
    !("version" in value) ||
    !("url" in value) ||
    !("code" in value)
  ) {
    throw new Error("This QR code is not a DeskBox pairing code.");
  }
  if (
    value.type !== "phonebox-pair" ||
    value.version !== 1 ||
    typeof value.url !== "string" ||
    typeof value.code !== "string" ||
    !/^[a-f0-9]{32}$/i.test(value.code)
  ) {
    throw new Error("This QR code is not a valid DeskBox pairing code.");
  }

  let url: URL;
  try {
    url = new URL(value.url);
  } catch {
    throw new Error("The QR code contains an invalid agent URL.");
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    (url.protocol === "http:" && !loopback) ||
    url.username !== "" ||
    url.password !== "" ||
    url.search !== "" ||
    url.hash !== "" ||
    url.pathname !== "/"
  ) {
    throw new Error("Use a trusted HTTPS pairing URL, or localhost for USB.");
  }

  return {
    type: "phonebox-pair",
    version: 1,
    url: url.toString().replace(/\/$/, ""),
    code: value.code
  };
}

export default function Settings() {
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const horizontalPadding = Math.max(16, Math.min(32, width * 0.025));
  const [url, setUrl] = useState("http://127.0.0.1:8787");
  const [token, setToken] = useState("");
  const [mode, setMode] = useState<"USB" | "Wi-Fi">("USB");
  const [status, setStatus] = useState("");
  const [scannerVisible, setScannerVisible] = useState(false);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const scanLocked = useRef(false);
  const modernScannerSubscription = useRef<ReturnType<
    typeof CameraView.onModernBarcodeScanned
  > | null>(null);
  const scanGuideSize = Math.min(
    340,
    Math.round(Math.min(width, height) * 0.72)
  );
  useEffect(() => {
    void getConnection().then((connection) => {
      if (connection.url) setUrl(connection.url);
      if (connection.token) setToken(connection.token);
      if (connection.url?.startsWith("https://")) setMode("Wi-Fi");
      else if (connection.url) setMode("USB");
    });
  }, []);
  useEffect(
    () => () => {
      modernScannerSubscription.current?.remove();
    },
    []
  );
  async function save() {
    try {
      await saveConnection(url, token);
      const response = await fetch(`${url.replace(/\/$/, "")}/api/v1/health`);
      if (!response.ok) throw new Error(`Agent returned ${response.status}`);
      setStatus("Saved and connected.");
      Alert.alert("Saved", "Desktop connection settings saved and verified.");
    } catch {
      Alert.alert("Error", "Could not save connection settings.");
    }
  }
  function forgetDesktop() {
    Alert.alert(
      "Forget desktop?",
      "This removes the saved pairing token and disconnects DeskBox. Scan a new desktop QR to pair again.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Forget desktop",
          style: "destructive",
          onPress: () => {
            void removeConnection()
              .then(() => {
                setToken("");
                setUrl("http://127.0.0.1:8787");
                setMode("USB");
                setStatus(
                  "Desktop forgotten. Scan a new desktop QR to reconnect."
                );
              })
              .catch(() =>
                Alert.alert(
                  "Error",
                  "Could not remove the saved desktop connection."
                )
              );
          }
        }
      ]
    );
  }
  async function openScanner() {
    const cameraPermission = permission?.granted
      ? permission
      : await requestPermission();
    if (!cameraPermission.granted) {
      setStatus("Camera access is needed to scan a desktop pairing QR.");
      return;
    }
    scanLocked.current = false;
    if (
      Platform.OS === "android" &&
      CameraView.isModernBarcodeScannerAvailable
    ) {
      modernScannerSubscription.current?.remove();
      const subscription = CameraView.onModernBarcodeScanned(({ data }) => {
        modernScannerSubscription.current?.remove();
        modernScannerSubscription.current = null;
        void pairFromQr(data);
      });
      modernScannerSubscription.current = subscription;
      try {
        await CameraView.launchScanner({ barcodeTypes: ["qr"] });
      } catch (cause) {
        subscription.remove();
        if (modernScannerSubscription.current === subscription) {
          modernScannerSubscription.current = null;
        }
        const message =
          cause instanceof Error
            ? cause.message
            : "Native scanner unavailable.";
        if (message.toLowerCase().includes("cancel")) {
          setStatus("QR scan cancelled.");
          return;
        }
        setStatus("Opening the in-app camera scanner…");
        setScannerVisible(true);
      }
      return;
    }
    setScannerVisible(true);
  }
  async function pairFromQr(data: string) {
    if (scanLocked.current) return;
    scanLocked.current = true;
    modernScannerSubscription.current?.remove();
    modernScannerSubscription.current = null;
    setPairingBusy(true);
    setStatus("QR recognized. Completing secure pairing…");
    try {
      const pairing = parsePairingPayload(data);
      const response = await fetch(`${pairing.url}/api/v1/pairing/exchange`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: pairing.code })
      });
      if (!response.ok)
        throw new Error(
          response.status === 400
            ? "The pairing code expired or was already used. Generate a new QR on the desktop."
            : `Agent returned ${response.status}`
        );
      const body: unknown = await response.json();
      if (
        typeof body !== "object" ||
        body === null ||
        !("token" in body) ||
        typeof body.token !== "string" ||
        body.token.length < 24
      ) {
        throw new Error("The agent returned an invalid pairing response.");
      }
      await saveConnection(pairing.url, body.token);
      setUrl(pairing.url);
      setToken(body.token);
      setMode(pairing.url.startsWith("https://") ? "Wi-Fi" : "USB");
      setStatus("Paired and connected.");
      setScannerVisible(false);
      Alert.alert("Connected", "DeskBox paired securely with your desktop.");
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : "Unable to pair with the desktop.";
      setStatus(message);
      Alert.alert("Pairing failed", message);
      scanLocked.current = false;
    } finally {
      setPairingBusy(false);
    }
  }
  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={[
        s.content,
        {
          paddingHorizontal: horizontalPadding,
          paddingTop: landscape ? 24 : 54,
          maxWidth: landscape ? 1100 : undefined
        }
      ]}
    >
      <Text style={s.title}>Connection settings</Text>
      <Text style={s.help}>
        Pair by scanning the one-time desktop QR, or enter the connection
        details manually.
      </Text>
      {status ? <Text style={s.status}>{status}</Text> : null}
      <View style={s.row}>
        {(["USB", "Wi-Fi"] as const).map((m) => (
          <ScalePressable
            key={m}
            onPress={() => {
              setMode(m);
              setUrl(
                m === "USB"
                  ? "http://127.0.0.1:8787"
                  : "https://192.168.1.10:8787"
              );
            }}
            style={[s.mode, mode === m && s.active]}
          >
            <Text style={s.modeText}>{m}</Text>
          </ScalePressable>
        ))}
      </View>
      <ScalePressable style={s.scan} onPress={() => void openScanner()}>
        <Text style={s.scanText}>Scan desktop QR</Text>
      </ScalePressable>
      <View style={[s.fields, landscape && s.fieldsLandscape]}>
        <View style={s.field}>
          <Text style={s.label}>Agent URL</Text>
          <TextInput
            value={url}
            onChangeText={setUrl}
            autoCapitalize="none"
            style={s.input}
            placeholderTextColor="#65728A"
          />
        </View>
        <View style={s.field}>
          <Text style={s.label}>Pairing token</Text>
          <TextInput
            value={token}
            onChangeText={setToken}
            secureTextEntry
            autoCapitalize="none"
            style={s.input}
            placeholder="Paste desktop token"
            placeholderTextColor="#65728A"
          />
        </View>
      </View>
      <ScalePressable
        style={[s.save, landscape && s.saveLandscape]}
        onPress={save}
      >
        <Text style={s.saveText}>Save securely</Text>
      </ScalePressable>
      <ScalePressable style={s.forget} onPress={forgetDesktop}>
        <Text style={s.forgetText}>Forget paired desktop</Text>
      </ScalePressable>
      <Modal
        visible={scannerVisible}
        animationType="slide"
        onRequestClose={() => setScannerVisible(false)}
      >
        <View style={s.scanner}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={
              pairingBusy ? undefined : ({ data }) => void pairFromQr(data)
            }
          />
          <View style={s.scannerHeader}>
            <Text style={s.scannerTitle}>
              {pairingBusy ? "Pairing..." : "Scan desktop QR"}
            </Text>
            <ScalePressable
              style={s.closeScanner}
              onPress={() => setScannerVisible(false)}
            >
              <Text style={s.closeScannerText}>Close</Text>
            </ScalePressable>
          </View>
          <View
            style={[
              s.scanGuide,
              { width: scanGuideSize, height: scanGuideSize }
            ]}
          />
          <Text style={s.scannerHint}>
            Keep the one-time QR visible on your desktop.
          </Text>
        </View>
      </Modal>
    </ScrollView>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#080D18" },
  content: { width: "100%", alignSelf: "center", paddingBottom: 32 },
  title: { color: "#F4F7FF", fontSize: 27, fontWeight: "800" },
  help: { color: "#92A0B9", lineHeight: 20, marginTop: 12 },
  status: { color: "#39D98A", marginTop: 12, fontWeight: "700" },
  row: { flexDirection: "row", gap: 10, marginTop: 24 },
  mode: {
    borderWidth: 1,
    borderColor: "#293650",
    minHeight: 46,
    padding: 12,
    borderRadius: 12,
    flex: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  active: { backgroundColor: "#253B70", borderColor: "#5578F6" },
  modeText: { color: "#F4F7FF", fontWeight: "700" },
  scan: {
    backgroundColor: "#17243B",
    borderColor: "#34496D",
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 16
  },
  scanText: { color: "#DDE6FF", fontWeight: "800" },
  fields: { gap: 8 },
  fieldsLandscape: { flexDirection: "row", gap: 16 },
  field: { flex: 1 },
  label: {
    color: "#A8B4CC",
    marginTop: 22,
    marginBottom: 8,
    fontWeight: "700"
  },
  input: {
    backgroundColor: "#121B2D",
    color: "#F4F7FF",
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: "#293650"
  },
  save: {
    backgroundColor: "#5578F6",
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 28
  },
  saveLandscape: { alignSelf: "flex-end", minWidth: 210 },
  saveText: { color: "white", fontWeight: "800" },
  forget: {
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#6E3842",
    borderRadius: 12,
    backgroundColor: "#24171C"
  },
  forgetText: { color: "#FF9A9A", fontWeight: "800" },
  scanner: {
    flex: 1,
    backgroundColor: "#080D18",
    alignItems: "center",
    justifyContent: "center"
  },
  scannerHeader: {
    position: "absolute",
    top: 28,
    left: 20,
    right: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  scannerTitle: { color: "#F4F7FF", fontSize: 20, fontWeight: "800" },
  closeScanner: {
    backgroundColor: "#121B2D",
    borderWidth: 1,
    borderColor: "#34496D",
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10
  },
  closeScannerText: { color: "#DDE6FF", fontWeight: "700" },
  scanGuide: {
    borderWidth: 3,
    borderColor: "#83A0FF",
    borderRadius: 20,
    backgroundColor: "transparent"
  },
  scannerHint: { color: "#F4F7FF", fontWeight: "700", marginTop: 20 }
});
