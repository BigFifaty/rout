import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import { Platform } from "react-native";
import { useDeliveryStore } from "../state/delivery-store";
import { useVaultStore } from "../state/vault-store";

export interface PhotoInfo {
  uri: string;
  routeId?: string; // Route that references this photo
  vaultEntryId?: string; // Vault entry that references this photo
  exists: boolean;
  size?: number;
  routeName?: string;
  vaultEntryName?: string;
  timestamp: number; // Timestamp for sorting (route completedAt/createdAt or vault createdAt)
  photoSource?: 'screenshot' | 'camera'; // Source of the photo
  photoAssetIdentifier?: string; // PHAsset.localIdentifier for screenshots
}

/**
 * Get all photos referenced in routes and vault entries
 */
export const getAllReferencedPhotos = async (): Promise<PhotoInfo[]> => {
  const deliveryStore = useDeliveryStore.getState();
  const vaultStore = useVaultStore.getState();
  const photos: PhotoInfo[] = [];

  // Collect photos from routes
  for (const route of deliveryStore.routeHistory) {
    if (route.imageUri) {
      try {
        const fileInfo = await FileSystem.getInfoAsync(route.imageUri);
        photos.push({
          uri: route.imageUri,
          routeId: route.id,
          routeName: route.name,
          exists: fileInfo.exists,
          size: fileInfo.exists ? fileInfo.size : undefined,
          timestamp: route.completedAt || route.createdAt,
          photoSource: route.photoSource,
          photoAssetIdentifier: route.photoAssetIdentifier,
        });
      } catch (error) {
        console.error(`[PhotoCleanup] Error checking photo ${route.imageUri}:`, error);
        photos.push({
          uri: route.imageUri,
          routeId: route.id,
          routeName: route.name,
          exists: false,
          timestamp: route.completedAt || route.createdAt,
          photoSource: route.photoSource,
          photoAssetIdentifier: route.photoAssetIdentifier,
        });
      }
    }
  }

  // Collect photos from vault entries
  for (const entry of vaultStore.entries) {
    if (entry.photoUri) {
      try {
        const fileInfo = await FileSystem.getInfoAsync(entry.photoUri);
        photos.push({
          uri: entry.photoUri,
          vaultEntryId: entry.id,
          vaultEntryName: entry.name,
          exists: fileInfo.exists,
          size: fileInfo.exists ? fileInfo.size : undefined,
          timestamp: entry.createdAt,
        });
      } catch (error) {
        console.error(`[PhotoCleanup] Error checking vault photo ${entry.photoUri}:`, error);
        photos.push({
          uri: entry.photoUri,
          vaultEntryId: entry.id,
          vaultEntryName: entry.name,
          exists: false,
          timestamp: entry.createdAt,
        });
      }
    }
  }

  // Sort by timestamp descending (most recent first)
  return photos.sort((a, b) => b.timestamp - a.timestamp);
};

/**
 * Get total storage used by photos
 */
export const getPhotoStorageInfo = async (): Promise<{
  totalPhotos: number;
  totalSize: number;
  existingPhotos: number;
  missingPhotos: number;
}> => {
  const photos = await getAllReferencedPhotos();
  let totalSize = 0;
  let existingPhotos = 0;
  let missingPhotos = 0;

  for (const photo of photos) {
    if (photo.exists) {
      existingPhotos++;
      totalSize += photo.size || 0;
    } else {
      missingPhotos++;
    }
  }

  return {
    totalPhotos: photos.length,
    totalSize,
    existingPhotos,
    missingPhotos,
  };
};

/**
 * Delete internal photo file and remove its reference from the route/vault entry
 * This does NOT interact with the Photos library - use deletePhoto for that
 * Camera-captured photos should only use this function
 */
export const deleteInternalPhotoFile = async (photoUri: string): Promise<boolean> => {
  try {
    // Check if file exists before attempting deletion
    const fileInfo = await FileSystem.getInfoAsync(photoUri);
    if (!fileInfo.exists) {
      console.log(`[PhotoCleanup] Photo already deleted: ${photoUri}`);
      // Still clear the reference even if file doesn't exist
    } else {
      // Delete the file
      await FileSystem.deleteAsync(photoUri, { idempotent: true });
      console.log(`[PhotoCleanup] Deleted photo file: ${photoUri}`);
    }

    // Remove reference from route using Zustand set
    const deliveryStore = useDeliveryStore.getState();
    const route = deliveryStore.routeHistory.find((r) => r.imageUri === photoUri);
    if (route) {
      useDeliveryStore.setState((state) => ({
        routeHistory: state.routeHistory.map((r) =>
          r.id === route.id ? { ...r, imageUri: undefined } : r
        ),
      }));
      console.log(`[PhotoCleanup] Cleared imageUri from route: ${route.id}`);
    }

    // Remove reference from vault entry using Zustand set
    const vaultStore = useVaultStore.getState();
    const vaultEntry = vaultStore.entries.find((e) => e.photoUri === photoUri);
    if (vaultEntry) {
      useVaultStore.setState((state) => ({
        entries: state.entries.map((e) =>
          e.id === vaultEntry.id ? { ...e, photoUri: undefined } : e
        ),
      }));
      console.log(`[PhotoCleanup] Cleared photoUri from vault entry: ${vaultEntry.id}`);
    }

    return true;
  } catch (error) {
    console.error(`[PhotoCleanup] Error deleting internal photo file ${photoUri}:`, error);
    return false;
  }
};

/**
 * Delete a photo file and remove its reference from the route/vault entry
 * For screenshots, also deletes the Photos library asset if permission is granted
 * This is safe - it only removes the photo file and clears the reference
 * Route/vault entry data remains intact
 * Camera-captured photos never interact with the Photos library
 */
export const deletePhoto = async (photoUri: string, photoInfo?: PhotoInfo): Promise<boolean> => {
  try {
    // Get photo info if not provided
    let info = photoInfo;
    if (!info) {
      const deliveryStore = useDeliveryStore.getState();
      const route = deliveryStore.routeHistory.find((r) => r.imageUri === photoUri);
      if (route) {
        info = {
          uri: photoUri,
          routeId: route.id,
          photoSource: route.photoSource,
          photoAssetIdentifier: route.photoAssetIdentifier,
          exists: false,
          timestamp: route.completedAt || route.createdAt,
        };
      }
    }

    // Delete Photos library asset for screenshots (iOS only, requires permission)
    // Camera-captured photos must never interact with the Photos library
    if (info?.photoSource === 'screenshot' && info.photoAssetIdentifier && Platform.OS === 'ios') {
      try {
        const { status } = await MediaLibrary.getPermissionsAsync();
        if (status === 'granted') {
          // Verify asset exists by getting its info
          try {
            const assetInfo = await MediaLibrary.getAssetInfoAsync(info.photoAssetIdentifier);
            if (assetInfo) {
              // Get the full asset object for deletion
              // MediaLibrary.deleteAssetsAsync requires Asset objects, not just IDs
              const assets = await MediaLibrary.getAssetsAsync({
                first: 1000, // Get enough assets to find ours
                mediaType: MediaLibrary.MediaType.photo,
                sortBy: MediaLibrary.SortBy.creationTime,
              });
              
              // Find the asset with matching ID
              const assetToDelete = assets.assets.find(a => a.id === info.photoAssetIdentifier);
              if (assetToDelete) {
                await MediaLibrary.deleteAssetsAsync([assetToDelete]);
                console.log(`[PhotoCleanup] Deleted Photos library asset: ${info.photoAssetIdentifier}`);
              } else {
                console.log(`[PhotoCleanup] Photos library asset not found in recent assets: ${info.photoAssetIdentifier}`);
              }
            }
          } catch (assetError) {
            // Asset might not exist anymore, which is fine
            console.log(`[PhotoCleanup] Photos library asset not found or already deleted: ${info.photoAssetIdentifier}`);
          }
        } else {
          console.log(`[PhotoCleanup] Photos library permission not granted, skipping asset deletion`);
        }
      } catch (photosError) {
        console.warn(`[PhotoCleanup] Error deleting Photos library asset:`, photosError);
        // Continue with internal file deletion even if Photos library deletion fails
      }
    }

    // Delete internal file and clear references
    return await deleteInternalPhotoFile(photoUri);
  } catch (error) {
    console.error(`[PhotoCleanup] Error deleting photo ${photoUri}:`, error);
    return false;
  }
};

/**
 * Format file size in human-readable format
 */
export const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
};

export type PhotoCleanupTimeRange = "24h" | "3d" | "7d" | "all";

/**
 * Get timestamp cutoff for time range
 */
const getTimeRangeCutoff = (range: PhotoCleanupTimeRange): number | null => {
  const now = Date.now();
  switch (range) {
    case "24h":
      return now - 24 * 60 * 60 * 1000;
    case "3d":
      return now - 3 * 24 * 60 * 60 * 1000;
    case "7d":
      return now - 7 * 24 * 60 * 60 * 1000;
    case "all":
      return null; // No cutoff, delete all
    default:
      return null;
  }
};

/**
 * Bulk delete photos within a time range
 * Batch-deletes gallery screenshots in a single PHPhotoLibrary change request
 * Camera-captured photos remain internal-only and never interact with the photo library
 * Returns the number of photos deleted
 */
export const bulkDeletePhotos = async (timeRange: PhotoCleanupTimeRange): Promise<{
  deleted: number;
  failed: number;
}> => {
  const cutoff = getTimeRangeCutoff(timeRange);
  const photos = await getAllReferencedPhotos();
  
  // Filter photos by time range
  const photosToDelete = cutoff === null 
    ? photos 
    : photos.filter((photo) => photo.timestamp >= cutoff);

  // Separate screenshots (need Photos library deletion) from camera photos (internal only)
  const screenshotsToDelete = photosToDelete.filter(
    (photo) => photo.photoSource === 'screenshot' && photo.photoAssetIdentifier && Platform.OS === 'ios'
  );
  const cameraPhotosToDelete = photosToDelete.filter(
    (photo) => photo.photoSource !== 'screenshot' || !photo.photoAssetIdentifier || Platform.OS !== 'ios'
  );

  // Batch delete all screenshot assets from Photos library in a single request
  if (screenshotsToDelete.length > 0) {
    try {
      const { status } = await MediaLibrary.getPermissionsAsync();
      if (status === 'granted') {
        // Collect all screenshot asset identifiers
        const screenshotIdentifiers = screenshotsToDelete
          .map((photo) => photo.photoAssetIdentifier!)
          .filter((id) => id);

        if (screenshotIdentifiers.length > 0) {
          try {
            // Get all assets to find the ones we need to delete
            // We need to fetch enough assets to find all our screenshots
            const assets = await MediaLibrary.getAssetsAsync({
              first: 10000, // Get enough assets to find all screenshots
              mediaType: MediaLibrary.MediaType.photo,
              sortBy: MediaLibrary.SortBy.creationTime,
            });

            // Find all matching assets
            const assetsToDelete = assets.assets.filter((asset) =>
              screenshotIdentifiers.includes(asset.id)
            );

            if (assetsToDelete.length > 0) {
              // Batch delete all screenshot assets in a single PHPhotoLibrary change request
              // This will show a single iOS confirmation prompt instead of one per photo
              await MediaLibrary.deleteAssetsAsync(assetsToDelete);
              console.log(
                `[PhotoCleanup] Batch deleted ${assetsToDelete.length} screenshot(s) from Photos library in a single request`
              );
            } else {
              console.log(
                `[PhotoCleanup] No matching screenshot assets found in Photos library (may have been already deleted)`
              );
            }
          } catch (batchDeleteError) {
            console.warn(`[PhotoCleanup] Error batch deleting screenshot assets:`, batchDeleteError);
            // Continue with internal file deletion even if Photos library deletion fails
          }
        }
      } else {
        console.log(`[PhotoCleanup] Photos library permission not granted, skipping screenshot asset deletion`);
      }
    } catch (permissionError) {
      console.warn(`[PhotoCleanup] Error checking Photos library permission:`, permissionError);
      // Continue with internal file deletion even if permission check fails
    }
  }

  // Delete internal files and clear references for all photos (screenshots and camera photos)
  // Camera-captured photos never interact with the Photos library
  let deleted = 0;
  let failed = 0;

  for (const photo of photosToDelete) {
    const success = await deleteInternalPhotoFile(photo.uri);
    if (success) {
      deleted++;
    } else {
      failed++;
    }
  }

  return { deleted, failed };
};
