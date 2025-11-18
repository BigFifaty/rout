import { NativeModules, Platform } from "react-native";
import { SharedImage } from "../utils/share-handler";

interface ShareIntentModuleInterface {
  getSharedImages(): Promise<SharedImage[] | null>;
  clearShareIntent(): void;
}

// @ts-ignore - Native module may not exist during development
const { ShareIntentModule } = NativeModules;

export const ShareIntentModuleNative: ShareIntentModuleInterface | null = 
  Platform.OS === "android" && ShareIntentModule ? ShareIntentModule : null;

/**
 * Get shared images from Android share intent
 */
export const getSharedImagesFromIntent = async (): Promise<SharedImage[] | null> => {
  if (Platform.OS !== "android" || !ShareIntentModuleNative) {
    return null;
  }

  try {
    const result = await ShareIntentModuleNative.getSharedImages();
    if (!result || result.length === 0) {
      return null;
    }

    // Convert to SharedImage format
    const images: SharedImage[] = result.map((item: any) => ({
      uri: item.uri,
      width: item.width,
      height: item.height,
      mimeType: item.mimeType,
    }));

    return images;
  } catch (error) {
    console.error("Error getting shared images from intent:", error);
    return null;
  }
};

/**
 * Clear the share intent after processing
 */
export const clearShareIntent = () => {
  if (Platform.OS === "android" && ShareIntentModuleNative) {
    ShareIntentModuleNative.clearShareIntent();
  }
};

