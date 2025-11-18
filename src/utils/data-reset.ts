import AsyncStorage from "@react-native-async-storage/async-storage";
import { DeviceEventEmitter } from "react-native";

/**
 * Keys for usage data that should be cleared on reset
 * (excludes geofencing keys)
 */
const USAGE_DATA_KEYS = [
  "rout-delivery-storage", // Main Zustand persistence key (contains routeHistory and savedLocations)
  "rout-stats-today",
  "rout-stats-week",
  "rout-stats-alltime",
];

/**
 * Geofencing keys that must NEVER be cleared
 */
const PROTECTED_KEYS = [
  "rout-geofence-pending-stops",
  "rout-geofence-active-fences",
  "rout-geofence-last-triggered",
  "rout-geofence-current-route-id",
];

/**
 * Reset all usage data (history, visit counts, stats) while preserving geofencing state
 * @returns Promise<void>
 */
export const resetUsageData = async (): Promise<void> => {
  try {
    // Clear all usage data keys
    await AsyncStorage.multiRemove(USAGE_DATA_KEYS);

    // Store reset timestamp
    await AsyncStorage.setItem("rout-last-cleared-at", Date.now().toString());

    // Broadcast reset event for UI refresh
    DeviceEventEmitter.emit("rout:dataReset");

    console.log("[DataReset] Successfully cleared usage data");
  } catch (error) {
    console.error("[DataReset] Failed to reset usage data:", error);
    throw error;
  }
};

/**
 * Get the last reset timestamp
 * @returns Promise<number | null> Timestamp or null if never reset
 */
export const getLastResetTimestamp = async (): Promise<number | null> => {
  try {
    const timestamp = await AsyncStorage.getItem("rout-last-cleared-at");
    return timestamp ? parseInt(timestamp, 10) : null;
  } catch (error) {
    console.error("[DataReset] Failed to get reset timestamp:", error);
    return null;
  }
};

/**
 * Verify that protected keys are still intact (for debugging)
 * @returns Promise<string[]> List of protected keys that exist
 */
export const verifyProtectedKeys = async (): Promise<string[]> => {
  try {
    const existingKeys: string[] = [];
    for (const key of PROTECTED_KEYS) {
      const value = await AsyncStorage.getItem(key);
      if (value !== null) {
        existingKeys.push(key);
      }
    }
    return existingKeys;
  } catch (error) {
    console.error("[DataReset] Failed to verify protected keys:", error);
    return [];
  }
};
