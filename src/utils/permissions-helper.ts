import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { Linking, Platform } from "react-native";

export interface PermissionStatus {
  location: {
    granted: boolean;
    hasAlways: boolean;
    hasPrecise: boolean;
  };
  notifications: {
    granted: boolean;
  };
}

/**
 * Check all app permissions
 */
export const checkAllPermissions = async (): Promise<PermissionStatus> => {
  try {
    const [locationForeground, locationBackground, notificationStatus] = await Promise.all([
      Location.getForegroundPermissionsAsync(),
      Location.getBackgroundPermissionsAsync(),
      Notifications.getPermissionsAsync(),
    ]);

    return {
      location: {
        granted: locationForeground.granted,
        hasAlways: locationBackground.granted,
        hasPrecise: Platform.OS === "ios"
          ? locationForeground.granted // iOS: if granted, assume precise (user can change in Settings)
          : true, // Android always has precise location
      },
      notifications: {
        granted: notificationStatus.granted,
      },
    };
  } catch (error) {
    console.error("[PermissionsHelper] Error checking permissions:", error);
    return {
      location: { granted: false, hasAlways: false, hasPrecise: false },
      notifications: { granted: false },
    };
  }
};

/**
 * Request notification permissions
 */
export const requestNotificationPermissions = async (): Promise<boolean> => {
  try {
    const { status } = await Notifications.requestPermissionsAsync();
    return status === "granted";
  } catch (error) {
    console.error("[PermissionsHelper] Error requesting notification permissions:", error);
    return false;
  }
};

/**
 * Request location permissions (foreground + background)
 */
export const requestLocationPermissions = async (): Promise<{
  granted: boolean;
  hasAlways: boolean;
}> => {
  try {
    // Request foreground first
    const foreground = await Location.requestForegroundPermissionsAsync();
    if (!foreground.granted) {
      return { granted: false, hasAlways: false };
    }

    // Request background (Always)
    const background = await Location.requestBackgroundPermissionsAsync();

    return {
      granted: true,
      hasAlways: background.granted,
    };
  } catch (error) {
    console.error("[PermissionsHelper] Error requesting location permissions:", error);
    return { granted: false, hasAlways: false };
  }
};

/**
 * Open device settings
 */
export const openDeviceSettings = async (): Promise<void> => {
  try {
    if (Platform.OS === "ios") {
      await Linking.openURL("app-settings:");
    } else {
      await Linking.openSettings();
    }
  } catch (error) {
    console.error("[PermissionsHelper] Error opening settings:", error);
  }
};
