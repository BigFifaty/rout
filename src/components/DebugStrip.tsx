import React, { useState } from "react";
import { View, Text, Pressable, Modal, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useDebugStore } from "../state/debug-store";
import { UPLOAD_MODE } from "../utils/image-upload-helper";
import { Ionicons } from "@expo/vector-icons";
import { getLogs, clearLogs, getLogsAsString } from "../utils/consoleBridge";
import * as Clipboard from "expo-clipboard";
import Constants from "expo-constants";
import { useDeliveryStore } from "../state/delivery-store";
import { resetUsageData } from "../utils/data-reset";
import { Alert } from "react-native";

export default function DebugStrip() {
  const { debugEnabled, forceDebug, showDebugUI, lastError, clearLastError, setDebugEnabled } =
    useDebugStore();
  const deliveryStore = useDeliveryStore();
  const [showLogsModal, setShowLogsModal] = useState(false);

  // Show in DEV mode OR when showDebugUI is explicitly enabled
  // This allows the triple-tap Easter egg to work while respecting EXPO_PUBLIC_SHOW_DEBUG_UI
  if (!__DEV__ && !showDebugUI) {
    return null;
  }

  const handleCopyLogs = async () => {
    const logs = getLogsAsString();
    await Clipboard.setStringAsync(logs);
  };

  const handleClearLogs = () => {
    clearLogs();
    setShowLogsModal(false);
  };

  const handleResetData = async () => {
    Alert.alert(
      "Reset Usage Data (DEV)",
      "Clear all route history, visit counts, and statistics?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset",
          style: "destructive",
          onPress: async () => {
            try {
              await resetUsageData();
              deliveryStore.resetUsageData();
              console.log("[DebugStrip] Data reset completed");
            } catch (error) {
              console.error("[DebugStrip] Failed to reset data:", error);
            }
          },
        },
      ]
    );
  };

  const buildNumber = Constants.expoConfig?.ios?.buildNumber || "unknown";
  const mode = __DEV__ ? "DEV" : "RELEASE";

  return (
    <>
      <View className="bg-yellow-500/20 border-t border-yellow-500/50 px-4 py-2">
        <View className="flex-row items-center justify-between mb-1">
          <Text className="text-yellow-500 text-xs font-bold">
            DEBUG MODE • Build {buildNumber} • {mode}
          </Text>
          <View className="flex-row items-center">
            <Pressable
              onPress={() => setShowLogsModal(true)}
              className="active:opacity-60 mr-3"
            >
              <Ionicons name="document-text" size={16} color="#EAB308" />
            </Pressable>
            <Pressable
              onPress={handleResetData}
              className="active:opacity-60 mr-3"
            >
              <Ionicons name="trash" size={16} color="#EF4444" />
            </Pressable>
            <Pressable
              onPress={() => setDebugEnabled(!debugEnabled)}
              className="active:opacity-60"
            >
              <Ionicons
                name={debugEnabled ? "eye" : "eye-off"}
                size={16}
                color="#EAB308"
              />
            </Pressable>
          </View>
        </View>
        <Text className="text-yellow-400 text-xs">
          Mode: {UPLOAD_MODE} | API: OpenAI Vision
        </Text>
        {lastError && (
          <Pressable onPress={clearLastError} className="mt-1 active:opacity-60">
            <Text className="text-red-400 text-xs font-bold">
              Upload Error (HTTP {lastError.status})
            </Text>
            {lastError.endpoint && (
              <Text className="text-red-400 text-xs">
                Endpoint: {lastError.endpoint}
              </Text>
            )}
            {lastError.bytesBase64 !== undefined && (
              <Text className="text-yellow-400 text-xs">
                Bytes: {lastError.bytesBase64.toLocaleString()}
              </Text>
            )}
            {lastError.imageMeta && (
              <Text className="text-yellow-400 text-xs">Size: {lastError.imageMeta}</Text>
            )}
            <Text className="text-red-400 text-xs">Msg: {lastError.message}</Text>
            <Text className="text-gray-400 text-xs">
              {new Date(lastError.timestamp).toLocaleTimeString()} (tap to clear)
            </Text>
          </Pressable>
        )}
      </View>

      {/* Logs Modal */}
      <Modal
        visible={showLogsModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowLogsModal(false)}
      >
        <SafeAreaView className="flex-1 bg-[#0F1112]" edges={["top"]}>
          {/* Header */}
          <View className="bg-[#0F1112] pt-8 pb-5 px-6 border-b border-[#6B9BD4]/20">
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-white text-3xl font-bold">Debug Logs</Text>
              <Pressable
                onPress={() => setShowLogsModal(false)}
                className="w-10 h-10 rounded-full bg-white/5 border border-[#6B9BD4]/20 items-center justify-center active:opacity-60"
              >
                <Ionicons name="close" size={24} color="#6B9BD4" />
              </Pressable>
            </View>
            <Text className="text-[#9CA3AF] text-sm">
              Console output capture (last 500 lines)
            </Text>
          </View>

          {/* Logs Content */}
          <ScrollView className="flex-1 px-6 pt-4">
            <View className="bg-black/50 rounded-md p-4 mb-4">
              {getLogs().map((log, index) => (
                <Text key={index} className="text-green-400 text-xs font-mono mb-1">
                  {log}
                </Text>
              ))}
              {getLogs().length === 0 && (
                <Text className="text-[#9CA3AF] text-sm text-center py-8">
                  No logs captured yet
                </Text>
              )}
            </View>
          </ScrollView>

          {/* Action Buttons */}
          <View className="px-6 pb-6 pt-4 bg-[#0F1112] border-t border-[#6B9BD4]/20">
            <Pressable
              onPress={handleCopyLogs}
              className="bg-[#6B9BD4] rounded-md py-4 px-6 active:opacity-70 mb-3"
            >
              <Text className="text-[#0F1112] text-center text-base font-bold">
                Copy Logs to Clipboard
              </Text>
            </Pressable>
            <Pressable
              onPress={handleClearLogs}
              className="bg-white/5 border border-[#6B9BD4]/20 rounded-md py-4 px-6 active:opacity-70"
            >
              <Text className="text-[#6B9BD4] text-center text-base font-bold">
                Clear Logs
              </Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </Modal>
    </>
  );
}
