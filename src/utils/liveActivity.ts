// Platform-safe wrapper for Live Activity native module
import { NativeModules, Platform } from "react-native";

interface LiveActivityManagerInterface {
  startLiveActivity(params: {
    stopId: string;
    apartmentLabel: string;
    gateCode?: string;
    phoneNumber?: string;
  }): Promise<void>;
  updateLiveActivity(params: {
    apartmentLabel?: string;
    gateCode?: string;
    phoneNumber?: string;
  }): Promise<void>;
  endLiveActivity(): Promise<void>;
}

// @ts-ignore - Native module may not exist during development
const { LiveActivityManager } = NativeModules;

// Debug: Log all available native modules
if (Platform.OS === "ios") {
  console.log("[LIVE:DEBUG] All NativeModules keys:", Object.keys(NativeModules));
  console.log("[LIVE:DEBUG] NativeModules.LiveActivityManager:", LiveActivityManager);
  console.log("[LIVE:DEBUG] Native module available:", !!LiveActivityManager);
}

export const LiveActivityManagerNative: LiveActivityManagerInterface | null =
  Platform.OS === "ios" && LiveActivityManager ? LiveActivityManager : null;

/**
 * Start a Live Activity with delivery information
 */
export const startRouteLiveActivity = async (params: {
  stopId: string;
  apartmentLabel: string;
  gateCode?: string;
  phoneNumber?: string;
}): Promise<void> => {
  console.log("[LIVE:DEBUG] ========================================");
  console.log("[LIVE:DEBUG] startRouteLiveActivity called");
  console.log("[LIVE:DEBUG] Platform:", Platform.OS);
  console.log("[LIVE:DEBUG] Native module available:", !!LiveActivityManagerNative);
  console.log("[LIVE:DEBUG] Parameters:");
  console.log("[LIVE:DEBUG]   - stopId:", params.stopId);
  console.log("[LIVE:DEBUG]   - apartmentLabel:", params.apartmentLabel);
  console.log("[LIVE:DEBUG]   - gateCode:", params.gateCode || "undefined");
  console.log("[LIVE:DEBUG]   - phoneNumber:", params.phoneNumber || "undefined");
  
  if (Platform.OS !== "ios" || !LiveActivityManagerNative) {
    console.log("[LIVE:DEBUG] Live Activities are not available on this platform");
    console.log("[LIVE:DEBUG] ========================================");
    return;
  }

  try {
    console.log("[LIVE:DEBUG] Calling native startLiveActivity...");
    await LiveActivityManagerNative.startLiveActivity(params);
    console.log("[LIVE:DEBUG] ✅ Native startLiveActivity completed");
    console.log("[LIVE:DEBUG] ========================================");
  } catch (error) {
    console.error("[LIVE:DEBUG] ❌ Error starting Live Activity:", error);
    console.log("[LIVE:DEBUG] ========================================");
  }
};

/**
 * Update the current Live Activity with new information
 */
export const updateRouteLiveActivity = async (params: {
  apartmentLabel?: string;
  gateCode?: string;
  phoneNumber?: string;
}): Promise<void> => {
  console.log("[LIVE:DEBUG] ========================================");
  console.log("[LIVE:DEBUG] updateRouteLiveActivity called");
  console.log("[LIVE:DEBUG] Platform:", Platform.OS);
  console.log("[LIVE:DEBUG] Native module available:", !!LiveActivityManagerNative);
  console.log("[LIVE:DEBUG] Parameters:");
  console.log("[LIVE:DEBUG]   - apartmentLabel:", params.apartmentLabel || "undefined");
  console.log("[LIVE:DEBUG]   - gateCode:", params.gateCode || "undefined");
  console.log("[LIVE:DEBUG]   - phoneNumber:", params.phoneNumber || "undefined");
  
  if (Platform.OS !== "ios" || !LiveActivityManagerNative) {
    console.log("[LIVE:DEBUG] Live Activities are not available on this platform");
    console.log("[LIVE:DEBUG] ========================================");
    return;
  }

  try {
    console.log("[LIVE:DEBUG] Calling native updateLiveActivity...");
    await LiveActivityManagerNative.updateLiveActivity(params);
    console.log("[LIVE:DEBUG] ✅ Native updateLiveActivity completed");
    console.log("[LIVE:DEBUG] ========================================");
  } catch (error) {
    console.error("[LIVE:DEBUG] ❌ Error updating Live Activity:", error);
    console.log("[LIVE:DEBUG] ========================================");
  }
};

/**
 * End the current Live Activity
 */
export const endRouteLiveActivity = async (): Promise<void> => {
  console.log("[LIVE:DEBUG] ========================================");
  console.log("[LIVE:DEBUG] endRouteLiveActivity called");
  console.log("[LIVE:DEBUG] Platform:", Platform.OS);
  console.log("[LIVE:DEBUG] Native module available:", !!LiveActivityManagerNative);
  
  if (Platform.OS !== "ios" || !LiveActivityManagerNative) {
    console.log("[LIVE:DEBUG] Live Activities are not available on this platform");
    console.log("[LIVE:DEBUG] ========================================");
    return;
  }

  try {
    console.log("[LIVE:DEBUG] Calling native endLiveActivity...");
    await LiveActivityManagerNative.endLiveActivity();
    console.log("[LIVE:DEBUG] ✅ Native endLiveActivity completed");
    console.log("[LIVE:DEBUG] ========================================");
  } catch (error) {
    console.error("[LIVE:DEBUG] ❌ Error ending Live Activity:", error);
    console.log("[LIVE:DEBUG] ========================================");
  }
};

