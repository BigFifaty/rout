import { GeofenceStop, getCurrentStop } from "./geofence-service";
import { useMileageStore } from "../state/mileage-store";
import { useSettingsStore, isProActive } from "../state/settings-store";

// Constants
const PRE_ALERT_DISTANCE_METERS = 150; // Distance before arrival radius to trigger
const ARRIVAL_RADIUS_HOUSE = 80; // 80 meters for houses
const ARRIVAL_RADIUS_APARTMENT = 140; // 140 meters for apartments

// Track which stops have already triggered pre-alert
const triggeredStopIds = new Set<string>();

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
 * Determine if a stop is an apartment based on unit/apt/suite number
 */
const isApartment = (stop: GeofenceStop): boolean => {
  // Check if apartmentNumber exists and is not empty
  if (stop.apartmentNumber && stop.apartmentNumber.trim().length > 0) {
    return true;
  }
  
  // Check address string for apartment-related keywords
  const addressLower = stop.address.toLowerCase();
  const apartmentKeywords = ["apt", "apartment", "unit", "suite", "bldg", "building", "room"];
  return apartmentKeywords.some(keyword => addressLower.includes(keyword));
};

/**
 * Get arrival radius based on address type
 */
const getArrivalRadius = (stop: GeofenceStop): number => {
  return isApartment(stop) ? ARRIVAL_RADIUS_APARTMENT : ARRIVAL_RADIUS_HOUSE;
};

/**
 * Get distance from current location to a stop in meters
 * Returns null if current location or stop coordinates are missing
 */
const getDistanceToStopMeters = (stop: GeofenceStop): number | null => {
  const mileageStore = useMileageStore.getState();
  const currentLocation = mileageStore.getCurrentLocation();

  // Return null if current location is missing
  if (!currentLocation) {
    return null;
  }

  // Get stop coordinates (use existing or return null if missing)
  if (stop.latitude === undefined || stop.longitude === undefined) {
    return null;
  }

  // Calculate distance in meters
  const distanceMeters = calculateHaversineDistanceMeters(
    currentLocation.latitude,
    currentLocation.longitude,
    stop.latitude,
    stop.longitude
  );

  return distanceMeters;
};

/**
 * Check if pre-alert has already been triggered for a stop
 */
export const hasTriggeredPreAlert = (stopId: string): boolean => {
  return triggeredStopIds.has(stopId);
};

/**
 * Mark a stop as having triggered pre-alert
 */
export const markPreAlertTriggered = (stopId: string): void => {
  triggeredStopIds.add(stopId);
};

/**
 * Clear pre-alert state (call when route completes or resets)
 */
export const clearPreAlertState = (): void => {
  triggeredStopIds.clear();
};

/**
 * Check if pre-alert should trigger for the current stop
 * Returns the gate code if it should trigger, null otherwise
 */
export const checkAndTriggerPreAlert = (): string | null => {
  // Check Pro status
  if (!isProActive()) {
    return null;
  }

  // Check toggle setting
  const { gateCodePreAlertEnabled } = useSettingsStore.getState();
  if (!gateCodePreAlertEnabled) {
    return null;
  }

  // Get current stop
  const currentStop = getCurrentStop();
  if (!currentStop) {
    return null;
  }

  // Check if stop has gate code
  if (!currentStop.gateCode || currentStop.gateCode.trim().length === 0) {
    return null;
  }

  // Check if already triggered
  if (hasTriggeredPreAlert(currentStop.id)) {
    return null;
  }

  // Get distance to stop
  const distanceMeters = getDistanceToStopMeters(currentStop);
  if (distanceMeters === null) {
    return null;
  }

  // Get arrival radius
  const arrivalRadius = getArrivalRadius(currentStop);

  // Calculate threshold (arrival radius + pre-alert distance)
  const threshold = arrivalRadius + PRE_ALERT_DISTANCE_METERS;

  // Check if within pre-alert range (between threshold and arrival radius)
  // Don't trigger if already within arrival radius
  if (distanceMeters <= threshold && distanceMeters > arrivalRadius) {
    // Mark as triggered
    markPreAlertTriggered(currentStop.id);
    return currentStop.gateCode;
  }

  return null;
};
