import React, { useEffect, useRef } from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import { Image, Platform, Animated, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import HomeScreen from "../screens/HomeScreen";
import RouteDetailsScreen from "../screens/RouteDetailsScreen";
import MapScreen from "../screens/MapScreen";
import HistoryScreen from "../screens/HistoryScreen";
import VaultScreen from "../screens/VaultScreen";
import SettingsScreen from "../screens/SettingsScreen";
import DrivingModeScreen from "../screens/DrivingModeScreen";
import DiagnosticsScreen from "../screens/DiagnosticsScreen";
import ManualAddStopScreen from "../screens/ManualAddStopScreen";

const RootStack = createNativeStackNavigator();
const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

// History stack with slower transition
function HistoryStack() {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        animation: "slide_from_right",
        animationDuration: 450, // 50% slower than default (~300ms → 450ms)
      }}
    >
      <Stack.Screen name="HistoryMain" component={HistoryScreen} />
    </Stack.Navigator>
  );
}

// Home icon component with fade animation
function AnimatedHomeIcon({ size, focused }: { size: number; focused: boolean }) {
  const opacityAnim = useRef(new Animated.Value(focused ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(opacityAnim, {
      toValue: focused ? 1 : 0,
      duration: 300, // 50% slower (200ms * 1.5 = 300ms)
      useNativeDriver: true,
    }).start();
  }, [focused]);

  const iconSize = size * 3.25;
  const iconStyle = {
    width: iconSize,
    height: iconSize,
    marginTop: 14,
    marginBottom: 0,
    transform: [{ scale: 1.02 }], // Scaled down 15% from 1.2 (1.2 * 0.85 = 1.02)
  };

  return (
    <View style={{ position: "relative" }}>
      {/* Grey tinted image (unfocused) */}
      <Animated.View
        style={{
          position: "absolute",
          opacity: opacityAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 0],
          }),
        }}
      >
        <Image
          source={require("../../assets/rout-logo-blue-png.png")}
          style={{
            ...iconStyle,
            tintColor: "#9CA3AF",
          }}
          resizeMode="contain"
        />
      </Animated.View>
      {/* Original blue image (focused) */}
      <Animated.View
        style={{
          opacity: opacityAnim,
        }}
      >
        <Image
          source={require("../../assets/rout-logo-blue-png.png")}
          style={iconStyle}
          resizeMode="contain"
        />
      </Animated.View>
    </View>
  );
}

function HomeStack() {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        animation: "default",
      }}
    >
      <Stack.Screen name="Home" component={HomeScreen} />
      <Stack.Screen name="DrivingMode" component={DrivingModeScreen} />
      <Stack.Screen
        name="Settings"
        component={SettingsScreen}
        options={{
          animation: "slide_from_right",
        }}
      />
      <Stack.Screen
        name="ManualAddStop"
        component={ManualAddStopScreen}
        options={{
          animation: "slide_from_right",
        }}
      />
      <Stack.Screen
        name="Diagnostics"
        component={DiagnosticsScreen}
        options={{
          presentation: "modal",
        }}
      />
    </Stack.Navigator>
  );
}

function TabNavigator() {
  const insets = useSafeAreaInsets();

  // Default tab bar style - stored as constant
  const DEFAULT_TAB_BAR_STYLE = {
    position: "relative" as const,
    marginHorizontal: 0,
    borderRadius: 0,
    paddingTop: 10,
    paddingBottom: Platform.OS === "ios" 
      ? Math.max(insets.bottom, 34) + 8  // iOS: safe area (min 34 for home indicator) + 8px visual gap
      : Math.max(insets.bottom, 24) + 8, // Android: safe area (min 24 for nav bar) + 8px visual gap
    height: Platform.OS === "ios"
      ? 64 + Math.max(insets.bottom, 34) + 8  // Base height + safe area + gap (increased from 60 to 64)
      : 64 + Math.max(insets.bottom, 24) + 8, // Base height + safe area + gap (increased from 60 to 64)
    backgroundColor: "rgba(10, 12, 13, 0.98)", // Darker grey background
    borderTopWidth: 0,
    overflow: "visible" as const,
  };

  return (
    <Tab.Navigator
      initialRouteName="RouteTab"
      detachInactiveScreens={false}
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarIcon: ({ focused, color, size }) => {
          // Center tab uses new cropped logo - larger and moved down slightly
          if (route.name === "RouteTab") {
            return <AnimatedHomeIcon size={size} focused={focused} />;
          }

          let iconName: keyof typeof Ionicons.glyphMap = "home";

          if (route.name === "HistoryTab") {
            iconName = focused ? "list" : "list-outline";
          } else if (route.name === "VaultTab") {
            iconName = focused ? "lock-closed" : "lock-closed-outline";
          }

          return <Ionicons name={iconName} size={size} color={color} style={{ marginTop: 2 }} />;
        },
        tabBarActiveTintColor: "#6B9BD4",
        tabBarInactiveTintColor: "#9CA3AF",
        tabBarStyle: DEFAULT_TAB_BAR_STYLE,
        tabBarItemStyle: {
          paddingVertical: 2,
        },
        tabBarHideOnKeyboard: false,
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: "700",
          marginTop: 4,
        },
        tabBarIconStyle: route.name === "RouteTab" ? {
          marginTop: 0,
          marginBottom: 0,
        } : undefined,
      })}
    >
      <Tab.Screen
        name="HistoryTab"
        component={HistoryStack}
        options={{ tabBarLabel: "Orders" }}
      />
      <Tab.Screen
        name="RouteTab"
        component={HomeStack}
        options={{
          tabBarLabel: "",
        }}
      />
      <Tab.Screen
        name="VaultTab"
        component={VaultScreen}
        options={{ tabBarLabel: "Vault" }}
      />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  return (
    <RootStack.Navigator
      screenOptions={{
        headerShown: false,
      }}
    >
      <RootStack.Screen
        name="Tabs"
        component={TabNavigator}
        options={{ headerShown: false }}
      />
      <RootStack.Screen
        name="RouteDetails"
        component={RouteDetailsScreen}
        options={{
          headerShown: false,
          presentation: "card",
          animation: "slide_from_right",
          animationDuration: 450, // 50% slower slide-in for RouteDetails
        }}
      />
    </RootStack.Navigator>
  );
}
