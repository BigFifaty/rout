import { DeliveryAddress } from "../types/delivery";
import { calculateRouteETAMinutes } from "./route-eta";

/**
 * Calculate ETA for a route using distance-based calculation
 * Route: store → all stops in order → return to store
 * Uses Haversine distance and average speed to estimate travel time
 *
 * Returns estimated duration in milliseconds (for backward compatibility)
 */
export const calculateRouteETA = async (
  addresses: DeliveryAddress[]
): Promise<number | null> => {
  try {
    if (addresses.length === 0) {
      return null;
    }

    // Use the new route-eta utility to calculate ETA in minutes
    const etaMinutes = await calculateRouteETAMinutes(addresses);
    
    if (etaMinutes === null) {
      return null;
    }

    // Convert minutes to milliseconds for backward compatibility
    return etaMinutes * 60 * 1000;
  } catch (error) {
    console.error("Error calculating route ETA:", error);
    return null;
  }
};

/**
 * Format duration in milliseconds to a human-readable string
 * Examples: "15m", "1h 20m", "2h"
 */
export const formatEstimatedDuration = (durationMs: number | undefined): string => {
  if (!durationMs) return "—";

  const totalMinutes = Math.round(durationMs / (1000 * 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) {
    return `${minutes}m`;
  } else if (minutes === 0) {
    return `${hours}h`;
  } else {
    return `${hours}h ${minutes}m`;
  }
};

/**
 * Calculate ETA and return formatted string
 */
export const getFormattedRouteETA = async (
  addresses: DeliveryAddress[]
): Promise<string> => {
  const etaMs = await calculateRouteETA(addresses);
  return formatEstimatedDuration(etaMs || undefined);
};
