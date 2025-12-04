import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";

interface SettingsState {
  proximityAlertsEnabled: boolean;
  backgroundGeofencingEnabled: boolean; // NEW: Headless background geofencing
  notificationsEnabled: boolean; // NEW: Notification permissions toggle
  speakNotesEnabled: boolean;
  hapticsEnabled: boolean;
  geofenceRadius: number; // in meters
  autoStartRoute: boolean; // Bypass route details and auto-start navigation
  storeAddress: string; // Store address for return stop and ETA calculations
  nightlyGoal: number | null; // Optional nightly goal for pace-to-goal notifications
  hasBeenAskedAboutStoreAddress: boolean; // Track if user has been asked about store address
  hasBeenAskedAboutNotifications: boolean; // Track if user has been asked about notifications
  dummyDataEnabled: boolean; // Developer tool: enable dummy/placeholder data
  dummyRouteOnOCR: boolean; // Developer tool: generate dummy route when tapping OCR button
  showTips: boolean; // Show/hide tips on OrdersScreen
  trackMileage: boolean; // Track mileage for routes and stops
  isProUser: boolean; // Pro subscription status
  lastFreeRouteDate: string | null; // ISO date of last free route used (YYYY-MM-DD)
  freeRouteCountToday: number; // Number of free routes used today
  forceProDevMode: boolean; // Developer override for Pro mode

  // Actions
  setProximityAlerts: (enabled: boolean) => void;
  setBackgroundGeofencing: (enabled: boolean) => void;
  setNotifications: (enabled: boolean) => void;
  setSpeakNotes: (enabled: boolean) => void;
  setHaptics: (enabled: boolean) => void;
  setGeofenceRadius: (radius: number) => void;
  setAutoStartRoute: (enabled: boolean) => void;
  setStoreAddress: (address: string) => void;
  setNightlyGoal: (goal: number | null) => void;
  setHasBeenAskedAboutStoreAddress: (asked: boolean) => void;
  setHasBeenAskedAboutNotifications: (asked: boolean) => void;
  setDummyDataEnabled: (enabled: boolean) => void;
  setDummyRouteOnOCR: (enabled: boolean) => void;
  setShowTips: (enabled: boolean) => void;
  setTrackMileage: (enabled: boolean) => void;
  setProUser: (value: boolean) => void;
  setForceProDevMode: (value: boolean) => void;
  setLastFreeRouteDate: (dateString: string | null) => void;
  setFreeRouteCountToday: (count: number) => void;
  resetFreeDailyUsage: () => void; // Sets lastFreeRouteDate = null
}

// Default store address (fallback if user hasn't set one)
const DEFAULT_STORE_ADDRESS = "";

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      proximityAlertsEnabled: false,
      backgroundGeofencingEnabled: false,
      notificationsEnabled: false,
      speakNotesEnabled: true,
      hapticsEnabled: true,
      geofenceRadius: 200,
      autoStartRoute: false,
      storeAddress: "", // Empty by default, will fallback to DEFAULT_STORE_ADDRESS
      nightlyGoal: null, // No goal by default
      hasBeenAskedAboutStoreAddress: false, // Hasn't been asked yet
      hasBeenAskedAboutNotifications: false, // Hasn't been asked yet
      dummyDataEnabled: false, // Dummy data disabled by default
      dummyRouteOnOCR: false, // Dummy route on OCR disabled by default
      showTips: true, // Show tips by default
      trackMileage: true, // Track mileage by default
      isProUser: false, // Free by default
      lastFreeRouteDate: null, // No free route used yet
      freeRouteCountToday: 0,
      forceProDevMode: false, // Dev mode disabled by default

      setProximityAlerts: (enabled) => set({ proximityAlertsEnabled: enabled }),
      setBackgroundGeofencing: (enabled) => set({ backgroundGeofencingEnabled: enabled }),
      setNotifications: (enabled) => set({ notificationsEnabled: enabled }),
      setSpeakNotes: (enabled) => set({ speakNotesEnabled: enabled }),
      setHaptics: (enabled) => set({ hapticsEnabled: enabled }),
      setGeofenceRadius: (radius) => set({ geofenceRadius: radius }),
      setAutoStartRoute: (enabled) => set({ autoStartRoute: enabled }),
      setStoreAddress: (address) => set({ storeAddress: address }),
      setNightlyGoal: (goal) => set({ nightlyGoal: goal }),
      setHasBeenAskedAboutStoreAddress: (asked) => set({ hasBeenAskedAboutStoreAddress: asked }),
      setHasBeenAskedAboutNotifications: (asked) => set({ hasBeenAskedAboutNotifications: asked }),
      setDummyDataEnabled: (enabled) => set({ dummyDataEnabled: enabled }),
      setDummyRouteOnOCR: (enabled) => set({ dummyRouteOnOCR: enabled }),
      setShowTips: (enabled) => set({ showTips: enabled }),
      setTrackMileage: (enabled) => set({ trackMileage: enabled }),
      setProUser: (value) => set({ isProUser: value }),
      setForceProDevMode: (value) => set({ forceProDevMode: value }),
      setLastFreeRouteDate: (dateString) => set({ lastFreeRouteDate: dateString }),
      setFreeRouteCountToday: (count) => set({ freeRouteCountToday: count }),
      resetFreeDailyUsage: () => set({ lastFreeRouteDate: null }),
    }),
    {
      name: "rout-settings-storage",
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);

// Helper function to get store address (from settings or fallback)
export const getStoreAddress = (): string => {
  const state = useSettingsStore.getState();
  return state.storeAddress.trim() || DEFAULT_STORE_ADDRESS;
};

// Helper function to check if store address is actually set by user (not using default)
export const isStoreAddressSet = (): boolean => {
  const state = useSettingsStore.getState();
  return state.storeAddress.trim().length > 0;
};
