import React, { useState, useEffect, ReactNode } from "react";
import { View, Text, Pressable, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getLogs, getLogsAsString } from "../utils/consoleBridge";
import * as Clipboard from "expo-clipboard";
import DebugStrip from "./DebugStrip";
import { showDebugUI } from "../state/debug-store";

interface StartupGuardProps {
  children: ReactNode;
  ready: boolean;
  timeout?: number;
}

export default function StartupGuard({
  children,
  ready,
  timeout = 4000,
}: StartupGuardProps) {
  const [safeModeTriggered, setSafeModeTriggered] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    // Start watchdog timer
    const watchdogTimer = setTimeout(() => {
      if (!ready) {
        console.error(
          `StartupGuard: App not ready after ${timeout}ms. Entering Safe Mode.`
        );
        setSafeModeTriggered(true);
      }
    }, timeout);

    // Clear watchdog if app becomes ready
    if (ready) {
      clearTimeout(watchdogTimer);
    }

    return () => clearTimeout(watchdogTimer);
  }, [ready, timeout, retryCount]);

  const handleRetry = () => {
    console.log("StartupGuard: User requested retry");
    setSafeModeTriggered(false);
    setShowLogs(false);
    setRetryCount((prev) => prev + 1);
  };

  const handleContinueAnyway = () => {
    console.log("StartupGuard: User chose to continue anyway");
    setSafeModeTriggered(false);
  };

  const handleCopyLogs = async () => {
    const logs = getLogsAsString();
    await Clipboard.setStringAsync(logs);
  };

  // If safe mode is triggered, show the safe mode screen
  if (safeModeTriggered) {
    return (
      <View style={{ flex: 1, backgroundColor: "#0F1112" }}>
        <View style={{ flex: 1, padding: 24, justifyContent: "center" }}>
          {/* Warning Icon */}
          <View style={{ alignItems: "center", marginBottom: 32 }}>
            <View
              style={{
                width: 80,
                height: 80,
                borderRadius: 40,
                backgroundColor: "#F59E0B",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 16,
              }}
            >
              <Ionicons name="warning" size={48} color="#FFF" />
            </View>
            <Text
              style={{
                color: "#FFF",
                fontSize: 24,
                fontWeight: "bold",
                textAlign: "center",
                marginBottom: 8,
              }}
            >
              Safe Mode
            </Text>
            <Text
              style={{
                color: "#9CA3AF",
                fontSize: 14,
                textAlign: "center",
                lineHeight: 20,
              }}
            >
              Startup took too long. Showing Safe Mode to help diagnose the issue.
            </Text>
          </View>

          {/* Action Buttons */}
          <View style={{ marginBottom: 24 }}>
            <Pressable
              onPress={handleRetry}
              style={({ pressed }) => ({
                backgroundColor: "#6B9BD4",
                borderRadius: 12,
                padding: 16,
                marginBottom: 12,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text
                style={{
                  color: "#0F1112",
                  fontSize: 16,
                  fontWeight: "bold",
                  textAlign: "center",
                }}
              >
                Retry
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setShowLogs(!showLogs)}
              style={({ pressed }) => ({
                backgroundColor: "rgba(255, 255, 255, 0.05)",
                borderWidth: 1,
                borderColor: "rgba(107, 155, 212, 0.2)",
                borderRadius: 12,
                padding: 16,
                marginBottom: 12,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text
                style={{
                  color: "#6B9BD4",
                  fontSize: 16,
                  fontWeight: "bold",
                  textAlign: "center",
                }}
              >
                {showLogs ? "Hide Logs" : "View Logs"}
              </Text>
            </Pressable>

            <Pressable
              onPress={handleContinueAnyway}
              style={({ pressed }) => ({
                backgroundColor: "rgba(255, 255, 255, 0.05)",
                borderWidth: 1,
                borderColor: "rgba(107, 155, 212, 0.2)",
                borderRadius: 12,
                padding: 16,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text
                style={{
                  color: "#9CA3AF",
                  fontSize: 16,
                  fontWeight: "bold",
                  textAlign: "center",
                }}
              >
                Continue Anyway
              </Text>
            </Pressable>
          </View>

          {/* Logs View */}
          {showLogs && (
            <ScrollView
              style={{
                backgroundColor: "rgba(0, 0, 0, 0.5)",
                borderWidth: 1,
                borderColor: "rgba(107, 155, 212, 0.2)",
                borderRadius: 12,
                padding: 16,
                maxHeight: 300,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 12,
                }}
              >
                <Text
                  style={{
                    color: "#6B9BD4",
                    fontSize: 12,
                    fontWeight: "bold",
                  }}
                >
                  STARTUP LOGS
                </Text>
                <Pressable
                  onPress={handleCopyLogs}
                  style={({ pressed }) => ({
                    opacity: pressed ? 0.6 : 1,
                  })}
                >
                  <Ionicons name="copy-outline" size={16} color="#6B9BD4" />
                </Pressable>
              </View>
              {getLogs().map((log, index) => (
                <Text
                  key={index}
                  style={{
                    color: "#9CA3AF",
                    fontSize: 10,
                    fontFamily: "monospace",
                    marginBottom: 2,
                  }}
                >
                  {log}
                </Text>
              ))}
              {getLogs().length === 0 && (
                <Text style={{ color: "#9CA3AF", fontSize: 12, textAlign: "center" }}>
                  No logs captured
                </Text>
              )}
            </ScrollView>
          )}
        </View>

        {/* Always render DebugStrip in Safe Mode (only in DEV) */}
        {showDebugUI() && <DebugStrip />}
      </View>
    );
  }

  // Normal render - pass through children
  return <>{children}</>;
}
