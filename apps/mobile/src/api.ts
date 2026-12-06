import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const webStorageKey = (key: string) => `phonebox_${key}`;

function normalizeAgentUrl(value: string | null) {
  if (!value) return null;
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  return trimmed.replace(/\/$/, "");
}

async function getStoredValue(key: string) {
  if (Platform.OS === "web") {
    return globalThis.localStorage?.getItem(webStorageKey(key)) ?? null;
  }
  return SecureStore.getItemAsync(key);
}

async function setStoredValue(key: string, value: string) {
  if (Platform.OS === "web") {
    globalThis.localStorage?.setItem(webStorageKey(key), value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}
async function removeStoredValue(key: string) {
  if (Platform.OS === "web") {
    globalThis.localStorage?.removeItem(webStorageKey(key));
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function saveConnection(url: string, token: string) {
  const normalized = normalizeAgentUrl(url);
  if (!normalized)
    throw new Error("Agent URL must start with http:// or https://");
  await setStoredValue("agent_url", normalized);
  await setStoredValue("agent_token", token);
}
export async function removeConnection() {
  await Promise.all([
    removeStoredValue("agent_url"),
    removeStoredValue("agent_token")
  ]);
}
export async function getConnection() {
  const [url, token] = await Promise.all([
    getStoredValue("agent_url"),
    getStoredValue("agent_token")
  ]);
  return {
    url: normalizeAgentUrl(url) ?? "http://127.0.0.1:8787",
    token
  };
}
export async function apiGet<T>(path: string): Promise<T> {
  const { url, token } = await getConnection();
  const normalizedUrl = normalizeAgentUrl(url);
  if (!normalizedUrl || !token)
    throw new Error("Configure your desktop connection in Settings.");
  const response = await fetch(`${normalizedUrl}${path}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!response.ok) throw new Error(`Agent returned ${response.status}`);
  return response.json() as Promise<T>;
}

export async function apiPost<T>(path: string): Promise<T> {
  const { url, token } = await getConnection();
  const normalizedUrl = normalizeAgentUrl(url);
  if (!normalizedUrl || !token)
    throw new Error("Configure your desktop connection in Settings.");
  const response = await fetch(`${normalizedUrl}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` }
  });
  const body = (await response.json()) as { message?: unknown };
  if (!response.ok) {
    throw new Error(
      typeof body.message === "string"
        ? body.message
        : `Agent returned ${response.status}`
    );
  }
  return body as T;
}

export type LiveMetrics = {
  timestamp: string;
  cpuPercent: number;
  memoryPercent: number;
  diskPercent?: number;
  uptimeSeconds?: number;
  gpus?: Array<{
    index: number;
    name: string;
    utilizationPercent: number | null;
    memoryUsedMb?: number;
    memoryTotalMb?: number;
    temperatureC?: number;
  }>;
  network?: {
    interfaceName: string;
    downloadMbps: number;
    uploadMbps: number;
    linkSpeedMbps: number | null;
  } | null;
};

export type WifiSpeedTestResult = {
  interfaceName: string;
  downloadMbps: number;
  uploadMbps: number;
  testedAt: string;
};

export function connectLive(
  onMetrics: (metrics: LiveMetrics) => void,
  onStatus: (status: "connecting" | "connected" | "offline") => void
) {
  let socket: WebSocket | null = null;
  let stopped = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

  async function open() {
    if (stopped) return;
    onStatus("connecting");
    const { url, token } = await getConnection();
    const normalizedUrl = normalizeAgentUrl(url);
    if (!normalizedUrl || !token) {
      onStatus("offline");
      reconnectTimer = setTimeout(open, 3000);
      return;
    }

    const wsUrl = `${normalizedUrl.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:")}/api/v1/live`;
    socket = new WebSocket(wsUrl);
    socket.onopen = () => socket?.send(JSON.stringify({ type: "auth", token }));
    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(String(event.data));
        if (message.type === "ready") onStatus("connected");
        if (message.type === "metrics") {
          onStatus("connected");
          onMetrics(message.data as LiveMetrics);
        }
      } catch {
        onStatus("offline");
      }
    };
    socket.onerror = () => onStatus("offline");
    socket.onclose = () => {
      onStatus("offline");
      if (!stopped) reconnectTimer = setTimeout(open, 3000);
    };
  }

  void open();
  return () => {
    stopped = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    socket?.close();
  };
}
