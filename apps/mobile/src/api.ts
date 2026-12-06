import * as SecureStore from "expo-secure-store";

export async function saveConnection(url: string, token: string) {
  await SecureStore.setItemAsync("agent_url", url.replace(/\/$/, ""));
  await SecureStore.setItemAsync("agent_token", token);
}
export async function getConnection() {
  const [url, token] = await Promise.all([
    SecureStore.getItemAsync("agent_url"),
    SecureStore.getItemAsync("agent_token")
  ]);
  return { url, token };
}
export async function apiGet<T>(path: string): Promise<T> {
  const { url, token } = await getConnection();
  if (!url || !token) throw new Error("Configure your desktop connection in Settings.");
  const response = await fetch(`${url}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`Agent returned ${response.status}`);
  return response.json() as Promise<T>;
}
