import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";

interface DebugError {
  status: number;
  message: string;
  endpoint?: string;
  bytesBase64?: number;
  imageMeta?: string;
  timestamp: number;
}

interface DebugState {
  debugEnabled: boolean;
  forceDebug: boolean;
  showDebugUI: boolean;
  lastError: DebugError | null;
  lastUploadBytes?: number;
  setDebugEnabled: (enabled: boolean) => void;
  setLastError: (
    status: number,
    message: string,
    endpoint?: string,
    bytesBase64?: number,
    imageMeta?: string
  ) => void;
  setLastUploadBytes: (bytes: number) => void;
  clearLastError: () => void;
}

// Check if force debug is enabled via env variable
const forceDebugEnabled =
  process.env.EXPO_PUBLIC_FORCE_DEBUG === "true" ||
  process.env.EXPO_PUBLIC_FORCE_DEBUG === "1";

// Check if debug UI should be shown (default false for release builds)
const showDebugUIEnabled =
  process.env.EXPO_PUBLIC_SHOW_DEBUG_UI === "true" ||
  process.env.EXPO_PUBLIC_SHOW_DEBUG_UI === "1";

/**
 * Production-safe debug UI visibility guard
 * Returns true ONLY when:
 * 1. In DEV mode (__DEV__ is true), AND
 * 2. EXPO_PUBLIC_SHOW_DEBUG_UI is not explicitly false
 *
 * In TestFlight/production (__DEV__ is false), this ALWAYS returns false
 * regardless of environment variables.
 */
export const showDebugUI = (): boolean => {
  // In production/TestFlight, NEVER show debug UI
  if (!__DEV__) {
    return false;
  }

  // In DEV, respect the environment flag and store state
  const state = useDebugStore.getState();
  return state.showDebugUI;
};

export const useDebugStore = create<DebugState>((set) => ({
  debugEnabled: false,
  forceDebug: forceDebugEnabled,
  showDebugUI: showDebugUIEnabled,
  lastError: null,
  lastUploadBytes: undefined,
  setDebugEnabled: async (enabled: boolean) => {
    await AsyncStorage.setItem("debug_enabled", enabled ? "true" : "false");
    set({ debugEnabled: enabled, showDebugUI: true }); // Enable UI when toggled
  },
  setLastError: (
    status: number,
    message: string,
    endpoint?: string,
    bytesBase64?: number,
    imageMeta?: string
  ) => {
    const truncatedMessage = message.substring(0, 200);
    set({
      lastError: {
        status,
        message: truncatedMessage,
        endpoint,
        bytesBase64,
        imageMeta,
        timestamp: Date.now(),
      },
    });
  },
  setLastUploadBytes: (bytes: number) => {
    set({ lastUploadBytes: bytes });
  },
  clearLastError: () => set({ lastError: null }),
}));

// Initialize debug state from AsyncStorage
AsyncStorage.getItem("debug_enabled").then((value) => {
  if (value === "true") {
    useDebugStore.setState({ debugEnabled: true, showDebugUI: true });
  }
});
