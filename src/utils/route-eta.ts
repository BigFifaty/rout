import * as Location from "expo-location";
import { DeliveryAddress } from "../types/delivery";
import { geocodeAddress } from "./geocoding-service";
import { getStoreAddress, isStoreAddressSet } from "../state/settings-store";

// Cached store coordinates (geocoded once, using geocoding service)
// Cache key is the store address, so it updates when store address changes
let storeCoordinatesCache: { address: string; coords: { latitude: number; longitude: number } } | null = null;

// Calibrated constants for ETA calculation (tuned to match Google Maps)
const AVERAGE_SPEED_MPH = 28.0; // Average speed in miles per hour (adjusted for city driving)
const AVERAGE_SPEED_MPS = (AVERAGE_SPEED_MPH * 1609.34) / 3600; // Convert to meters per second
const PER_STOP_BUFFER_MINUTES = 1.5; // Buffer per stop for delivery time (walking, waiting, etc.)
const ROUTING_MULTIPLIER = 1.25; // Multiplier to account for roads not being straight (Haversine vs actual routing)

/**
 * Geocode the store address and cache the coordinates
 * Returns null if store address is not set by user
 */
const getStoreCoordinates = async (): Promise<{ latitude: number; longitude: number } | null> => {
  // Only geocode if store address is actually set by user
  if (!isStoreAddressSet()) {
    return null;
  }
  
  const storeAddress = getStoreAddress();
  
  // Check cache (invalidate if store address changed)
  if (storeCoordinatesCache && storeCoordinatesCache.address === storeAddress) {
    return storeCoordinatesCache.coords;
  }

  const coords = await geocodeAddress(storeAddress);
  if (coords) {
    storeCoordinatesCache = { address: storeAddress, coords };
    return coords;
  }
  
  console.warn("[RouteETA] Could not geocode store address");
  return null;
};

/**
 * Get current location coordinates
 */
const getCurrentLocation = async (signal?: AbortSignal): Promise<{ latitude: number; longitude: number } | null> => {
  try {
    // Check for cancellation
    if (signal?.aborted) {
      return null;
    }

    // Check permissions
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status !== "granted") {
      console.warn("[RouteETA] Location permission not granted, cannot get current location");
      return null;
    }

    // Get current position
    const location = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });

    if (signal?.aborted) {
      return null;
    }

    return {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
    };
  } catch (error) {
    console.warn("[RouteETA] Error getting current location:", error);
    return null;
  }
};

/**
 * Calculate Haversine distance between two coordinates in meters
 * Formula: a = sin²(Δφ/2) + cos φ1 ⋅ cos φ2 ⋅ sin²(Δλ/2)
 *          c = 2 ⋅ atan2( √a, √(1−a) )
 *          d = R ⋅ c
 * where φ is latitude, λ is longitude, R is earth's radius (mean radius = 6,371km)
 */
const haversineDistance = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number => {
  const R = 6371000; // Earth's radius in meters
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c; // Distance in meters
};

/**
 * Get coordinates for an address (use existing or geocode with caching/throttling)
 */
const ensureCoordinates = async (
  address: DeliveryAddress,
  signal?: AbortSignal
): Promise<{ latitude: number; longitude: number } | null> => {
  // Check for cancellation
  if (signal?.aborted) {
    return null;
  }

  // If coordinates already exist, use them
  if (address.latitude !== undefined && address.longitude !== undefined) {
    return {
      latitude: address.latitude,
      longitude: address.longitude,
    };
  }

  // Otherwise, geocode using the service (with caching and throttling)
  const coords = await geocodeAddress(address.address);
  return coords;
};

/**
 * Calculate route ETA in minutes
 * Route: store → all stops in order → return to store
 * 
 * @param addresses - Array of delivery addresses (stops)
 * @param signal - Optional AbortSignal for cancellation
 * @returns Estimated duration in minutes, or null if calculation fails
 */
export const calculateRouteETAMinutes = async (
  addresses: DeliveryAddress[],
  signal?: AbortSignal
): Promise<number | null> => {
  try {
    if (addresses.length === 0) {
      return null;
    }

    // Check for cancellation
    if (signal?.aborted) {
      return null;
    }

    // Get store address and coordinates (required for ETA calculation)
    // Route starts from store, not current location
    if (!isStoreAddressSet()) {
      console.warn("[RouteETA] Store address not set, cannot calculate ETA");
      return null;
    }

    const storeAddress = getStoreAddress().toLowerCase();
    const storeCoords = await getStoreCoordinates();
    if (!storeCoords) {
      console.warn("[RouteETA] Could not get store coordinates, cannot calculate ETA");
      return null;
    }

    // Check for cancellation after async operation
    if (signal?.aborted) {
      return null;
    }

    // Filter out store address from stops (if store address is set and present in stops)
    const customerStops = storeAddress
      ? addresses.filter(
          (addr) => {
            const addrLower = addr.address.toLowerCase();
            return !addrLower.includes(storeAddress!) &&
                   !addrLower.includes("dominoes") &&
                   !addrLower.includes("domino's");
          }
        )
      : addresses; // If no store address set, use all addresses

    if (customerStops.length === 0) {
      // No customer stops, just return to store (shouldn't happen in practice)
      return null;
    }

    // Ensure all stops have coordinates (with cancellation support)
    const stopCoordinates: Array<{ latitude: number; longitude: number }> = [];
    for (const stop of customerStops) {
      // Check for cancellation before each geocode
      if (signal?.aborted) {
        return null;
      }

      const coords = await ensureCoordinates(stop, signal);
      if (!coords) {
        // Missing coordinates - return null gracefully (don't log warning for cancelled)
        if (!signal?.aborted) {
          console.warn(`[RouteETA] Missing coordinates for stop: ${stop.address}`);
        }
        return null;
      }
      stopCoordinates.push(coords);
    }

    // Check for cancellation after geocoding
    if (signal?.aborted) {
      return null;
    }

    let totalDistanceMeters = 0;

    // Leg 1: Store → First stop
    totalDistanceMeters += haversineDistance(
      storeCoords.latitude,
      storeCoords.longitude,
      stopCoordinates[0].latitude,
      stopCoordinates[0].longitude
    );

    // Legs 2-N: Between stops
    for (let i = 0; i < stopCoordinates.length - 1; i++) {
      totalDistanceMeters += haversineDistance(
        stopCoordinates[i].latitude,
        stopCoordinates[i].longitude,
        stopCoordinates[i + 1].latitude,
        stopCoordinates[i + 1].longitude
      );
    }

    // Final leg: Last stop → Store (always included since store is required)
    totalDistanceMeters += haversineDistance(
      stopCoordinates[stopCoordinates.length - 1].latitude,
      stopCoordinates[stopCoordinates.length - 1].longitude,
      storeCoords.latitude,
      storeCoords.longitude
    );

    // Apply routing multiplier to account for roads not being straight (Haversine vs actual routing)
    // Google Maps uses actual road routing which is typically 20-30% longer than straight-line distance
    const adjustedDistanceMeters = totalDistanceMeters * ROUTING_MULTIPLIER;

    // Convert distance to time (distance in meters / speed in m/s = time in seconds)
    const driveTimeSeconds = adjustedDistanceMeters / AVERAGE_SPEED_MPS;
    const driveTimeMinutes = driveTimeSeconds / 60;

    // Add per-stop buffer for delivery time (walking to door, waiting, etc.)
    const stopBufferMinutes = customerStops.length * PER_STOP_BUFFER_MINUTES;

    // Add 5-minute offset for driver walk/delivery time and traffic compensation
    const TRAFFIC_WALK_OFFSET_MINUTES = 5.0;

    // Total time in minutes: drive time (with routing multiplier) + stop buffer + traffic/walk offset
    const totalMinutes = Math.round(driveTimeMinutes + stopBufferMinutes + TRAFFIC_WALK_OFFSET_MINUTES);

    return totalMinutes;
  } catch (error) {
    // Don't log errors if cancelled
    if (signal?.aborted) {
      return null;
    }
    console.warn("[RouteETA] Error calculating route ETA:", error);
    return null;
  }
};

