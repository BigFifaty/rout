import { Route, DeliveryAddress, RouteHistory } from "../types/delivery";
import { geocodeAddress } from "./geocoding-service";
import { getStoreAddress, isStoreAddressSet } from "../state/settings-store";
import { useDeliveryStore } from "../state/delivery-store";
import * as Location from "expo-location";

/**
 * Calculate Haversine distance between two coordinates in meters
 */
const calculateHaversineDistanceMeters = (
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
 * Initialize route distances by geocoding all addresses and calculating per-stop distances.
 * This function:
 * 1. Geocodes all addresses in the route
 * 2. Updates addresses with coordinates in the route
 * 3. Calculates per-stop distances (user→stop1, user→stop2, etc.) - shown in chips
 * 4. Calculates total trip distance: sum(all stop chips) + distance from last stop to store
 * 5. Stores distances in the routeDistances store
 * 
 * @param route - The route to initialize distances for
 */
export const initializeRouteDistances = async (route: Route): Promise<void> => {
  if (!route || !route.addresses || route.addresses.length === 0) {
    return;
  }

  const deliveryStore = useDeliveryStore.getState();
  const { updateAddress, setRouteDistances } = deliveryStore;

  // Get user's current location
  let userLocation: { latitude: number; longitude: number } | null = null;
  try {
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status === "granted") {
      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      userLocation = {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
      };
    }
  } catch (error) {
    console.warn("[RouteDistances] Could not get current location:", error);
  }

  if (!userLocation) {
    console.warn("[RouteDistances] Could not get user location, skipping distance initialization");
    return;
  }

  // Get store coordinates for return trip calculation (only if store address is set)
  let storeCoords: { latitude: number; longitude: number } | null = null;
  if (isStoreAddressSet()) {
    const storeAddress = getStoreAddress();
    storeCoords = await geocodeAddress(storeAddress);
    
    if (!storeCoords) {
      console.warn("[RouteDistances] Could not geocode store address, skipping return trip calculation");
    }
  }

  // Geocode all addresses and update route with coordinates
  const addressesWithCoords: Array<DeliveryAddress & { coords: { latitude: number; longitude: number } }> = [];
  
  for (const addr of route.addresses) {
    let coords: { latitude: number; longitude: number } | null = null;
    
    // Check if already has coordinates
    if (addr.latitude !== undefined && addr.longitude !== undefined) {
      coords = {
        latitude: addr.latitude,
        longitude: addr.longitude,
      };
    } else {
      // Geocode the address
      coords = await geocodeAddress(addr.address);
      if (coords) {
        // Update the address in the route with coordinates
        updateAddress(addr.id, {
          latitude: coords.latitude,
          longitude: coords.longitude,
        });
      } else {
        console.warn(`[RouteDistances] Could not geocode address: ${addr.address}`);
      }
    }
    
    // Add to array if we have coordinates
    if (coords) {
      addressesWithCoords.push({
        ...addr,
        coords,
      });
    }
  }

  // Filter to stops with valid coordinates
  const stopsWithCoords = addressesWithCoords.filter(
    (addr) => addr.coords.latitude !== undefined && addr.coords.longitude !== undefined
  );

  if (stopsWithCoords.length === 0) {
    console.warn("[RouteDistances] No stops with valid coordinates, skipping distance calculation");
    return;
  }

  // Calculate per-stop distances (from user's current location to each stop)
  const stopDistances: Record<string, number> = {};
  let totalTripMiles = 0;

  // Calculate distance from user to each stop (for chips display)
  for (const stop of stopsWithCoords) {
    const stopCoords = stop.coords;

    // Calculate distance from user's current location to this stop
    const distanceFromUserMeters = calculateHaversineDistanceMeters(
      userLocation.latitude,
      userLocation.longitude,
      stopCoords.latitude,
      stopCoords.longitude
    );
    
    // Convert meters to miles (1 meter = 0.000621371 miles)
    const distanceFromUserMiles = distanceFromUserMeters * 0.000621371;
    
    // Store distance from user to this stop (for chips display)
    stopDistances[stop.id] = distanceFromUserMiles;
    
    // Add to trip total (sum of all stop chips)
    totalTripMiles += distanceFromUserMiles;
  }

  // Add distance from last stop back to store (only if store address is set and coordinates available)
  if (isStoreAddressSet() && storeCoords && stopsWithCoords.length > 0) {
    const lastStop = stopsWithCoords[stopsWithCoords.length - 1];
    const returnDistanceMeters = calculateHaversineDistanceMeters(
      lastStop.coords.latitude,
      lastStop.coords.longitude,
      storeCoords.latitude,
      storeCoords.longitude
    );
    const returnDistanceMiles = returnDistanceMeters * 0.000621371;
    totalTripMiles += returnDistanceMiles;
  }

  // Store distances in the routeDistances store
  setRouteDistances(route.id, stopDistances, totalTripMiles);
};

/**
 * Recalculate route distances for a route in history.
 * This function:
 * 1. Re-geocodes addresses if needed (when address field changed)
 * 2. Calculates per-stop distances (user→stop1, user→stop2, etc.) - shown in chips
 * 3. Calculates total trip distance: sum(all stop chips) + distance from last stop to store
 * 4. Stores distances in the routeDistances store
 * 
 * @param route - The route from history to recalculate distances for
 */
export const recalculateRouteDistances = async (route: RouteHistory): Promise<void> => {
  if (!route || !route.addresses || route.addresses.length === 0) {
    return;
  }

  const deliveryStore = useDeliveryStore.getState();
  const { updateHistoryAddress, setRouteDistances } = deliveryStore;

  // Get user's current location
  let userLocation: { latitude: number; longitude: number } | null = null;
  try {
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status === "granted") {
      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      userLocation = {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
      };
    }
  } catch (error) {
    console.warn("[RouteDistances] Could not get current location:", error);
  }

  if (!userLocation) {
    console.warn("[RouteDistances] Could not get user location, skipping distance recalculation");
    return;
  }

  // Get store coordinates for return trip calculation (only if store address is set)
  let storeCoords: { latitude: number; longitude: number } | null = null;
  if (isStoreAddressSet()) {
    const storeAddress = getStoreAddress();
    storeCoords = await geocodeAddress(storeAddress);
    
    if (!storeCoords) {
      console.warn("[RouteDistances] Could not geocode store address, skipping return trip calculation");
    }
  }

  // Geocode all addresses (re-geocode if coordinates are missing)
  const addressesWithCoords: Array<DeliveryAddress & { coords: { latitude: number; longitude: number } }> = [];
  
  for (const addr of route.addresses) {
    let coords: { latitude: number; longitude: number } | null = null;
    
    // Check if already has coordinates
    if (addr.latitude !== undefined && addr.longitude !== undefined) {
      coords = {
        latitude: addr.latitude,
        longitude: addr.longitude,
      };
    } else {
      // Geocode the address
      coords = await geocodeAddress(addr.address);
      if (coords) {
        // Update the address in the route history with coordinates
        updateHistoryAddress(route.id, addr.id, {
          latitude: coords.latitude,
          longitude: coords.longitude,
        });
      } else {
        console.warn(`[RouteDistances] Could not geocode address: ${addr.address}`);
      }
    }
    
    // Add to array if we have coordinates
    if (coords) {
      addressesWithCoords.push({
        ...addr,
        coords,
      });
    }
  }

  // Filter to stops with valid coordinates
  const stopsWithCoords = addressesWithCoords.filter(
    (addr) => addr.coords.latitude !== undefined && addr.coords.longitude !== undefined
  );

  if (stopsWithCoords.length === 0) {
    console.warn("[RouteDistances] No stops with valid coordinates, skipping distance calculation");
    return;
  }

  // Calculate per-stop distances (from user's current location to each stop)
  const stopDistances: Record<string, number> = {};
  let totalTripMiles = 0;

  // Calculate distance from user to each stop (for chips display)
  for (const stop of stopsWithCoords) {
    const stopCoords = stop.coords;

    // Calculate distance from user's current location to this stop
    const distanceFromUserMeters = calculateHaversineDistanceMeters(
      userLocation.latitude,
      userLocation.longitude,
      stopCoords.latitude,
      stopCoords.longitude
    );
    
    // Convert meters to miles (1 meter = 0.000621371 miles)
    const distanceFromUserMiles = distanceFromUserMeters * 0.000621371;
    
    // Store distance from user to this stop (for chips display)
    stopDistances[stop.id] = distanceFromUserMiles;
    
    // Add to trip total (sum of all stop chips)
    totalTripMiles += distanceFromUserMiles;
  }

  // Add distance from last stop back to store (only if store address is set and coordinates available)
  if (isStoreAddressSet() && storeCoords && stopsWithCoords.length > 0) {
    const lastStop = stopsWithCoords[stopsWithCoords.length - 1];
    const returnDistanceMeters = calculateHaversineDistanceMeters(
      lastStop.coords.latitude,
      lastStop.coords.longitude,
      storeCoords.latitude,
      storeCoords.longitude
    );
    const returnDistanceMiles = returnDistanceMeters * 0.000621371;
    totalTripMiles += returnDistanceMiles;
  }

  // Store distances in the routeDistances store
  setRouteDistances(route.id, stopDistances, totalTripMiles);
};

