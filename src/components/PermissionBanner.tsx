import React from "react";
import { View, Text, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { openDeviceSettings } from "../utils/permissions-helper";
import * as Notifications from "expo-notifications";

interface PermissionBannerProps {
  type: "location" | "notifications";
  onDismiss?: () => void;
}

export default function PermissionBanner({ type, onDismiss }: PermissionBannerProps) {
  const config = {
    location: {
      icon: "location" as const,
      title: "Enable Always Location for proximity alerts",
      action: "Open Settings",
    },
    notifications: {
      icon: "notifications" as const,
      title: "Turn on Notifications to get nearby stop alerts",
      action: "Open Settings",
    },
  };

  const { icon, title, action } = config[type];

  const handlePress = async () => {
    if (type === "notifications") {
      // For notifications, request permission first
      const result = await Notifications.requestPermissionsAsync();
      if (!result.granted) {
        // If still denied, open Settings
        await openDeviceSettings();
      }
    } else {
      // For location, open Settings directly
      await openDeviceSettings();
    }
    if (onDismiss) {
      onDismiss();
    }
  };

  return (
    <View
      style={{
        backgroundColor: "rgba(107, 155, 212, 0.15)",
        borderRadius: 12,
        padding: 12,
        borderWidth: 1,
        borderColor: "rgba(107, 155, 212, 0.25)",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
          <Ionicons name={icon} size={18} color="#6B9BD4" style={{ marginRight: 8 }} />
          <Text style={{ color: "#6B9BD4", fontSize: 12, fontWeight: "600", flex: 1 }}>
            {title}
          </Text>
        </View>
        <Pressable
          onPress={handlePress}
          style={{
            backgroundColor: "rgba(107, 155, 212, 0.2)",
            borderRadius: 6,
            paddingHorizontal: 10,
            paddingVertical: 6,
            marginLeft: 8,
          }}
          className="active:opacity-70"
        >
          <Text style={{ color: "#6B9BD4", fontSize: 11, fontWeight: "700" }}>{action}</Text>
        </Pressable>
      </View>
    </View>
  );
}
