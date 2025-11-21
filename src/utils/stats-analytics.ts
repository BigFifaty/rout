import { useTipHistoryStore } from "../state/tip-history-store";
import { useDeliveryStore } from "../state/delivery-store";
import { useMileageStore } from "../state/mileage-store";
import { DeliveryAddress, Route } from "../types/delivery";
import { geocodeAddress } from "./geocoding-service";
import { getStoreAddress } from "../state/settings-store";

// Configuration constants (easily tweakable)
export const CONFIG = {
  WEEKDAY_COMPARISON_WEEKS: 4, // Compare vs last 4 weeks
  RECORD_CHASE_THRESHOLD_MIN: 5, // $5 minimum gap
  RECORD_CHASE_THRESHOLD_MAX: 20, // $20 maximum gap
  PACE_CHECK_DELAY_MIN: 60, // 60 minutes after first order
  PACE_CHECK_DELAY_MAX: 90, // 90 minutes after first order
  BEST_HOURS_WEEKS: 4, // Analyze last 4 weeks
  STREAK_THRESHOLD_75: 3, // 3 nights over $75
  STREAK_THRESHOLD_100: 5, // 5 nights over $100
  MILESTONES: [100, 250, 500], // Delivery milestones
  WEEKLY_WRAP_DAY: 0, // Sunday (0 = Sunday)
  WEEKLY_WRAP_HOUR: 23, // 11pm Sunday night
};

/**
 * Get start of day timestamp (3am cutoff, matching tip history logic)
 */
export const getStartOfDay = (date: Date = new Date()): number => {
  const startOfDay = new Date(date);
  startOfDay.setHours(3, 0, 0, 0);
  // If current time is before 3am, use yesterday's 3am
  if (date.getHours() < 3) {
    startOfDay.setDate(startOfDay.getDate() - 1);
  }
  return startOfDay.getTime();
};

/**
 * Get weekday number (0 = Sunday, 1 = Monday, ..., 6 = Saturday)
 */
const getWeekday = (date: Date): number => {
  return date.getDay();
};

/**
 * Get weekday name
 */
const getWeekdayName = (weekday: number): string => {
  const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return names[weekday];
};

/**
 * Get total tips for a specific day
 */
const getDayTotal = (date: Date): number => {
  const tipStore = useTipHistoryStore.getState();
  const startOfDay = getStartOfDay(date);
  const endOfDay = startOfDay + 24 * 60 * 60 * 1000;
  
  const entries = tipStore.entries.filter(
    (entry) => entry.timestamp >= startOfDay && entry.timestamp < endOfDay
  );
  
  // Group by orderKey to avoid double-counting
  const uniqueOrders = new Set<string>();
  let total = 0;
  for (const entry of entries) {
    const key = entry.orderKey || `legacy-${entry.timestamp}`;
    if (!uniqueOrders.has(key)) {
      uniqueOrders.add(key);
      total += entry.tip;
    }
  }
  
  return total;
};

/**
 * Get average tips for a weekday over last N weeks
 */
export const getWeekdayAverage = (weekday: number, weeks: number = CONFIG.WEEKDAY_COMPARISON_WEEKS): number | null => {
  const tipStore = useTipHistoryStore.getState();
  const now = new Date();
  const startOfToday = getStartOfDay(now);
  
  const totals: number[] = [];
  
  // Look back up to (weeks * 7) days
  for (let daysBack = 1; daysBack <= weeks * 7; daysBack++) {
    const checkDate = new Date(startOfToday - daysBack * 24 * 60 * 60 * 1000);
    const checkWeekday = getWeekday(checkDate);
    
    if (checkWeekday === weekday) {
      const dayTotal = getDayTotal(checkDate);
      if (dayTotal > 0) {
        totals.push(dayTotal);
      }
    }
  }
  
  if (totals.length === 0) return null;
  
  const sum = totals.reduce((acc, val) => acc + val, 0);
  return sum / totals.length;
};

/**
 * Compare today vs same weekday average
 */
export const getTodayWeekdayComparison = (): { percentChange: number; message: string } | null => {
  const today = new Date();
  const weekday = getWeekday(today);
  const weekdayName = getWeekdayName(weekday);
  
  const todayTotal = getDayTotal(today);
  const average = getWeekdayAverage(weekday);
  
  if (!average || todayTotal === 0) return null;
  
  const percentChange = ((todayTotal - average) / average) * 100;
  const roundedPercent = Math.round(percentChange);
  
  let message: string;
  if (percentChange > 0) {
    message = `Tonight is +${roundedPercent}% vs last ${weekdayName}. Keep it up!`;
  } else {
    const absPercent = Math.abs(roundedPercent);
    message = `${absPercent}% under last ${weekdayName}.`;
  }
  
  return { percentChange, message };
};

/**
 * Get best all-time total for a weekday
 */
export const getBestWeekdayTotal = (weekday: number): number | null => {
  const tipStore = useTipHistoryStore.getState();
  const now = new Date();
  const startOfToday = getStartOfDay(now);
  
  let bestTotal = 0;
  let foundAny = false;
  
  // Look back up to 8 weeks (56 days)
  for (let daysBack = 1; daysBack <= 56; daysBack++) {
    const checkDate = new Date(startOfToday - daysBack * 24 * 60 * 60 * 1000);
    const checkWeekday = getWeekday(checkDate);
    
    if (checkWeekday === weekday) {
      const dayTotal = getDayTotal(checkDate);
      if (dayTotal > bestTotal) {
        bestTotal = dayTotal;
        foundAny = true;
      }
    }
  }
  
  return foundAny ? bestTotal : null;
};

/**
 * Check if current total is within threshold of best weekday total
 */
export const getRecordChaseInfo = (
  weekday: number,
  currentTotal: number,
  threshold: number = CONFIG.RECORD_CHASE_THRESHOLD_MAX
): { gap: number; message: string } | null => {
  const bestTotal = getBestWeekdayTotal(weekday);
  if (!bestTotal || currentTotal >= bestTotal) return null;
  
  const gap = bestTotal - currentTotal;
  if (gap < CONFIG.RECORD_CHASE_THRESHOLD_MIN || gap > threshold) return null;
  
  const weekdayName = getWeekdayName(weekday);
  const gapFormatted = Math.round(gap);
  const message = `You're $${gapFormatted} away from your best ${weekdayName} ever. 🔥`;
  
  return { gap, message };
};

/**
 * Calculate pace vs goal
 */
export const getPaceToGoal = (
  currentTotal: number,
  hoursWorked: number,
  goal: number
): { projectedTotal: number; onPace: boolean; message: string } | null => {
  if (hoursWorked <= 0 || goal <= 0) return null;
  
  const dollarsPerHour = currentTotal / hoursWorked;
  const projectedTotal = dollarsPerHour * 8; // Assume 8-hour shift
  
  const onPace = projectedTotal >= goal;
  
  const projectedFormatted = Math.round(projectedTotal);
  const goalFormatted = Math.round(goal);
  
  let message: string;
  if (onPace) {
    message = `On pace for $${projectedFormatted} tonight. You're crushing it!`;
  } else {
    const gap = goal - projectedTotal;
    const gapFormatted = Math.round(gap);
    message = `Projected $${projectedFormatted} tonight. $${gapFormatted} to hit $${goalFormatted}.`;
  }
  
  return { projectedTotal, onPace, message };
};

/**
 * Find peak hours for a weekday
 */
export const getBestHours = (
  weekday: number,
  weeks: number = CONFIG.BEST_HOURS_WEEKS
): { hour: number; avgTip: number }[] | null => {
  const tipStore = useTipHistoryStore.getState();
  const now = new Date();
  const startOfToday = getStartOfDay(now);
  
  // Group tips by hour for this weekday
  const hourTotals: Record<number, { total: number; count: number }> = {};
  
  // Look back up to (weeks * 7) days
  for (let daysBack = 1; daysBack <= weeks * 7; daysBack++) {
    const checkDate = new Date(startOfToday - daysBack * 24 * 60 * 60 * 1000);
    const checkWeekday = getWeekday(checkDate);
    
    if (checkWeekday === weekday) {
      const dayStart = getStartOfDay(checkDate);
      const entries = tipStore.entries.filter(
        (entry) => entry.timestamp >= dayStart && entry.timestamp < dayStart + 24 * 60 * 60 * 1000
      );
      
      // Group by orderKey and hour
      const ordersByHour: Record<number, Set<string>> = {};
      for (const entry of entries) {
        const entryDate = new Date(entry.timestamp);
        const hour = entryDate.getHours();
        const key = entry.orderKey || `legacy-${entry.timestamp}`;
        
        if (!ordersByHour[hour]) {
          ordersByHour[hour] = new Set();
        }
        ordersByHour[hour].add(key);
      }
      
      // Calculate totals per hour
      for (const [hourStr, orderKeys] of Object.entries(ordersByHour)) {
        const hour = parseInt(hourStr);
        if (!hourTotals[hour]) {
          hourTotals[hour] = { total: 0, count: 0 };
        }
        
        // Sum tips for unique orders in this hour
        const hourEntries = entries.filter((entry) => {
          const entryDate = new Date(entry.timestamp);
          return entryDate.getHours() === hour && (orderKeys.has(entry.orderKey || `legacy-${entry.timestamp}`));
        });
        
        const uniqueOrderTips = new Map<string, number>();
        for (const entry of hourEntries) {
          const key = entry.orderKey || `legacy-${entry.timestamp}`;
          if (!uniqueOrderTips.has(key)) {
            uniqueOrderTips.set(key, entry.tip);
          }
        }
        
        hourTotals[hour].total += Array.from(uniqueOrderTips.values()).reduce((sum, tip) => sum + tip, 0);
        hourTotals[hour].count += 1;
      }
    }
  }
  
  // Calculate averages and sort
  const results: { hour: number; avgTip: number }[] = [];
  for (const [hourStr, data] of Object.entries(hourTotals)) {
    if (data.count > 0) {
      results.push({
        hour: parseInt(hourStr),
        avgTip: data.total / data.count,
      });
    }
  }
  
  if (results.length === 0) return null;
  
  // Sort by average tip (descending)
  results.sort((a, b) => b.avgTip - a.avgTip);
  
  return results;
};

/**
 * Calculate streaks
 */
export const getStreaks = (): {
  nightsOver75: number;
  nightsOver100: number;
  currentStreak: number;
} => {
  const now = new Date();
  const startOfToday = getStartOfDay(now);
  
  let nightsOver75 = 0;
  let nightsOver100 = 0;
  let currentStreak = 0;
  
  // Check last 7 days
  for (let daysBack = 0; daysBack < 7; daysBack++) {
    const checkDate = new Date(startOfToday - daysBack * 24 * 60 * 60 * 1000);
    const dayTotal = getDayTotal(checkDate);
    
    if (dayTotal >= 100) {
      nightsOver100++;
      if (daysBack === 0 || currentStreak > 0) {
        currentStreak++;
      }
    } else if (dayTotal >= 75) {
      nightsOver75++;
      if (daysBack === 0 || currentStreak > 0) {
        currentStreak++;
      }
    } else if (daysBack === 0 && dayTotal > 0) {
      // Today has some tips but not enough for streak
      break;
    } else if (dayTotal === 0 && daysBack > 0) {
      // No tips on this day, streak broken
      break;
    }
  }
  
  return { nightsOver75, nightsOver100, currentStreak };
};

/**
 * Track delivery milestones
 */
export const getMilestones = (): {
  totalDeliveries: number;
  nextMilestone: number | null;
} => {
  const deliveryStore = useDeliveryStore.getState();
  const routes = deliveryStore.routeHistory;
  
  // Count unique deliveries (group by route)
  const totalDeliveries = routes.length;
  
  // Find next milestone
  let nextMilestone: number | null = null;
  for (const milestone of CONFIG.MILESTONES) {
    if (totalDeliveries < milestone) {
      nextMilestone = milestone;
      break;
    }
  }
  
  return { totalDeliveries, nextMilestone };
};

/**
 * Calculate weekly summary
 */
export const getWeeklySummary = (): {
  totalTips: number;
  hours: number;
  bestNight: { day: string; total: number };
  avgPerHour: number;
} | null => {
  const tipStore = useTipHistoryStore.getState();
  const deliveryStore = useDeliveryStore.getState();
  const now = new Date();
  
  // Get Monday 3am of current week
  const monday = new Date(now);
  const dayOfWeek = getWeekday(monday);
  const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1; // Monday is day 1
  monday.setDate(monday.getDate() - daysToMonday);
  monday.setHours(3, 0, 0, 0);
  
  // If current time is before 3am, use previous Monday
  if (now.getHours() < 3) {
    monday.setDate(monday.getDate() - 7);
  }
  
  const weekStart = monday.getTime();
  const weekEnd = weekStart + 7 * 24 * 60 * 60 * 1000;
  
  // Get tips for this week
  const entries = tipStore.entries.filter(
    (entry) => entry.timestamp >= weekStart && entry.timestamp < weekEnd
  );
  
  // Group by orderKey
  const uniqueOrders = new Set<string>();
  let totalTips = 0;
  for (const entry of entries) {
    const key = entry.orderKey || `legacy-${entry.timestamp}`;
    if (!uniqueOrders.has(key)) {
      uniqueOrders.add(key);
      totalTips += entry.tip;
    }
  }
  
  // Get routes for this week
  const routes = deliveryStore.routeHistory.filter(
    (route) => {
      const routeTime = route.completedAt || route.createdAt;
      return routeTime >= weekStart && routeTime < weekEnd;
    }
  );
  
  // Calculate total hours
  let totalHours = 0;
  for (const route of routes) {
    const duration = route.estimatedDuration || route.duration || 0;
    totalHours += duration / (60 * 60 * 1000); // Convert ms to hours
  }
  
  if (totalHours === 0) return null;
  
  // Find best night
  const dayTotals: Record<number, number> = {};
  for (let day = 0; day < 7; day++) {
    const dayDate = new Date(weekStart + day * 24 * 60 * 60 * 1000);
    dayTotals[day] = getDayTotal(dayDate);
  }
  
  let bestDay = 0;
  let bestTotal = 0;
  for (const [dayStr, total] of Object.entries(dayTotals)) {
    const day = parseInt(dayStr);
    if (total > bestTotal) {
      bestTotal = total;
      bestDay = day;
    }
  }
  
  const bestNightDay = getWeekdayName(bestDay).slice(0, 3); // "Mon", "Tue", etc.
  const avgPerHour = totalTips / totalHours;
  
  return {
    totalTips: Math.round(totalTips * 100) / 100,
    hours: Math.round(totalHours * 10) / 10,
    bestNight: { day: bestNightDay, total: Math.round(bestTotal) },
    avgPerHour: Math.round(avgPerHour * 10) / 10,
  };
};

/**
 * Get today's mileage total
 */
export const getTodayMiles = (): number => {
  return useMileageStore.getState().getTodayMiles();
};

/**
 * Get current week's mileage total (Monday 3am cutoff)
 */
export const getWeeklyMiles = (): number => {
  return useMileageStore.getState().getWeeklyMiles();
};

/**
 * Get mileage total for a specific route
 */
export const getRouteMiles = (routeId: string): number => {
  return useMileageStore.getState().getRouteMiles(routeId);
};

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
 * Get distance from current location to a stop in miles
 * Returns null if current location or stop coordinates are missing
 */
export const getDistanceToStop = (stop: DeliveryAddress): number | null => {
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

  // Convert meters to miles (1 meter = 0.000621371 miles)
  const distanceMiles = distanceMeters * 0.000621371;

  return distanceMiles;
};

/**
 * Calculate distance from a stop to the store in miles
 * Returns null if coordinates are missing
 */
export const getDistanceFromStopToStore = async (
  stop: DeliveryAddress
): Promise<number | null> => {
  if (stop.latitude === undefined || stop.longitude === undefined) {
    return null;
  }

  const storeAddress = getStoreAddress();
  const storeCoords = await geocodeAddress(storeAddress);
  
  if (!storeCoords) {
    return null;
  }

  const distanceMeters = calculateHaversineDistanceMeters(
    stop.latitude,
    stop.longitude,
    storeCoords.latitude,
    storeCoords.longitude
  );

  // Convert meters to miles (1 meter = 0.000621371 miles)
  const distanceMiles = distanceMeters * 0.000621371;

  return distanceMiles;
};

/**
 * Calculate estimated trip distance for a route in miles
 * Computes total by summing per-stop distances (store→stop1, stop1→stop2, etc.)
 * plus the distance from the last stop back to the store.
 * Uses Haversine formula for all distance calculations.
 * Skips stops with missing coordinates and returns sum of valid legs.
 * 
 * @param route - The route to calculate trip distance for
 * @returns Estimated trip distance in miles, or 0 if calculation fails
 */
export const getEstimatedTripMiles = async (route: Route): Promise<number> => {
  if (!route || !route.addresses || route.addresses.length === 0) {
    return 0;
  }

  // Get store coordinates
  const storeAddress = getStoreAddress();
  const storeCoords = await geocodeAddress(storeAddress);
  
  if (!storeCoords) {
    // Store coordinates missing - return 0 (will show as "--" in UI)
    return 0;
  }

  // Filter to stops with valid coordinates
  const stopsWithCoords = route.addresses.filter(
    (stop) => stop.latitude !== undefined && stop.longitude !== undefined
  );

  if (stopsWithCoords.length === 0) {
    return 0;
  }

  let totalDistanceMeters = 0;
  let previousCoords = storeCoords;

  // Sum distances: store → first stop → second stop → ... → last stop
  for (const stop of stopsWithCoords) {
    const stopCoords = {
      latitude: stop.latitude!,
      longitude: stop.longitude!,
    };

    // Calculate distance from previous point (store or previous stop) to this stop
    const distanceMeters = calculateHaversineDistanceMeters(
      previousCoords.latitude,
      previousCoords.longitude,
      stopCoords.latitude,
      stopCoords.longitude
    );
    totalDistanceMeters += distanceMeters;

    // Update previous coordinates for next iteration
    previousCoords = stopCoords;
  }

  // Final leg: last stop → store
  const returnDistanceMeters = calculateHaversineDistanceMeters(
    previousCoords.latitude,
    previousCoords.longitude,
    storeCoords.latitude,
    storeCoords.longitude
  );
  totalDistanceMeters += returnDistanceMeters;

  // Convert meters to miles (1 meter = 0.000621371 miles)
  const totalDistanceMiles = totalDistanceMeters * 0.000621371;

  return totalDistanceMiles;
};

