import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

// ============================================================================
// TESTFLIGHT PRO MODE OVERRIDE - GLOBAL FORCE PRO FOR TESTFLIGHT BUILDS
// ============================================================================
// This flag forces ALL Pro checks to return true, ignoring RevenueCat,
// persisted values, and any other source. Set to false to disable override.
export const FORCE_PRO_MODE_TESTFLIGHT = true;
// ============================================================================

// ============================================================================
// ANDROID PRO MODE OVERRIDE - FORCE PRO FOR ANDROID BUILDS
// ============================================================================
// This flag forces ALL Pro checks to return true on Android, ignoring RevenueCat,
// persisted values, and any other source. Set to false to disable override.
// Does not affect iOS behavior.
export const FORCE_PRO_MODE_ANDROID = true;
// ============================================================================

export interface HeroTheme {
  id: string;
  name: string;
  colors: {
    gradient: string[];
    shadow: string;
    dash: string;
    iconGlow: string;
  };
}

export const HERO_THEMES: HeroTheme[] = [
  {
    id: "rout-blue",
    name: "Rout Blue",
    colors: {
      gradient: ['#3B82F6', '#3B82F6', '#60A5FA', '#93C5FD', '#A5D8FF', '#3B82F6', '#3B82F6'],
      shadow: '#3B82F6',
      dash: 'rgba(255, 255, 255, 0.15)',
      iconGlow: '#6B9BD4',
    }
  },
  {
    id: "ghost",
    name: "Ghost",
    colors: {
      gradient: [
        '#8F98A3', // blue-grey base
        '#8F98A3',
        '#A5AFBA', // mid blue-grey
        '#B8C2CC', // light blue-grey
        '#CDD5DD', // soft highlight (not white)
        '#8F98A3',
        '#8F98A3'
      ],
      shadow: '#A5AFBA',
      dash: 'rgba(184, 194, 204, 0.35)',
      iconGlow: '#B8C2CC',
    }
  },
  {
    id: "slate",
    name: "Slate",
    colors: {
      gradient: ['#334155', '#334155', '#475569', '#64748B', '#94A3B8', '#334155', '#334155'],
      shadow: '#475569',
      dash: 'rgba(148, 163, 184, 0.4)',
      iconGlow: '#64748B',
    }
  },
  {
    id: "sage",
    name: "Sage",
    colors: {
      gradient: [
        '#413C58', // Vintage Grape (base)
        '#413C58',
        '#A3C4BC', // Ash Grey
        '#BFD7B5', // Tea Green
        '#E7EFC5', // Cream highlight
        '#413C58',
        '#413C58'
      ],
      shadow: '#A3C4BC',
      dash: 'rgba(191, 215, 181, 0.4)',
      iconGlow: '#BFD7B5',
    }
  },
  {
    id: "terrain",
    name: "Terrain",
    colors: {
      gradient: [
        '#584D3D', // Stone Brown (base)
        '#584D3D',
        '#BD9391', // Rosy Taupe
        '#BFD7B5', // Tea Green
        '#6CBEED', // Maya Blue highlight
        '#584D3D',
        '#584D3D'
      ],
      shadow: '#BD9391',
      dash: 'rgba(108, 190, 237, 0.35)',
      iconGlow: '#6CBEED',
    }
  },
  {
    id: "tide",
    name: "Tide",
    colors: {
      gradient: [
        '#172A3A', // Deep Space Blue (base)
        '#172A3A',
        '#004346', // Dark Teal
        '#508991', // Pacific Cyan
        '#75DDDD', // Pearl Aqua highlight
        '#172A3A',
        '#172A3A'
      ],
      shadow: '#004346',
      dash: 'rgba(117, 221, 221, 0.4)',
      iconGlow: '#75DDDD',
    }
  },
  {
    id: "steel",
    name: "Steel",
    colors: {
      gradient: [
        '#2C423F', // Dark Slate Grey (base)
        '#2C423F',
        '#4C5B61', // Iron Grey
        '#829191', // Grey Olive
        '#949B96', // Soft Olive highlight
        '#2C423F',
        '#2C423F'
      ],
      shadow: '#4C5B61',
      dash: 'rgba(148, 155, 150, 0.4)',
      iconGlow: '#829191',
    }
  },
  {
    id: "glacier",
    name: "Glacier",
    colors: {
      gradient: [
        '#171A21', // Ink Black (base)
        '#171A21',
        '#617073', // Blue Slate
        '#7A93AC', // Steel Blue
        '#92BCEA', // Baby Blue Ice highlight
        '#171A21',
        '#171A21'
      ],
      shadow: '#617073',
      dash: 'rgba(146, 188, 234, 0.4)',
      iconGlow: '#AFB3F7',
    }
  },
  {
    id: "mist",
    name: "Dusk",
    colors: {
      gradient: [
        '#4C3957', // Vintage Grape (base)
        '#4C3957',
        '#414073', // Twilight Indigo
        '#41658A', // Baltic Blue
        '#70A37F', // Muted Teal highlight
        '#4C3957',
        '#4C3957'
      ],
      shadow: '#414073',
      dash: 'rgba(112, 163, 127, 0.4)',
      iconGlow: '#70A37F',
    }
  },
  {
    id: "orchid",
    name: "Orchid",
    colors: {
      gradient: [
        '#7D5C65', // Smoky Rose (base)
        '#7D5C65',
        '#736B92', // Vintage Lavender
        '#7C90DB', // Wisteria Blue
        '#E5BEED', // Pink Orchid highlight
        '#7D5C65',
        '#7D5C65'
      ],
      shadow: '#736B92',
      dash: 'rgba(229, 190, 237, 0.4)',
      iconGlow: '#9593D9',
    }
  },
  {
    id: "canary",
    name: "Canary",
    colors: {
      gradient: [
        '#2D2A32',   // Shadow Grey (base)
        '#2D2A32',
        '#DDD92A',   // Golden Glow
        '#EAE151',   // Banana Cream
        '#EEEFA8',   // Vanilla Custard highlight
        '#2D2A32',
        '#2D2A32'
      ],
      shadow: '#DDD92A',
      dash: 'rgba(234, 225, 81, 0.4)',
      iconGlow: '#EAE151',
    }
  }
];

 interface SettingsState {
  proximityAlertsEnabled: boolean;
  backgroundGeofencingEnabled: boolean; // NEW: Headless background geofencing
  notificationsEnabled: boolean; // NEW: Notification permissions toggle
  speakNotesEnabled: boolean;
  hapticsEnabled: boolean;
  geofenceRadius: number; // in meters
  autoStartRoute: boolean; // Bypass route details and auto-start navigation
  autoSelectLastScreenshot: boolean; // Automatically pick the most recent screenshot when scanning
  showReturnToStoreWidget: boolean; // Toggle for Return to Store widget visibility on HomeScreen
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
  freeRouteCountToday: number; // Number of free routes used today (0-3)
  freeRouteCountDate: string | null; // Date for which freeRouteCountToday applies (YYYY-MM-DD)
  forceProDevMode: boolean; // Developer override for Pro mode
  marchingAntsEnabled: boolean; // Toggle for hero button animation
  hasSetMarchingAntsDefault: boolean; // Track if default has been set based on pro status
  gateCodePreAlertEnabled: boolean; // Show gate code banner when approaching a delivery
  heroThemeId: string; // ID of the selected hero button theme

  // Actions
  setProximityAlerts: (enabled: boolean) => void;
  setBackgroundGeofencing: (enabled: boolean) => void;
  setNotifications: (enabled: boolean) => void;
  setSpeakNotes: (enabled: boolean) => void;
  setHaptics: (enabled: boolean) => void;
  setGeofenceRadius: (radius: number) => void;
  setAutoStartRoute: (enabled: boolean) => void;
  setAutoSelectLastScreenshot: (enabled: boolean) => void;
  setShowReturnToStoreWidget: (enabled: boolean) => void;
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
  setFreeRouteCountDate: (dateString: string | null) => void;
  resetFreeDailyUsage: () => void; // Sets lastFreeRouteDate = null and resets count
  setMarchingAntsEnabled: (enabled: boolean) => void;
  setGateCodePreAlert: (enabled: boolean) => void;
  setHeroThemeId: (id: string) => void;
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
      autoSelectLastScreenshot: false,
      showReturnToStoreWidget: true,
      storeAddress: "", // Empty by default, will fallback to DEFAULT_STORE_ADDRESS
      nightlyGoal: null, // No goal by default
      hasBeenAskedAboutStoreAddress: false, // Hasn't been asked yet
      hasBeenAskedAboutNotifications: false, // Hasn't been asked yet
      dummyDataEnabled: false, // Dummy data disabled by default
      dummyRouteOnOCR: false, // Dummy route on OCR disabled by default
      showTips: true, // Show tips by default
      trackMileage: true, // Track mileage by default
      isProUser: true, // TEMP: Pro by default for TestFlight build
      lastFreeRouteDate: null, // No free route used yet (kept for backward compatibility)
      freeRouteCountToday: 0, // Number of free routes used today
      freeRouteCountDate: null, // Date for which freeRouteCountToday applies
      forceProDevMode: true, // TEMP: Dev mode enabled by default for TestFlight build
      marchingAntsEnabled: false, // Will be set to true for pro users in onRehydrateStorage
      hasSetMarchingAntsDefault: false, // Track if default has been set
      gateCodePreAlertEnabled: true, // Default ON for Pro users
      heroThemeId: "rout-blue", // Default theme

      setProximityAlerts: (enabled) => set({ proximityAlertsEnabled: enabled }),
      setBackgroundGeofencing: (enabled) => set({ backgroundGeofencingEnabled: enabled }),
      setNotifications: (enabled) => set({ notificationsEnabled: enabled }),
      setSpeakNotes: (enabled) => set({ speakNotesEnabled: enabled }),
      setHaptics: (enabled) => set({ hapticsEnabled: enabled }),
      setGeofenceRadius: (radius) => set({ geofenceRadius: radius }),
      setAutoStartRoute: (enabled) => set({ autoStartRoute: enabled }),
      setAutoSelectLastScreenshot: (enabled) => set({ autoSelectLastScreenshot: enabled }),
      setShowReturnToStoreWidget: (enabled) => set({ showReturnToStoreWidget: enabled }),
      setStoreAddress: (address) => set({ storeAddress: address }),
      setNightlyGoal: (goal) => set({ nightlyGoal: goal }),
      setHasBeenAskedAboutStoreAddress: (asked) => set({ hasBeenAskedAboutStoreAddress: asked }),
      setHasBeenAskedAboutNotifications: (asked) => set({ hasBeenAskedAboutNotifications: asked }),
      setDummyDataEnabled: (enabled) => set({ dummyDataEnabled: enabled }),
      setDummyRouteOnOCR: (enabled) => set({ dummyRouteOnOCR: enabled }),
      setShowTips: (enabled) => set({ showTips: enabled }),
      setTrackMileage: (enabled) => set({ trackMileage: enabled }),
      setProUser: (value) => {
        // DEV MODE: Always allow manual toggling in dev builds
        if (__DEV__) {
          set({ isProUser: value });
          return;
        }
        // TESTFLIGHT OVERRIDE: Ignore all Pro status updates when override is active
        if (FORCE_PRO_MODE_TESTFLIGHT) {
          return; // No-op: don't allow RevenueCat or any other source to override
        }
        // ANDROID OVERRIDE: Ignore all Pro status updates when override is active on Android
        if (FORCE_PRO_MODE_ANDROID && Platform.OS === "android") {
          return; // No-op: don't allow RevenueCat or any other source to override on Android
        }
        set({ isProUser: value });
      },
      setForceProDevMode: (value) => {
        // DEV MODE: Always allow manual toggling in dev builds
        if (__DEV__) {
          set({ forceProDevMode: value });
          return;
        }
        // TESTFLIGHT OVERRIDE: Ignore dev mode updates when override is active
        if (FORCE_PRO_MODE_TESTFLIGHT) {
          return; // No-op: override is always active
        }
        // ANDROID OVERRIDE: Ignore dev mode updates when override is active on Android
        if (FORCE_PRO_MODE_ANDROID && Platform.OS === "android") {
          return; // No-op: override is always active on Android
        }
        set({ forceProDevMode: value });
      },
      setLastFreeRouteDate: (dateString) => set({ lastFreeRouteDate: dateString }),
      setFreeRouteCountToday: (count) => set({ freeRouteCountToday: count }),
      setFreeRouteCountDate: (dateString) => set({ freeRouteCountDate: dateString }),
      resetFreeDailyUsage: () => set({ lastFreeRouteDate: null, freeRouteCountToday: 0, freeRouteCountDate: null }),
      setMarchingAntsEnabled: (enabled) => set({ marchingAntsEnabled: enabled }),
      setGateCodePreAlert: (enabled) => set({ gateCodePreAlertEnabled: enabled }),
      setHeroThemeId: (id) => set({ heroThemeId: id }),
    }),
    {
      name: "rout-settings-storage",
      storage: createJSONStorage(() => AsyncStorage),
      // Apply Pro mode overrides AFTER hydration completes to preserve persisted values like storeAddress
      onRehydrateStorage: () => (state) => {
        if (state) {
          // DEV MODE: Don't override if user has manually toggled Pro mode off
          // In dev mode, allow manual control via settings toggles
          if (!__DEV__) {
            // TESTFLIGHT OVERRIDE: Force Pro mode after hydration, preserving all other persisted values
            if (FORCE_PRO_MODE_TESTFLIGHT) {
              state.isProUser = true;
              state.forceProDevMode = true;
            }
            // ANDROID OVERRIDE: Force Pro mode after hydration on Android, preserving all other persisted values
            if (FORCE_PRO_MODE_ANDROID && Platform.OS === "android") {
              state.isProUser = true;
              state.forceProDevMode = true;
            }
          }
          
          // Set marching ants default to true for pro users (on first launch only)
          const isPro = getIsProUser();
          
          // Only set default if we haven't set it before (check if flag is false/undefined)
          if (state.hasSetMarchingAntsDefault === false || state.hasSetMarchingAntsDefault === undefined) {
            // First time: set based on pro status
            state.marchingAntsEnabled = isPro;
            state.hasSetMarchingAntsDefault = true;
          }
        }
      },
    }
  )
);

/**
 * GLOBAL PRO STATUS HELPER - Use this instead of reading isProUser directly
 * This function ALWAYS returns true when FORCE_PRO_MODE_TESTFLIGHT is enabled,
 * or when FORCE_PRO_MODE_ANDROID is enabled on Android,
 * regardless of RevenueCat, persisted values, or any other source.
 * In dev mode, respects manual toggles.
 */
export const getIsProUser = (): boolean => {
  // DEV MODE: Respect manual toggles in dev builds
  if (__DEV__) {
    return useSettingsStore.getState().isProUser;
  }
  if (FORCE_PRO_MODE_TESTFLIGHT) {
    return true; // Override: always Pro in TestFlight
  }
  if (FORCE_PRO_MODE_ANDROID && Platform.OS === "android") {
    return true; // Override: always Pro on Android
  }
  return useSettingsStore.getState().isProUser;
};

/**
 * GLOBAL PRO DEV MODE HELPER - Use this instead of reading forceProDevMode directly
 * In dev mode, respects manual toggles.
 */
export const getForceProDevMode = (): boolean => {
  // DEV MODE: Respect manual toggles in dev builds
  if (__DEV__) {
    return useSettingsStore.getState().forceProDevMode;
  }
  if (FORCE_PRO_MODE_TESTFLIGHT) {
    return true; // Override: always enabled in TestFlight
  }
  if (FORCE_PRO_MODE_ANDROID && Platform.OS === "android") {
    return true; // Override: always enabled on Android
  }
  return useSettingsStore.getState().forceProDevMode;
};

/**
 * GLOBAL PRO STATUS CHECK - Returns true if user has Pro access (via any method)
 * Use this in components and utilities instead of checking isProUser directly
 * In dev mode, respects manual toggles.
 */
export const isProActive = (): boolean => {
  // DEV MODE: Respect manual toggles in dev builds
  if (__DEV__) {
    const state = useSettingsStore.getState();
    return state.isProUser || state.forceProDevMode;
  }
  if (FORCE_PRO_MODE_TESTFLIGHT) {
    return true; // Override: always Pro in TestFlight
  }
  if (FORCE_PRO_MODE_ANDROID && Platform.OS === "android") {
    return true; // Override: always Pro on Android
  }
  const state = useSettingsStore.getState();
  return state.isProUser || state.forceProDevMode;
};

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
