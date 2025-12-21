import * as FileSystem from "expo-file-system";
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
        });
      } catch (error) {
        console.error(`[PhotoCleanup] Error checking photo ${route.imageUri}:`, error);
        photos.push({
          uri: route.imageUri,
          routeId: route.id,
          routeName: route.name,
          exists: false,
          timestamp: route.completedAt || route.createdAt,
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
 * Delete a photo file and remove its reference from the route/vault entry
 * This is safe - it only removes the photo file and clears the reference
 * Route/vault entry data remains intact
 */
export const deletePhoto = async (photoUri: string): Promise<boolean> => {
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

  let deleted = 0;
  let failed = 0;

  // Delete each photo
  for (const photo of photosToDelete) {
    const success = await deletePhoto(photo.uri);
    if (success) {
      deleted++;
    } else {
      failed++;
    }
  }

  return { deleted, failed };
};
