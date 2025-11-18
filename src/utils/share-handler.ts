import * as FileSystem from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { Platform } from "react-native";

export interface SharedImage {
  uri: string;
  width?: number;
  height?: number;
  mimeType?: string;
}

/**
 * Store shared images temporarily to be processed by HomeScreen
 */
let pendingSharedImages: SharedImage[] | null = null;

/**
 * Set pending shared images from Share Sheet
 */
export const setPendingSharedImages = (images: SharedImage[] | null) => {
  pendingSharedImages = images;
};

/**
 * Get and clear pending shared images
 */
export const getPendingSharedImages = (): SharedImage[] | null => {
  const images = pendingSharedImages;
  pendingSharedImages = null;
  return images;
};

/**
 * Convert shared image URIs to ImagePickerAsset format
 * This handles both Android content:// URIs and iOS file:// URIs
 */
export const convertSharedImageToAsset = async (
  sharedImage: SharedImage
): Promise<ImagePicker.ImagePickerAsset> => {
  try {
    let fileUri = sharedImage.uri;
    
    // Verify file exists
    const fileInfo = await FileSystem.getInfoAsync(fileUri);
    if (!fileInfo.exists) {
      throw new Error("Shared image file does not exist");
    }

    // For Android content:// URIs, we may need to copy to cache
    if (Platform.OS === "android" && fileUri.startsWith("content://")) {
      // Copy to cache directory for easier access
      const filename = `shared_${Date.now()}.jpg`;
      const destUri = `${FileSystem.cacheDirectory}${filename}`;
      
      try {
        await FileSystem.copyAsync({
          from: fileUri,
          to: destUri,
        });
        fileUri = destUri;
      } catch (copyError) {
        console.warn("Could not copy shared image to cache, using original URI:", copyError);
        // Continue with original URI
      }
    }

    // Get image dimensions using ImageManipulator
    let width = sharedImage.width || 0;
    let height = sharedImage.height || 0;
    
    try {
      const manipulatorResult = await ImageManipulator.manipulateAsync(
        fileUri,
        [], // No manipulation, just get info
        { format: ImageManipulator.SaveFormat.JPEG }
      );
      width = manipulatorResult.width;
      height = manipulatorResult.height;
    } catch (dimError) {
      console.warn("Could not get image dimensions:", dimError);
      // Use provided dimensions or defaults
    }

    return {
      uri: fileUri,
      width,
      height,
      mimeType: sharedImage.mimeType || "image/jpeg",
      fileName: fileUri.split("/").pop() || `shared_${Date.now()}.jpg`,
      fileSize: fileInfo.size || 0,
      type: "image",
      assetId: undefined,
      duration: undefined,
      exif: undefined,
      base64: undefined,
    };
  } catch (error) {
    console.error("Error converting shared image to asset:", error);
    throw error;
  }
};

/**
 * Process multiple shared images and convert them to assets
 */
export const convertSharedImagesToAssets = async (
  sharedImages: SharedImage[]
): Promise<ImagePicker.ImagePickerAsset[]> => {
  const assets = await Promise.all(
    sharedImages.map((img) => convertSharedImageToAsset(img))
  );
  return assets;
};

