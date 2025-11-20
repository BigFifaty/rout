import React from "react";
import { View, Text, Pressable, ScrollView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { getLogsAsString } from "../utils/consoleBridge";
import * as Clipboard from "expo-clipboard";
import LiveActivityTest from "../components/LiveActivityTest";

export default function DiagnosticsScreen() {
  const buildNumber = Constants.expoConfig?.ios?.buildNumber || "unknown";
  const version = Constants.expoConfig?.version || "unknown";
  const hasOpenAIKey = !!(
    process.env.EXPO_PUBLIC_OPENAI_API_KEY ||
    process.env.OPENAI_API_KEY ||
    process.env.EXPO_PUBLIC_VIBECODE_OPENAI_API_KEY
  );

  const handleCopyLogs = async () => {
    const logs = getLogsAsString();
    await Clipboard.setStringAsync(logs);
  };

  const InfoRow = ({ label, value }: { label: string; value: string }) => (
    <View className="bg-white/5 border border-[#6B9BD4]/20 rounded-md p-4 mb-3">
      <Text className="text-[#9CA3AF] text-xs mb-1 uppercase tracking-wide">
        {label}
      </Text>
      <Text className="text-white text-base font-semibold">{value}</Text>
    </View>
  );

  return (
    <SafeAreaView className="flex-1 bg-[#0F1112]" edges={["top"]}>
      {/* Header */}
      <View className="bg-[#0F1112] pt-8 pb-5 px-6 border-b border-[#6B9BD4]/20">
        <Text className="text-white text-3xl font-bold mb-1">Diagnostics</Text>
        <Text className="text-[#9CA3AF] text-sm">System information and logs</Text>
      </View>

      {/* Content */}
      <ScrollView className="flex-1 px-6 pt-5" showsVerticalScrollIndicator={false}>
        {/* System Info Section */}
        <View className="mb-6">
          <Text className="text-[#6B9BD4] text-xs font-bold mb-3 uppercase tracking-wide">
            System Information
          </Text>

          <InfoRow label="Build Number" value={buildNumber} />
          <InfoRow label="Version" value={version} />
          <InfoRow label="Platform" value={Platform.OS} />
          <InfoRow
            label="OS Version"
            value={Platform.Version?.toString() || "unknown"}
          />
          <InfoRow label="OpenAI API Key" value={hasOpenAIKey ? "Present" : "Missing"} />
          <InfoRow label="Environment" value={__DEV__ ? "Development" : "Release"} />
        </View>

        {/* Actions Section */}
        <View className="mb-6">
          <Text className="text-[#6B9BD4] text-xs font-bold mb-3 uppercase tracking-wide">
            Actions
          </Text>

          <Pressable
            onPress={handleCopyLogs}
            className="bg-white/5 border border-[#6B9BD4]/20 rounded-md p-4 mb-3 active:opacity-70"
          >
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center flex-1">
                <View className="bg-[#6B9BD4] w-10 h-10 rounded-full items-center justify-center mr-3">
                  <Ionicons name="copy" size={20} color="#0F1112" />
                </View>
                <View className="flex-1">
                  <Text className="text-white text-base font-bold mb-1">
                    Copy Logs
                  </Text>
                  <Text className="text-[#9CA3AF] text-sm leading-relaxed">
                    Copy all captured console logs to clipboard
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#6B9BD4" />
            </View>
          </Pressable>
        </View>

        {/* Live Activity Test - Only in dev mode */}
        {__DEV__ && <LiveActivityTest />}

        {/* Info Card */}
        <View className="bg-[#6B9BD4]/10 border-l-4 border-[#6B9BD4] rounded-md p-4 mb-6">
          <View className="flex-row items-start">
            <Ionicons name="information-circle" size={20} color="#6B9BD4" />
            <View className="flex-1 ml-3">
              <Text className="text-white text-sm font-bold mb-1">Debug Mode</Text>
              <Text className="text-[#9CA3AF] text-xs leading-relaxed">
                This screen provides diagnostic information to help troubleshoot
                issues. Share the copied logs with support if you need assistance.
              </Text>
            </View>
          </View>
        </View>

        <View className="h-6" />
      </ScrollView>
    </SafeAreaView>
  );
}
