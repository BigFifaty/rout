import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import * as Notifications from "expo-notifications";
import * as Haptics from "expo-haptics";
import { Alert, Linking, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { DeliveryAddress } from "../types/delivery";
import { geocodeAddress as geocodeAddressService } from "../utils/geocoding-service";

const GEOFENCE_TASK_NAME = "ROUT_GEOFENCE_TASK";
const GEOFENCE_RADIUS = 60; // 60 meters
const MIN_RADIUS = 60;
const DEBOUNCE_DURATION = 3 * 60 * 1000; // 3 minutes in ms

const STORAGE_KEYS = {
  PENDING_STOPS: "rout-geofence-pending-stops",
  ACTIVE_FENCES: "rout-geofence-active-fences",
  LAST_TRIGGERED: "rout-geofence-last-triggered",
  CURRENT_ROUTE_ID: "rout-geofence-current-route-id",
};

export interface GeofenceStop {
  id: string;
  address: string;
  latitude: number;
  longitude: number;
  notes?: string;
  gateCode?: string;
  apartmentNumber?: string;
  specialInstructions?: string;
  orderNumber?: number;
  isCompleted?: boolean;
  isArriving?: boolean; // Mark as arriving but not completed
}

interface GeofenceState {
  pendingStops: GeofenceStop[];
  activeFences: string[]; // IDs of stops with active fences
  lastTriggered: Record<string, number>; // stopId -> timestamp
  currentRouteId: string | null;
}

// In-memory cache
let geofenceState: GeofenceState = {
  pendingStops: [],
  activeFences: [],
  lastTriggered: {},
  currentRouteId: null,
};

/**
 * Load geofence state from AsyncStorage
 */
const loadGeofenceState = async (): Promise<void> => {
  try {
    const [pendingStr, activeSt, lastTrigStr, routeId] = await Promise.all([
      AsyncStorage.getItem(STORAGE_KEYS.PENDING_STOPS),
      AsyncStorage.getItem(STORAGE_KEYS.ACTIVE_FENCES),
      AsyncStorage.getItem(STORAGE_KEYS.LAST_TRIGGERED),
      AsyncStorage.getItem(STORAGE_KEYS.CURRENT_ROUTE_ID),
    ]);

    geofenceState = {
      pendingStops: pendingStr ? JSON.parse(pendingStr) : [],
      activeFences: activeSt ? JSON.parse(activeSt) : [],
      lastTriggered: lastTrigStr ? JSON.parse(lastTrigStr) : {},
      currentRouteId: routeId,
    };

    console.log("[Proximity] Loaded geofence state");
  } catch (error) {
    console.error("[Proximity] Error loading geofence state:", error);
  }
};

/**
 * Save geofence state to AsyncStorage
 */
const saveGeofenceState = async (): Promise<void> => {
  try {
    await Promise.all([
      AsyncStorage.setItem(STORAGE_KEYS.PENDING_STOPS, JSON.stringify(geofenceState.pendingStops)),
      AsyncStorage.setItem(STORAGE_KEYS.ACTIVE_FENCES, JSON.stringify(geofenceState.activeFences)),
      AsyncStorage.setItem(STORAGE_KEYS.LAST_TRIGGERED, JSON.stringify(geofenceState.lastTriggered)),
      AsyncStorage.setItem(STORAGE_KEYS.CURRENT_ROUTE_ID, geofenceState.currentRouteId || ""),
    ]);
  } catch (error) {
    console.error("[Proximity] Error saving geofence state:", error);
  }
};

/**
 * Clear geofence state from AsyncStorage
 */
const clearGeofenceState = async (): Promise<void> => {
  try {
    await Promise.all([
      AsyncStorage.removeItem(STORAGE_KEYS.PENDING_STOPS),
      AsyncStorage.removeItem(STORAGE_KEYS.ACTIVE_FENCES),
      AsyncStorage.removeItem(STORAGE_KEYS.LAST_TRIGGERED),
      AsyncStorage.removeItem(STORAGE_KEYS.CURRENT_ROUTE_ID),
    ]);
    geofenceState = {
      pendingStops: [],
      activeFences: [],
      lastTriggered: {},
      currentRouteId: null,
    };
  } catch (error) {
    console.error("[Proximity] Error clearing geofence state:", error);
  }
};

/**
 * Check if a stop trigger should be debounced
 */
const shouldDebounce = (stopId: string): boolean => {
  const lastTime = geofenceState.lastTriggered[stopId];
  if (!lastTime) return false;
  return Date.now() - lastTime < DEBOUNCE_DURATION;
};

/**
 * Get emoji cues from stop notes
 */
const getEmojiCues = (stop: GeofenceStop): string => {
  const text = `${stop.notes || ""} ${stop.specialInstructions || ""}`.toLowerCase();
  const emojis: string[] = [];

  if (text.includes("leave at door")) emojis.push("📦");
  if (text.includes("ring bell") || text.includes("doorbell")) emojis.push("🔔");
  if (text.includes("cash") || text.includes("cod")) emojis.push("💰");
  if (text.includes("don't ring") || text.includes("no bell")) emojis.push("🤫");

  return emojis.length > 0 ? emojis.join(" ") + " " : "";
};

/**
 * Send proximity notification for a stop
 */
const sendProximityNotification = async (stop: GeofenceStop): Promise<void> => {
  try {
    const shortAddress = stop.address.split(",")[0];
    const emojiCues = getEmojiCues(stop);

    // Build notification body with order number and delivery instructions
    let bodyParts: string[] = [];
    if (stop.orderNumber) {
      bodyParts.push(`Order #${stop.orderNumber}`);
    }
    
    // Add delivery instructions from notes/specialInstructions
    const deliveryInstructions = stop.specialInstructions || stop.notes || "";
    if (deliveryInstructions) {
      bodyParts.push(deliveryInstructions);
    }
    
    if (emojiCues) bodyParts.push(emojiCues.trim());
    if (stop.gateCode) bodyParts.push(`Gate: ${stop.gateCode}`);

    const body = bodyParts.length > 0 ? bodyParts.join(" • ") : "Tap to open Rout";

    console.log(`[Proximity] Sending notification for stop ${stop.id}: ${shortAddress}`);

    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Arriving at ${shortAddress}${stop.orderNumber ? ` (Order #${stop.orderNumber})` : ""}`,
        body,
        sound: true,
        priority: Notifications.AndroidNotificationPriority.HIGH,
        data: {
          stopId: stop.id,
          type: "proximity-alert",
          route: "RouteDetails"
        },
      },
      trigger: null, // Immediate
    });

    console.log("[Proximity] Notification scheduled successfully");
  } catch (error) {
    console.error("[Proximity] Error sending notification:", error);
  }
};

/**
 * Get the NEXT incomplete stop (only the current one)
 */
const getCurrentStop = (): GeofenceStop | null => {
  const nextStop = geofenceState.pendingStops.find((stop) => !stop.isCompleted && !stop.isArriving);
  return nextStop || null;
};

/**
 * Start tracking the current stop (only one at a time)
 */
const startTrackingCurrentStop = async (): Promise<void> => {
  try {
    const currentStop = getCurrentStop();

    if (!currentStop) {
      console.log("[Proximity] No more stops to track - stopping geofencing");
      await stopGeofencing();
      return;
    }

    // Stop current geofencing if active
    const isRegistered = await TaskManager.isTaskRegisteredAsync(GEOFENCE_TASK_NAME);
    if (isRegistered) {
      console.log("[Proximity] Removing existing geofence before adding new one");
      await Location.stopGeofencingAsync(GEOFENCE_TASK_NAME);
    }

    // Create region for current stop only
    const region: Location.LocationRegion = {
      identifier: currentStop.id,
      latitude: currentStop.latitude,
      longitude: currentStop.longitude,
      radius: Math.max(GEOFENCE_RADIUS, MIN_RADIUS),
      notifyOnEnter: true,
      notifyOnExit: false, // Only care about entering
    };

    // Start geofencing with single region
    await Location.startGeofencingAsync(GEOFENCE_TASK_NAME, [region]);

    // Update active fences (only current stop)
    geofenceState.activeFences = [currentStop.id];
    await saveGeofenceState();

    console.log(`[Proximity] Tracking current stop: ${currentStop.id.substring(0, 8)} - ${currentStop.address.split(",")[0]}`);
  } catch (error) {
    console.error("[Proximity] Error starting tracking:", error);
  }
};

/**
 * Handle geofence ENTER event
 */
const handleGeofenceEnter = async (stopId: string): Promise<void> => {
  try {
    console.log(`[Proximity] Geofence ENTER event for stop: ${stopId.substring(0, 8)}`);

    // Load latest state
    await loadGeofenceState();

    // Find the stop
    const stop = geofenceState.pendingStops.find((s) => s.id === stopId);
    if (!stop) {
      console.log(`[Proximity] Stop not found: ${stopId.substring(0, 8)}`);
      return;
    }

    // Check debounce
    if (shouldDebounce(stopId)) {
      console.log(`[Proximity] Debouncing stop: ${stopId.substring(0, 8)} (within 3-min window)`);
      return;
    }

    console.log(`[Proximity] Firing alert for: ${stop.address.split(",")[0]}`);

    // Mark as arriving (not completed)
    geofenceState.pendingStops = geofenceState.pendingStops.map((s) =>
      s.id === stopId ? { ...s, isArriving: true } : s
    );

    // Update last triggered time
    geofenceState.lastTriggered[stopId] = Date.now();

    // Save state
    await saveGeofenceState();

    // Send notification
    await sendProximityNotification(stop);

    // Trigger haptic feedback
    try {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      console.log("[Proximity] Haptics not available");
    }

    // Note: Don't advance to next stop automatically - wait for user to mark as complete
    // The geofence will remain active until the stop is marked complete
    console.log(`[Proximity] Notification sent for stop: ${stopId.substring(0, 8)}`);
  } catch (error) {
    console.error("[Proximity] Error handling geofence enter:", error);
  }
};

/**
 * Define the geofence background task
 */
TaskManager.defineTask(GEOFENCE_TASK_NAME, async ({ data, error }: any) => {
  if (error) {
    console.error("[Proximity] Geofence task error:", error);
    return;
  }

  if (data && data.eventType === Location.GeofencingEventType.Enter) {
    const { region } = data;
    console.log(`[Proximity] Background task triggered - geofence ENTER: ${region.identifier.substring(0, 8)}`);
    await handleGeofenceEnter(region.identifier);
  }
});

/**
 * Request location permissions for geofencing (sequential: foreground then background)
 */
export const requestGeofencePermissions = async (): Promise<{
  granted: boolean;
  canUseBackground: boolean;
  hasAlwaysPermission: boolean;
}> => {
  try {
    console.log("[Proximity] Requesting location permissions (sequential flow)");

    // Step 1: Request foreground location
    console.log("[Proximity] Step 1: Requesting foreground (When In Use) permission");
    const foreground = await Location.requestForegroundPermissionsAsync();

    if (!foreground.granted) {
      console.log("[Proximity] Foreground permission denied");
      return { granted: false, canUseBackground: false, hasAlwaysPermission: false };
    }

    console.log("[Proximity] Foreground permission granted");

    // Step 2: Request background location (Always)
    console.log("[Proximity] Step 2: Requesting background (Always) permission");
    const background = await Location.requestBackgroundPermissionsAsync();

    if (background.granted) {
      console.log("[Proximity] Background (Always) permission granted");
    } else {
      console.log("[Proximity] Background (Always) permission denied - user needs to enable in Settings");
    }

    // Step 3: Request notification permissions
    console.log("[Proximity] Step 3: Requesting notification permissions");
    const notificationResult = await Notifications.requestPermissionsAsync();

    if (notificationResult.granted) {
      console.log("[Proximity] Notification permission granted");
    } else {
      console.log("[Proximity] Notification permission denied");
    }

    return {
      granted: true,
      canUseBackground: background.granted,
      hasAlwaysPermission: background.granted,
    };
  } catch (error) {
    console.error("[Proximity] Error requesting geofence permissions:", error);
    return { granted: false, canUseBackground: false, hasAlwaysPermission: false };
  }
};

/**
 * Check current location permission status
 */
export const checkLocationPermissions = async (): Promise<{
  granted: boolean;
  canUseBackground: boolean;
  hasAlwaysPermission: boolean;
}> => {
  try {
    const foreground = await Location.getForegroundPermissionsAsync();
    const background = await Location.getBackgroundPermissionsAsync();

    const status = {
      granted: foreground.granted,
      canUseBackground: background.granted,
      hasAlwaysPermission: background.granted,
    };

    console.log("[Proximity] Permission status check:", {
      foreground: foreground.granted ? "granted" : "denied",
      background: background.granted ? "Always" : "denied/When In Use only"
    });

    return status;
  } catch (error) {
    console.error("[Proximity] Error checking permissions:", error);
    return { granted: false, canUseBackground: false, hasAlwaysPermission: false };
  }
};

/**
 * Ensure location permissions are granted (foreground then background)
 * Returns normalized status: "always" | "whenInUse" | "denied"
 */
export const ensureLocationPermissions = async (): Promise<"always" | "whenInUse" | "denied"> => {
  try {
    // Check if location services are enabled
    const hasServices = await Location.hasServicesEnabledAsync();
    if (!hasServices) {
      console.log("[Proximity] Location services disabled");
      return "denied";
    }

    // Get current permission status
    const fg = await Location.getForegroundPermissionsAsync();
    const bg = await Location.getBackgroundPermissionsAsync();

    // Request foreground if not granted
    if (!fg.granted) {
      const fgResult = await Location.requestForegroundPermissionsAsync();
      if (!fgResult.granted) {
        console.log("[Proximity] Foreground permission denied");
        return "denied";
      }
    }

    // Request background if not granted
    let finalBg = bg;
    if (!bg.granted) {
      finalBg = await Location.requestBackgroundPermissionsAsync();
      
      // If still not granted on iOS, show alert to open Settings
      if (!finalBg.granted && Platform.OS === "ios") {
        Alert.alert(
          "Enable Always Location",
          "Rout needs background location access to alert you near a stop, even when the app is in the background. Please enable 'Always' in Settings.",
          [
            {
              text: "Maybe Later",
              style: "cancel",
            },
            {
              text: "Open Settings",
              onPress: () => {
                Linking.openURL("app-settings:");
              },
            },
          ]
        );
      }
    }

    // Log consolidated status
    console.log(`[Proximity] Permission status check: { "foreground": "${fg.granted ? "granted" : "denied"}", "background": "${finalBg.granted ? "granted" : finalBg.status}" }`);

    // Return normalized status
    if (finalBg.granted) {
      return "always";
    } else if (fg.granted) {
      return "whenInUse";
    } else {
      return "denied";
    }
  } catch (error) {
    console.error("[Proximity] Error ensuring location permissions:", error);
    return "denied";
  }
};

/**
 * Helper to check if Always location permission is granted
 */
export const hasAlwaysLocation = async (): Promise<boolean> => {
  const bg = await Location.getBackgroundPermissionsAsync();
  return bg.status === "granted";
};

/**
 * Geocode a delivery address to get coordinates (uses geocoding service with caching/throttling)
 */
const geocodeAddress = async (address: DeliveryAddress): Promise<{ latitude: number; longitude: number } | null> => {
  // If address already has coordinates, use them (don't geocode)
  if (address.latitude !== undefined && address.longitude !== undefined) {
    return { latitude: address.latitude, longitude: address.longitude };
  }

  // Otherwise, use the geocoding service (with caching and throttling)
  return geocodeAddressService(address.address);
};

/**
 * Convert DeliveryAddress to GeofenceStop with geocoding
 */
const convertToGeofenceStop = async (address: DeliveryAddress): Promise<GeofenceStop | null> => {
  const coords = await geocodeAddress(address);
  if (!coords) {
    return null;
  }

  return {
    id: address.id,
    address: address.address,
    latitude: coords.latitude,
    longitude: coords.longitude,
    notes: address.notes,
    gateCode: address.gateCode,
    apartmentNumber: address.apartmentNumber,
    specialInstructions: address.specialInstructions,
    orderNumber: address.orderNumber,
    isCompleted: address.isCompleted || false,
    isArriving: false,
  };
};

/**
 * Start proximity tracking for a route
 * This is the main entry point - call this when a route is started
 */
export const startProximityTracking = async (
  routeId: string,
  addresses: DeliveryAddress[]
): Promise<{ success: boolean; error?: string }> => {
  try {
    console.log(`[Proximity] Starting proximity tracking for route: ${routeId}`);

    // Check settings toggles - early return if disabled
    const settingsState = await AsyncStorage.getItem("rout-settings-storage");
    if (settingsState) {
      try {
        const settings = JSON.parse(settingsState);
        // Zustand persist stores state in .state property
        const state = settings.state || settings;
        if (!state.proximityAlertsEnabled || !state.backgroundGeofencingEnabled) {
          console.log("[Proximity] Geofencing disabled in settings");
          return {
            success: false,
            error: "Proximity alerts or background geofencing disabled in settings",
          };
        }
      } catch (e) {
        // If parsing fails, continue (defaults are enabled)
        console.log("[Proximity] Could not parse settings, continuing with defaults");
      }
    }

    // Check permissions
    const permissions = await checkLocationPermissions();
    if (!permissions.hasAlwaysPermission) {
      console.log("[Proximity] Cannot start tracking - Always location permission required");
      return {
        success: false,
        error: "Always location permission required for background proximity tracking",
      };
    }

    // Clear previous state if different route
    if (geofenceState.currentRouteId && geofenceState.currentRouteId !== routeId) {
      console.log(`[Proximity] Clearing previous route state: ${geofenceState.currentRouteId}`);
      await clearGeofenceState();
    }

    // Convert addresses to geofence stops with geocoding
    console.log(`[Proximity] Geocoding ${addresses.length} addresses...`);
    const geofenceStops: GeofenceStop[] = [];
    for (const address of addresses) {
      const stop = await convertToGeofenceStop(address);
      if (stop) {
        geofenceStops.push(stop);
      } else {
        console.warn(`[Proximity] Skipping address without coordinates: ${address.address}`);
      }
    }

    if (geofenceStops.length === 0) {
      return {
        success: false,
        error: "No addresses could be geocoded",
      };
    }

    // Update state
    geofenceState.currentRouteId = routeId;
    geofenceState.pendingStops = geofenceStops.map((s) => ({
      ...s,
      isCompleted: false,
      isArriving: false,
    }));
    geofenceState.activeFences = [];
    geofenceState.lastTriggered = {};

    await saveGeofenceState();

    console.log(`[Proximity] Initialized with ${geofenceStops.length} stops`);

    // Start tracking the first stop
    await startTrackingCurrentStop();

    console.log("[Proximity] Proximity tracking started successfully");
    return { success: true };
  } catch (error) {
    console.error("[Proximity] Error starting proximity tracking:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
};

/**
 * Start headless geofencing for a route (legacy function, kept for compatibility)
 * @deprecated Use startProximityTracking instead
 */
export const startHeadlessGeofencing = async (
  routeId: string,
  stops: GeofenceStop[]
): Promise<{ success: boolean; error?: string }> => {
  try {
    // Update state directly (assumes stops already have coordinates)
    geofenceState.currentRouteId = routeId;
    geofenceState.pendingStops = stops.map((s) => ({
      ...s,
      isCompleted: false,
      isArriving: false,
    }));
    geofenceState.activeFences = [];
    geofenceState.lastTriggered = {};

    await saveGeofenceState();
    await startTrackingCurrentStop();

    return { success: true };
  } catch (error) {
    console.error("[Proximity] Error starting headless geofencing:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
};

/**
 * Stop geofencing
 */
export const stopGeofencing = async (): Promise<void> => {
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(GEOFENCE_TASK_NAME);

    if (isRegistered) {
      await Location.stopGeofencingAsync(GEOFENCE_TASK_NAME);
      console.log("[Proximity] Stopped geofencing");
    }

    await clearGeofenceState();
  } catch (error) {
    console.error("[Proximity] Error stopping geofencing:", error);
  }
};

/**
 * Mark a stop as completed and advance to the next stop
 */
export const markStopCompleted = async (stopId: string): Promise<void> => {
  try {
    await loadGeofenceState();

    // Mark stop as completed
    geofenceState.pendingStops = geofenceState.pendingStops.map((s) =>
      s.id === stopId ? { ...s, isCompleted: true, isArriving: false } : s
    );

    await saveGeofenceState();

    // Advance to next stop
    await startTrackingCurrentStop();

    console.log(`[Proximity] Stop ${stopId.substring(0, 8)} marked complete, advanced to next stop`);
  } catch (error) {
    console.error("[Proximity] Error marking stop completed:", error);
  }
};

/**
 * Restore geofencing on cold start
 */
export const restoreGeofencingOnColdStart = async (): Promise<void> => {
  try {
    await loadGeofenceState();

    if (!geofenceState.currentRouteId || geofenceState.pendingStops.length === 0) {
      console.log("[Proximity] No geofencing state to restore");
      return;
    }

    // Re-start tracking current stop
    await startTrackingCurrentStop();
    console.log("[Proximity] Restored geofencing on cold start");
  } catch (error) {
    console.error("[Proximity] Error restoring geofencing:", error);
  }
};

/**
 * Check if geofencing is active
 */
export const isGeofencingActive = async (): Promise<boolean> => {
  try {
    return await TaskManager.isTaskRegisteredAsync(GEOFENCE_TASK_NAME);
  } catch (error) {
    return false;
  }
};

/**
 * Get active stop count
 */
export const getActiveStopCount = (): number => {
  return geofenceState.activeFences.length;
};

/**
 * Get pending stops
 */
export const getPendingStops = (): GeofenceStop[] => {
  return geofenceState.pendingStops;
};
