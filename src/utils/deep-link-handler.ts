import * as Linking from "expo-linking";
import * as ImagePicker from "expo-image-picker";
import { Alert } from "react-native";

export type DeepLinkRoute = "scan" | "photo" | "share" | "import-shared-image";

export interface ImportSharedImageParams {
  imageId: string;
}

/**
 * Deep link URL scheme for Rout app
 * Format: rout://scan or rout://photo
 */
export const DEEP_LINK_PREFIX = "rout://";

/**
 * Parse a deep link URL and extract the route and parameters
 */
export const parseDeepLink = (url: string): DeepLinkRoute | null => {
  if (!url || !url.startsWith(DEEP_LINK_PREFIX)) {
    return null;
  }

  const route = url.replace(DEEP_LINK_PREFIX, "").split("?")[0];

  if (route === "scan" || route === "photo" || route === "share" || route === "import-shared-image") {
    return route;
  }

  return null;
};

/**
 * Extract query parameters from a deep link URL
 */
export const parseDeepLinkParams = (url: string): Record<string, string> => {
  const params: Record<string, string> = {};
  const queryString = url.split("?")[1];
  
  if (queryString) {
    queryString.split("&").forEach((param) => {
      const [key, value] = param.split("=");
      if (key && value) {
        params[decodeURIComponent(key)] = decodeURIComponent(value);
      }
    });
  }
  
  return params;
};

/**
 * Request camera permission and handle errors gracefully
 */
export const requestCameraPermission = async (): Promise<boolean> => {
  try {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();

    if (status !== "granted") {
      Alert.alert(
        "Camera Permission Required",
        "Please enable camera access in Settings to use the scan feature.",
        [{ text: "OK" }]
      );
      return false;
    }

    return true;
  } catch (error) {
    console.error("Error requesting camera permission:", error);
    return false;
  }
};

/**
 * Request photo library permission and handle errors gracefully
 */
export const requestPhotoLibraryPermission = async (): Promise<boolean> => {
  try {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (status !== "granted") {
      Alert.alert(
        "Photo Library Permission Required",
        "Please enable photo library access in Settings to select photos.",
        [{ text: "OK" }]
      );
      return false;
    }

    return true;
  } catch (error) {
    console.error("Error requesting photo library permission:", error);
    return false;
  }
};

/**
 * Handle deep link routes by setting up pending actions
 * This should be called from App.tsx and will set a global flag
 * that the HomeScreen can check and execute
 */
let pendingDeepLinkAction: DeepLinkRoute | null = null;
let pendingDeepLinkParams: Record<string, string> = {};

export const setPendingDeepLinkAction = (action: DeepLinkRoute | null, params?: Record<string, string>) => {
  pendingDeepLinkAction = action;
  pendingDeepLinkParams = params || {};
};

export const getPendingDeepLinkAction = (): DeepLinkRoute | null => {
  return pendingDeepLinkAction;
};

export const getPendingDeepLinkParams = (): Record<string, string> => {
  return pendingDeepLinkParams;
};

export const clearPendingDeepLinkAction = () => {
  pendingDeepLinkAction = null;
  pendingDeepLinkParams = {};
};

/**
 * Handle a deep link URL
 * Returns true if the link was handled, false otherwise
 */
export const handleDeepLink = async (url: string): Promise<boolean> => {
  const route = parseDeepLink(url);

  if (!route) {
    return false;
  }

  console.log(`[DeepLink] Handling route: ${route}`);

  // Extract parameters from URL
  const params = parseDeepLinkParams(url);

  // Set pending action that HomeScreen will execute
  setPendingDeepLinkAction(route, params);

  return true;
};

/**
 * Get the initial deep link URL when the app is launched
 */
export const getInitialDeepLink = async (): Promise<string | null> => {
  try {
    const url = await Linking.getInitialURL();
    return url;
  } catch (error) {
    console.error("Error getting initial URL:", error);
    return null;
  }
};
