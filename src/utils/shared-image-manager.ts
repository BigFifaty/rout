//
//  shared-image-manager.ts
//  Utility to access images saved in App Group shared container (iOS Share Extension)
//

import { NativeModules, Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";

interface SharedImageManagerInterface {
  getSharedImagePath(imageId: string): Promise<string>;
  deleteSharedImage(imageId: string): Promise<boolean>;
}

const { SharedImageManager } = NativeModules;

export const SharedImageManagerNative: SharedImageManagerInterface | null =
  Platform.OS === "ios" && SharedImageManager ? SharedImageManager : null;

/**
 * Load an image from the shared container and convert it to an ImagePicker asset
 */
export const loadSharedImage = async (imageId: string): Promise<ImagePicker.ImagePickerAsset | null> => {
  if (Platform.OS !== "ios" || !SharedImageManagerNative) {
    console.error("[SharedImage] Shared image manager not available");
    return null;
  }

  try {
    // Get the file path from the native module
    const imagePath = await SharedImageManagerNative.getSharedImagePath(imageId);
    
    if (!imagePath) {
      console.error("[SharedImage] Failed to get image path for ID:", imageId);
      return null;
    }

    // Convert file path to file:// URI
    const imageUri = `file://${imagePath}`;

    // Get file info
    const fileInfo = await FileSystem.getInfoAsync(imageUri);
    if (!fileInfo.exists) {
      console.error("[SharedImage] Image file does not exist at path:", imagePath);
      return null;
    }

    // Create an ImagePicker asset-like object
    // We need to read the image to get dimensions
    const asset: ImagePicker.ImagePickerAsset = {
      uri: imageUri,
      width: 0, // Will be set after loading
      height: 0, // Will be set after loading
      type: "image",
      assetId: imageId,
      fileName: `${imageId}.jpg`,
      fileSize: fileInfo.size || 0,
      mimeType: "image/jpeg",
      duration: 0,
      exif: null,
      base64: undefined,
    };

    // Load image to get dimensions
    return new Promise((resolve) => {
      const Image = require("react-native").Image;
      Image.getSize(
        imageUri,
        (width: number, height: number) => {
          asset.width = width;
          asset.height = height;
          resolve(asset);
        },
        (error: Error) => {
          console.error("[SharedImage] Failed to get image dimensions:", error);
          // Return asset anyway with default dimensions
          asset.width = 1000;
          asset.height = 1000;
          resolve(asset);
        }
      );
    });
  } catch (error) {
    console.error("[SharedImage] Error loading shared image:", error);
    return null;
  }
};

/**
 * Delete a shared image from the container
 */
export const deleteSharedImage = async (imageId: string): Promise<boolean> => {
  if (Platform.OS !== "ios" || !SharedImageManagerNative) {
    return false;
  }

  try {
    await SharedImageManagerNative.deleteSharedImage(imageId);
    return true;
  } catch (error) {
    console.error("[SharedImage] Error deleting shared image:", error);
    return false;
  }
};

