import { Platform, NativeModules } from "react-native";
import { SharedImage } from "../utils/share-handler";
import { setPendingSharedImages } from "../utils/share-handler";

interface IOSShareIntentModuleInterface {
  getSharedImages(): Promise<SharedImage[] | null>;
  clearShareIntent(): void;
}

// @ts-ignore - Native module may not exist during development
const { ShareIntentModule: IOSShareIntentModule } = NativeModules;

export const IOSShareIntentModuleNative: IOSShareIntentModuleInterface | null = 
  Platform.OS === "ios" && IOSShareIntentModule ? IOSShareIntentModule : null;

/**
 * Check for shared images from iOS Share Extension
 * This reads from the App Group UserDefaults via native module
 */
export const checkIOSSharedImages = async (): Promise<SharedImage[] | null> => {
  if (Platform.OS !== "ios") {
    return null;
  }

  try {
    // Use native module if available
    if (IOSShareIntentModuleNative) {
      const result = await IOSShareIntentModuleNative.getSharedImages();
      if (!result || result.length === 0) {
        return null;
      }

      // Convert to SharedImage format
      const images: SharedImage[] = result.map((item: any) => ({
        uri: item.uri,
        width: item.width,
        height: item.height,
        mimeType: item.mimeType || "image/jpeg",
      }));

      return images;
    }

    // Fallback: return null if native module not available
    return null;
  } catch (error) {
    console.error("Error checking iOS shared images:", error);
    return null;
  }
};

/**
 * Clear share intent after processing
 */
export const clearIOSShareIntent = () => {
  if (Platform.OS === "ios" && IOSShareIntentModuleNative) {
    IOSShareIntentModuleNative.clearShareIntent();
  }
};

/**
 * Initialize iOS share handler - call this from App.tsx
 */
export const initializeIOSShareHandler = async () => {
  if (Platform.OS !== "ios") {
    return;
  }

  try {
    const sharedImages = await checkIOSSharedImages();
    if (sharedImages && sharedImages.length > 0) {
      console.log("[Share] Received shared images from iOS Share Extension:", sharedImages.length);
      setPendingSharedImages(sharedImages);
      // Clear the share intent after processing
      clearIOSShareIntent();
    }
  } catch (error) {
    console.error("[Share] Error initializing iOS share handler:", error);
  }
};

