import { Tabs } from "expo-router";
export default function TabLayout() {
  return <Tabs screenOptions={{
    headerShown: false,
    tabBarStyle: { backgroundColor: "#10192A", borderTopColor: "#26334A" },
    tabBarActiveTintColor: "#83A0FF",
    tabBarInactiveTintColor: "#7887A1"
  }}>
    <Tabs.Screen name="index" options={{ title: "Home" }}/>
    <Tabs.Screen name="codex" options={{ title: "Codex" }}/>
    <Tabs.Screen name="widgets" options={{ title: "Widgets" }}/>
    <Tabs.Screen name="reports" options={{ title: "Reports" }}/>
    <Tabs.Screen name="settings" options={{ title: "Settings" }}/>
  </Tabs>;
}
