import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useWindowDimensions } from "react-native";
import { ScalePressable } from "../../src/ScalePressable";

export default function TabLayout() {
  const { width, height } = useWindowDimensions();
  const landscape = width > height;

  return <Tabs screenOptions={{
    headerShown: false,
    tabBarPosition: "bottom",
    tabBarLabelPosition: landscape ? "beside-icon" : "below-icon",
    tabBarStyle: {
      backgroundColor: "#0D1423",
      borderTopColor: "#26334A",
      borderTopWidth: 1,
      height: landscape ? 62 : 72,
      paddingHorizontal: landscape ? 12 : 8,
      paddingTop: landscape ? 6 : 5,
      paddingBottom: landscape ? 6 : 5
    },
    tabBarItemStyle: {
      flex: 1,
      marginHorizontal: landscape ? 6 : 3,
      marginVertical: 5,
      borderRadius: 14,
      overflow: "hidden",
      justifyContent: "center"
    },
    tabBarLabelStyle: {
      fontSize: landscape ? 11 : 10,
      fontWeight: "700",
      marginLeft: landscape ? 8 : 0,
      marginTop: landscape ? 0 : 3
    },
    tabBarActiveTintColor: "#9BB2FF",
    tabBarInactiveTintColor: "#7887A1",
    tabBarActiveBackgroundColor: "#1A2945",
    tabBarInactiveBackgroundColor: "transparent",
    tabBarButton: props => (
      <ScalePressable
        {...props}
        style={[
          props.style,
          styles.tabButton
        ]}
      />
    )
  }}>
    <Tabs.Screen
      name="index"
      options={{
        title: "Home",
        tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? "home" : "home-outline"} size={landscape ? 22 : 20} color={typeof color === "number" ? "#7887A1" : color ?? "#7887A1"} />
      }}
    />
    <Tabs.Screen
      name="quick-launch"
      options={{
        title: "Quick Launch",
        tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? "rocket" : "rocket-outline"} size={landscape ? 22 : 20} color={typeof color === "number" ? "#7887A1" : color ?? "#7887A1"} />
      }}
    />
    <Tabs.Screen name="codex" options={{ href: null }}/>
    <Tabs.Screen
      name="widgets"
      options={{
        title: "Widgets",
        tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? "grid" : "grid-outline"} size={landscape ? 22 : 20} color={typeof color === "number" ? "#7887A1" : color ?? "#7887A1"} />
      }}
    />
    <Tabs.Screen name="reports" options={{ href: null }}/>
    <Tabs.Screen
      name="settings"
      options={{
        title: "Settings",
        tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? "settings" : "settings-outline"} size={landscape ? 22 : 20} color={typeof color === "number" ? "#7887A1" : color ?? "#7887A1"} />
      }}
    />
  </Tabs>;
}

const styles = {
  tabButton: {
    borderWidth: 1,
    borderColor: "transparent"
  }
};
