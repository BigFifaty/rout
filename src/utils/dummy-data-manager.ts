import { generateDummyRoutes, generateDummyTips, generateDummyVaultEntries, generateDummyMileage } from "./dummy-data-generator";
import { useDeliveryStore } from "../state/delivery-store";
import { useTipHistoryStore } from "../state/tip-history-store";
import { useVaultStore } from "../state/vault-store";
import { useMileageStore } from "../state/mileage-store";
import { getStartOfDay } from "./stats-analytics";

/**
 * Get date string for a given timestamp (using 3am cutoff)
 */
const getDateString = (timestamp: number): string => {
  const date = new Date(timestamp);
  const startOfDay = getStartOfDay(date);
  const dateObj = new Date(startOfDay);
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, "0");
  const day = String(dateObj.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/**
 * Get week start timestamp (Monday 3am cutoff)
 */
const getWeekStart = (timestamp: number): number => {
  const date = new Date(timestamp);
  const monday = new Date(date);
  const dayOfWeek = date.getDay();
  const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1; // Monday is day 1
  monday.setDate(monday.getDate() - daysToMonday);
  monday.setHours(3, 0, 0, 0);

  // If current time is before 3am, use previous Monday
  if (date.getHours() < 3) {
    monday.setDate(monday.getDate() - 7);
  }

  return monday.getTime();
};

/**
 * Add dummy data to all stores
 */
export const addDummyData = () => {
  // Add dummy routes (at least 10 routes for order screen)
  const dummyRoutes = generateDummyRoutes(12);
  const deliveryStore = useDeliveryStore.getState();
  const currentHistory = deliveryStore.routeHistory;
  
  // Filter out any existing dummy routes to avoid duplicates
  const nonDummyRoutes = currentHistory.filter(route => !route.id.startsWith("dummy-route-"));
  
  // Add new dummy routes
  useDeliveryStore.setState({
    routeHistory: [...dummyRoutes, ...nonDummyRoutes],
  });

  // Add dummy tips (more tips, with today's tips higher than yesterday's)
  const dummyTips = generateDummyTips(50);
  const tipStore = useTipHistoryStore.getState();
  const currentTips = tipStore.entries;
  
  // Filter out any existing dummy tips to avoid duplicates
  const nonDummyTips = currentTips.filter(tip => !tip.orderKey?.startsWith("dummy-tip-"));
  
  // Add new dummy tips
  useTipHistoryStore.setState({
    entries: [...dummyTips, ...nonDummyTips],
  });

  // Add dummy vault entries
  const dummyVaultEntries = generateDummyVaultEntries(8);
  const vaultStore = useVaultStore.getState();
  const currentVaultEntries = vaultStore.entries;
  
  // Filter out any existing dummy vault entries to avoid duplicates
  const nonDummyVaultEntries = currentVaultEntries.filter(entry => !entry.id.startsWith("dummy-vault-"));
  
  // Add new dummy vault entries
  useVaultStore.setState({
    entries: [...dummyVaultEntries, ...nonDummyVaultEntries],
  });

  // Add dummy mileage data
  const dummyMileage = generateDummyMileage();
  const mileageStore = useMileageStore.getState();
  
  // CRITICAL: Filter out existing dummy mileage data before adding new dummy data
  // This prevents accumulation when dummy data is regenerated
  const today = new Date();
  const workDays = [1, 2, 3, 4]; // Mon, Tue, Wed, Thu (dummy mileage only on work days)
  const todayDateStr = getDateString(today.getTime());
  
  // Filter out daily totals that are likely dummy (work days in last 14 days)
  // ALWAYS remove today's mileage to prevent accumulation
  const filteredDailyTotals: Record<string, number> = {};
  for (const [dateStr, miles] of Object.entries(mileageStore.dailyTotals)) {
    // Always filter out today's mileage (regardless of day of week)
    if (dateStr === todayDateStr) {
      continue; // Skip today - will be replaced with new dummy mileage
    }
    
    const [year, month, day] = dateStr.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    const daysAgo = Math.floor((today.getTime() - date.getTime()) / (24 * 60 * 60 * 1000));
    const dayOfWeek = date.getDay();
    
    // Keep mileage that's either:
    // 1. Older than 14 days, or
    // 2. Not on a work day (dummy data only generates on work days)
    if (daysAgo > 14 || !workDays.includes(dayOfWeek)) {
      filteredDailyTotals[dateStr] = miles;
    }
  }
  
  // Filter out route miles for dummy routes
  const filteredRouteMilesById: Record<string, number> = {};
  for (const [routeId, miles] of Object.entries(mileageStore.routeMilesById)) {
    if (!routeId.startsWith("dummy-route-")) {
      filteredRouteMilesById[routeId] = miles;
    }
  }
  
  // Recalculate weekly totals from filtered daily totals
  const filteredWeeklyTotals: Record<string, number> = {};
  for (const [dateStr, miles] of Object.entries(filteredDailyTotals)) {
    const [year, month, day] = dateStr.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    const weekStart = getWeekStart(date.getTime());
    const weekStartStr = String(weekStart);
    filteredWeeklyTotals[weekStartStr] = (filteredWeeklyTotals[weekStartStr] || 0) + miles;
  }
  
  // Generate route-specific mileage for dummy routes
  // Each stop gets 0.2-8.0 miles (one decimal place)
  const routeMilesById: Record<string, number> = { ...filteredRouteMilesById };
  const updatedDailyTotals: Record<string, number> = { ...filteredDailyTotals };
  const updatedWeeklyTotals: Record<string, number> = { ...filteredWeeklyTotals };
  
  // Helper to generate random mileage (0.2-8.0, one decimal place)
  const generateRandomMileage = (): number => {
    return Math.round((Math.random() * 7.8 + 0.2) * 10) / 10; // 0.2 to 8.0, one decimal
  };
  
  // Calculate mileage for each dummy route and group by date
  const dummyRouteMilesByDate: Record<string, number> = {};
  
  dummyRoutes.forEach((route) => {
    const routeId = route.id;
    const routeMiles = route.addresses.reduce((total, addr) => {
      return total + generateRandomMileage();
    }, 0);
    
    // Round to one decimal place
    const roundedRouteMiles = Math.round(routeMiles * 10) / 10;
    routeMilesById[routeId] = roundedRouteMiles;
    
    // Group mileage by date (sum all routes for the same date)
    const dateStr = getDateString(route.completedAt || route.createdAt);
    dummyRouteMilesByDate[dateStr] = (dummyRouteMilesByDate[dateStr] || 0) + roundedRouteMiles;
  });
  
  // CRITICAL: Always replace today's mileage (don't add) to prevent accumulation
  // If we have route mileage for today, use it; otherwise use generated mileage if today is a work day
  if (dummyRouteMilesByDate[todayDateStr]) {
    // Today has route mileage - use it (replace, don't add)
    updatedDailyTotals[todayDateStr] = dummyRouteMilesByDate[todayDateStr];
  } else if (dummyMileage.dailyTotals[todayDateStr]) {
    // Today is a work day and has generated mileage - use it
    updatedDailyTotals[todayDateStr] = dummyMileage.dailyTotals[todayDateStr];
  } else {
    // Today is not a work day and has no routes - set to 0 to clear any old dummy data
    updatedDailyTotals[todayDateStr] = 0;
  }
  
  // Update daily totals for other dates: replace dummy dates, preserve non-dummy dates
  for (const [dateStr, dummyMiles] of Object.entries(dummyRouteMilesByDate)) {
    // Skip today (already handled above)
    if (dateStr === todayDateStr) {
      continue;
    }
    
    const [year, month, day] = dateStr.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    const daysAgo = Math.floor((today.getTime() - date.getTime()) / (24 * 60 * 60 * 1000));
    const dayOfWeek = date.getDay();
    
    // If this is a dummy date (work day within last 14 days), replace the total
    // Otherwise, add to existing non-dummy mileage
    if (daysAgo <= 14 && workDays.includes(dayOfWeek)) {
      // This is a dummy date - replace with new dummy mileage
      updatedDailyTotals[dateStr] = dummyMiles;
    } else {
      // This is a real date - add dummy mileage to existing
      updatedDailyTotals[dateStr] = (updatedDailyTotals[dateStr] || 0) + dummyMiles;
    }
  }
  
  // Also merge in mileage from generateDummyMileage() for work days (except today, already handled)
  // This ensures work days have mileage even if no routes were created on those days
  for (const [dateStr, miles] of Object.entries(dummyMileage.dailyTotals)) {
    // Skip today (already handled above)
    if (dateStr === todayDateStr) {
      continue;
    }
    // Replace work day mileage with generated mileage
    updatedDailyTotals[dateStr] = miles;
  }
  
  // Recalculate weekly totals from all daily totals
  // CRITICAL: Use the same week start calculation as mileage-store.ts
  const recalculatedWeeklyTotals: Record<string, number> = {};
  const currentWeekStart = getWeekStart(today.getTime());
  const currentWeekStartStr = String(currentWeekStart);
  
  for (const [dateStr, miles] of Object.entries(updatedDailyTotals)) {
    const [year, month, day] = dateStr.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    
    // For today, use the actual current time to match getWeeklyMiles() calculation
    // For other dates, use noon for consistent calculation
    if (dateStr === todayDateStr) {
      // Use current time for today to match getWeeklyMiles() behavior
      const weekStart = getWeekStart(today.getTime());
      const weekStartStr = String(weekStart);
      recalculatedWeeklyTotals[weekStartStr] = (recalculatedWeeklyTotals[weekStartStr] || 0) + miles;
    } else {
      // Use noon for historical dates (matching generateDummyMileage)
      date.setHours(12, 0, 0, 0);
      const weekStart = getWeekStart(date.getTime());
      const weekStartStr = String(weekStart);
      recalculatedWeeklyTotals[weekStartStr] = (recalculatedWeeklyTotals[weekStartStr] || 0) + miles;
    }
  }
  
  // Debug: Log today's mileage and weekly total for current week
  if (__DEV__) {
    const todayMiles = updatedDailyTotals[todayDateStr] || 0;
    console.log("[DummyData] Today's mileage:", todayMiles);
    console.log("[DummyData] Current week start:", currentWeekStartStr);
    console.log("[DummyData] Weekly total for current week:", recalculatedWeeklyTotals[currentWeekStartStr] || 0);
    console.log("[DummyData] All daily totals:", Object.keys(updatedDailyTotals).length, "days");
  }
  
  // Set the updated mileage data
  useMileageStore.setState({
    dailyTotals: updatedDailyTotals,
    weeklyTotals: recalculatedWeeklyTotals,
    routeMilesById: routeMilesById,
  });
};

/**
 * Remove all dummy data from all stores
 */
export const removeDummyData = () => {
  // Remove dummy routes
  const deliveryStore = useDeliveryStore.getState();
  const currentHistory = deliveryStore.routeHistory;
  const nonDummyRoutes = currentHistory.filter(route => !route.id.startsWith("dummy-route-"));
  
  useDeliveryStore.setState({
    routeHistory: nonDummyRoutes,
  });

  // Remove dummy tips
  const tipStore = useTipHistoryStore.getState();
  const currentTips = tipStore.entries;
  const nonDummyTips = currentTips.filter(tip => !tip.orderKey?.startsWith("dummy-tip-"));
  
  useTipHistoryStore.setState({
    entries: nonDummyTips,
  });

  // Remove dummy vault entries
  const vaultStore = useVaultStore.getState();
  const currentVaultEntries = vaultStore.entries;
  const nonDummyVaultEntries = currentVaultEntries.filter(entry => !entry.id.startsWith("dummy-vault-"));
  
  useVaultStore.setState({
    entries: nonDummyVaultEntries,
  });

  // Remove dummy mileage data
  // We need to identify dummy mileage by checking if dates match work days pattern
  // For simplicity, we'll reset mileage entirely when removing dummy data
  // (This is safer than trying to identify which entries are dummy)
  const mileageStore = useMileageStore.getState();
  const today = new Date();
  const workDays = [1, 2, 3, 4]; // Mon, Tue, Wed, Thu
  
  // Filter out daily totals that are likely dummy (work days in last 14 days)
  const filteredDailyTotals: Record<string, number> = {};
  for (const [dateStr, miles] of Object.entries(mileageStore.dailyTotals)) {
    const [year, month, day] = dateStr.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    const daysAgo = Math.floor((today.getTime() - date.getTime()) / (24 * 60 * 60 * 1000));
    
    // Keep mileage that's either:
    // 1. Older than 14 days, or
    // 2. Not on a work day, or
    // 3. On a work day but more than 14 days old
    if (daysAgo > 14 || !workDays.includes(date.getDay())) {
      filteredDailyTotals[dateStr] = miles;
    }
  }
  
  // Recalculate weekly totals from remaining daily totals
  const filteredWeeklyTotals: Record<string, number> = {};
  for (const [dateStr, miles] of Object.entries(filteredDailyTotals)) {
    const [year, month, day] = dateStr.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    const weekStart = getWeekStart(date.getTime());
    const weekStartStr = String(weekStart);
    filteredWeeklyTotals[weekStartStr] = (filteredWeeklyTotals[weekStartStr] || 0) + miles;
  }
  
  // Filter out route miles for dummy routes
  const filteredRouteMilesById: Record<string, number> = {};
  for (const [routeId, miles] of Object.entries(mileageStore.routeMilesById)) {
    if (!routeId.startsWith("dummy-route-")) {
      filteredRouteMilesById[routeId] = miles;
    }
  }
  
  useMileageStore.setState({
    dailyTotals: filteredDailyTotals,
    weeklyTotals: filteredWeeklyTotals,
    routeMilesById: filteredRouteMilesById,
  });
};

