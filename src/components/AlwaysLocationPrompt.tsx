import React from "react";
import { View, Text, Pressable, Modal } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { openDeviceSettings } from "../utils/permissions-helper";

interface AlwaysLocationPromptProps {
  visible: boolean;
  onDismiss: () => void;
}

export default function AlwaysLocationPrompt({ visible, onDismiss }: AlwaysLocationPromptProps) {
  const handleOpenSettings = async () => {
    await openDeviceSettings();
    onDismiss();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(0, 0, 0, 0.85)",
          justifyContent: "center",
          alignItems: "center",
          padding: 20,
        }}
      >
        <View
          style={{
            backgroundColor: "#1F2937",
            borderRadius: 20,
            padding: 24,
            width: "100%",
            maxWidth: 400,
            borderWidth: 1,
            borderColor: "rgba(107, 155, 212, 0.3)",
          }}
        >
          {/* Icon */}
          <View
            style={{
              backgroundColor: "#6B9BD4",
              width: 64,
              height: 64,
              borderRadius: 32,
              alignItems: "center",
              justifyContent: "center",
              alignSelf: "center",
              marginBottom: 20,
            }}
          >
            <Ionicons name="location" size={32} color="#0F1112" />
          </View>

          {/* Title */}
          <Text
            style={{
              color: "#FFFFFF",
              fontSize: 22,
              fontWeight: "700",
              textAlign: "center",
              marginBottom: 12,
            }}
          >
            Enable Always Location
          </Text>

          {/* Description */}
          <Text
            style={{
              color: "#9CA3AF",
              fontSize: 15,
              lineHeight: 22,
              textAlign: "center",
              marginBottom: 24,
            }}
          >
            To receive proximity alerts when the app is in the background or your screen is locked, you need to upgrade your location permission to &ldquo;Always&rdquo;.
          </Text>

          {/* Steps */}
          <View
            style={{
              backgroundColor: "rgba(107, 155, 212, 0.1)",
              borderRadius: 12,
              padding: 16,
              marginBottom: 24,
            }}
          >
            <Text
              style={{
                color: "#6B9BD4",
                fontSize: 13,
                fontWeight: "600",
                marginBottom: 12,
              }}
            >
              How to enable:
            </Text>
            <Text style={{ color: "#D1D5DB", fontSize: 13, lineHeight: 20 }}>
              1. Tap &ldquo;Open Settings&rdquo; below{"\n"}
              2. Select &ldquo;Location&rdquo;{"\n"}
              3. Choose &ldquo;Always&rdquo; instead of &ldquo;While Using&rdquo;{"\n"}
              4. Return to Rout
            </Text>
          </View>

          {/* Action Buttons */}
          <Pressable
            onPress={handleOpenSettings}
            style={{
              backgroundColor: "#6B9BD4",
              borderRadius: 12,
              paddingVertical: 16,
              alignItems: "center",
              marginBottom: 12,
            }}
            className="active:opacity-80"
          >
            <Text
              style={{
                color: "#0F1112",
                fontSize: 16,
                fontWeight: "700",
              }}
            >
              Open Settings
            </Text>
          </Pressable>

          <Pressable
            onPress={onDismiss}
            style={{
              paddingVertical: 12,
              alignItems: "center",
            }}
            className="active:opacity-60"
          >
            <Text
              style={{
                color: "#9CA3AF",
                fontSize: 15,
                fontWeight: "600",
              }}
            >
              Maybe Later
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
