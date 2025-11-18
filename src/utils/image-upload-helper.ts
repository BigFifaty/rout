import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as ImageManipulator from "expo-image-manipulator";
import { ImagePickerAsset } from "expo-image-picker";
import { Platform } from "react-native";
import { useDebugStore } from "../state/debug-store";

export type UploadMode = "base64";

// Current implementation uses base64 for OpenAI Vision API
export const UPLOAD_MODE: UploadMode = "base64";

export interface NormalizedImagePayload {
  base64DataUrl: string;
}

/**
 * Downscales an image if needed to prevent 413 errors
 * @param uri - The image URI
 * @param width - Original width
 * @param height - Original height
 * @returns Downscaled image URI and metadata
 */
async function downscaleImageIfNeeded(
  uri: string,
  width: number,
  height: number
): Promise<{ uri: string; width: number; height: number }> {
  // Only downscale on iOS where screenshots can be very large
  if (Platform.OS !== "ios") {
    return { uri, width, height };
  }

  // Try first with 1400px max width
  let maxWidth = 1400;
  let compress = 0.7;

  let result = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: maxWidth } }],
    { compress, format: ImageManipulator.SaveFormat.JPEG }
  );

  // Check if result is still too large (>1.5MB)
  const base64 = await FileSystem.readAsStringAsync(result.uri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const sizeInBytes = base64.length * 0.75; // Approximate size

  if (sizeInBytes > 1.5 * 1024 * 1024) {
    // Retry with more aggressive compression
    maxWidth = 1080;
    compress = 0.6;

    result = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: maxWidth } }],
      { compress, format: ImageManipulator.SaveFormat.JPEG }
    );
  }

  return { uri: result.uri, width: result.width, height: result.height };
}

/**
 * Normalizes a picked image for upload, handling iOS ph:// URIs correctly
 * and downscaling large images to prevent 413 errors
 * @param asset - The asset from ImagePicker
 * @returns A payload ready to send to the API
 */
export async function normalizePickedImageForUpload(
  asset: ImagePickerAsset
): Promise<NormalizedImagePayload> {
  try {
    let fileUri = asset.uri;
    let width = asset.width;
    let height = asset.height;

    // Handle iOS ph:// URIs
    if (fileUri.startsWith("ph://")) {
      // Request media library permissions if not already granted
      const { status } = await MediaLibrary.getPermissionsAsync();
      if (status !== "granted") {
        const { status: newStatus } =
          await MediaLibrary.requestPermissionsAsync();
        if (newStatus !== "granted") {
          throw new Error(
            "Media library permission required to process iOS photos"
          );
        }
      }

      // Try to get the asset info from MediaLibrary
      try {
        // Extract asset ID from ph:// URI
        const assetId = fileUri.replace("ph://", "").split("/")[0];
        const assetInfo = await MediaLibrary.getAssetInfoAsync(assetId);

        if (assetInfo && assetInfo.localUri) {
          fileUri = assetInfo.localUri;
        } else {
          // If localUri is not available, copy to cache directory
          const filename = `temp_${Date.now()}.jpg`;
          const destUri = `${FileSystem.cacheDirectory}${filename}`;
          await FileSystem.copyAsync({
            from: fileUri,
            to: destUri,
          });
          fileUri = destUri;
        }
      } catch (mediaLibError) {
        console.error("MediaLibrary error, attempting cache copy:", mediaLibError);
        // Fallback: try to copy to cache
        const filename = `temp_${Date.now()}.jpg`;
        const destUri = `${FileSystem.cacheDirectory}${filename}`;
        await FileSystem.copyAsync({
          from: fileUri,
          to: destUri,
        });
        fileUri = destUri;
      }
    }

    // Downscale if needed (especially for iOS screenshots)
    const downscaled = await downscaleImageIfNeeded(fileUri, width, height);
    fileUri = downscaled.uri;
    width = downscaled.width;
    height = downscaled.height;

    // Read as base64 for OpenAI Vision API
    const base64String = await FileSystem.readAsStringAsync(fileUri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    const bytesBase64 = base64String.length * 0.75; // Approximate byte size

    // Log to debug store
    useDebugStore.getState().setLastUploadBytes(bytesBase64);

    const mimeType = asset.mimeType || "image/jpeg";
    const base64DataUrl = `data:${mimeType};base64,${base64String}`;

    return { base64DataUrl };
  } catch (error) {
    console.error("Error normalizing image:", error);
    const errorMessage = error instanceof Error ? String(error.message || "Unknown error") : String(error || "Unknown error");
    throw new Error(`Failed to process image: ${errorMessage}`);
  }
}
