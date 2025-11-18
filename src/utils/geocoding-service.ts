import * as Location from "expo-location";
import AsyncStorage from "@react-native-async-storage/async-storage";

interface CachedCoordinates {
  latitude: number;
  longitude: number;
  timestamp: number; // Cache timestamp for potential expiration
}

// In-memory cache: address -> coordinates
const memoryCache = new Map<string, CachedCoordinates>();

// Throttling: track last geocode time and queue
let lastGeocodeTime = 0;
const GEOCODE_THROTTLE_MS = 600; // ~1.67 geocodes per second (slightly under 2/sec for safety)
const GEOCODE_QUEUE: Array<{
  address: string;
  resolve: (coords: CachedCoordinates | null) => void;
  reject: (error: Error) => void;
}> = [];
let isProcessingQueue = false;

// AsyncStorage key prefix
const CACHE_KEY_PREFIX = "rout-geocode-cache:";

/**
 * Load geocoding cache from AsyncStorage on startup
 */
export const loadGeocodingCache = async (): Promise<void> => {
  try {
    // Load all cache entries (we'll use getAllKeys + multiGet for efficiency)
    // For now, we'll load on-demand when needed
    // This avoids loading potentially hundreds of entries at startup
  } catch (error) {
    console.warn("[GeocodingService] Error loading cache:", error);
  }
};

/**
 * Save coordinates to cache (memory + AsyncStorage)
 */
const saveToCache = async (
  address: string,
  coordinates: { latitude: number; longitude: number }
): Promise<void> => {
  const normalizedAddress = address.toLowerCase().trim();
  const cached: CachedCoordinates = {
    ...coordinates,
    timestamp: Date.now(),
  };

  // Save to memory cache
  memoryCache.set(normalizedAddress, cached);

  // Save to AsyncStorage (async, don't await)
  try {
    await AsyncStorage.setItem(
      `${CACHE_KEY_PREFIX}${normalizedAddress}`,
      JSON.stringify(cached)
    );
  } catch (error) {
    // Non-critical: memory cache will still work
    console.warn("[GeocodingService] Error saving to AsyncStorage:", error);
  }
};

/**
 * Get coordinates from cache (memory first, then AsyncStorage)
 */
const getFromCache = async (
  address: string
): Promise<CachedCoordinates | null> => {
  const normalizedAddress = address.toLowerCase().trim();

  // Check memory cache first
  const memoryCached = memoryCache.get(normalizedAddress);
  if (memoryCached) {
    return memoryCached;
  }

  // Check AsyncStorage
  try {
    const cachedStr = await AsyncStorage.getItem(
      `${CACHE_KEY_PREFIX}${normalizedAddress}`
    );
    if (cachedStr) {
      const cached: CachedCoordinates = JSON.parse(cachedStr);
      // Also populate memory cache for faster future access
      memoryCache.set(normalizedAddress, cached);
      return cached;
    }
  } catch (error) {
    console.warn("[GeocodingService] Error reading from AsyncStorage:", error);
  }

  return null;
};

/**
 * Process geocoding queue with throttling
 */
const processGeocodeQueue = async (): Promise<void> => {
  if (isProcessingQueue || GEOCODE_QUEUE.length === 0) {
    return;
  }

  isProcessingQueue = true;

  while (GEOCODE_QUEUE.length > 0) {
    const item = GEOCODE_QUEUE.shift()!;
    const { address, resolve, reject } = item;

    // Check cache first (might have been cached by another request)
    const cached = await getFromCache(address);
    if (cached) {
      resolve(cached);
      continue;
    }

    // Throttle: wait if needed
    const now = Date.now();
    const timeSinceLastGeocode = now - lastGeocodeTime;
    if (timeSinceLastGeocode < GEOCODE_THROTTLE_MS) {
      const waitTime = GEOCODE_THROTTLE_MS - timeSinceLastGeocode;
      await new Promise((resolve) => setTimeout(resolve, waitTime));
    }

    // Geocode the address
    try {
      lastGeocodeTime = Date.now();
      const results = await Location.geocodeAsync(address);

      if (results && results.length > 0) {
        const coords: CachedCoordinates = {
          latitude: results[0].latitude,
          longitude: results[0].longitude,
          timestamp: Date.now(),
        };

        // Save to cache
        await saveToCache(address, coords);
        resolve(coords);
      } else {
        // No results - don't cache failures
        resolve(null);
      }
    } catch (error) {
      // Handle rate limit errors gracefully
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      if (errorMessage.toLowerCase().includes("rate limit")) {
        console.warn(
          `[GeocodingService] Rate limit exceeded for "${address}". Will retry later.`
        );
        // Re-queue with delay
        setTimeout(() => {
          GEOCODE_QUEUE.push(item);
          processGeocodeQueue();
        }, 5000); // Wait 5 seconds before retry
      } else {
        console.warn(
          `[GeocodingService] Error geocoding "${address}":`,
          errorMessage
        );
        resolve(null); // Graceful fallback
      }
    }
  }

  isProcessingQueue = false;
};

/**
 * Geocode an address with caching and throttling
 * Returns coordinates if available, null if geocoding fails
 */
export const geocodeAddress = async (
  address: string
): Promise<{ latitude: number; longitude: number } | null> => {
  if (!address || !address.trim()) {
    return null;
  }

  const normalizedAddress = address.toLowerCase().trim();

  // Check cache first
  const cached = await getFromCache(normalizedAddress);
  if (cached) {
    return {
      latitude: cached.latitude,
      longitude: cached.longitude,
    };
  }

  // Queue for geocoding with throttling
  return new Promise((resolve, reject) => {
    GEOCODE_QUEUE.push({
      address: normalizedAddress,
      resolve: (coords) => {
        if (coords) {
          resolve({
            latitude: coords.latitude,
            longitude: coords.longitude,
          });
        } else {
          resolve(null);
        }
      },
      reject,
    });

    // Start processing queue if not already running
    processGeocodeQueue();
  });
};

/**
 * Clear geocoding cache (useful for testing or if cache gets corrupted)
 */
export const clearGeocodingCache = async (): Promise<void> => {
  memoryCache.clear();
  try {
    const keys = await AsyncStorage.getAllKeys();
    const cacheKeys = keys.filter((key) => key.startsWith(CACHE_KEY_PREFIX));
    if (cacheKeys.length > 0) {
      await AsyncStorage.multiRemove(cacheKeys);
    }
  } catch (error) {
    console.warn("[GeocodingService] Error clearing cache:", error);
  }
};

/**
 * Cancel all pending geocoding requests
 */
export const cancelPendingGeocoding = (): void => {
  GEOCODE_QUEUE.length = 0;
};

