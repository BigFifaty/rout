import { generateDummyRoutes, generateDummyTips, generateDummyVaultEntries, generateDummyMileage } from "./dummy-data-generator";
import { useDeliveryStore } from "../state/delivery-store";
import { useTipHistoryStore } from "../state/tip-history-store";
import { useVaultStore } from "../state/vault-store";
import { useMileageStore } from "../state/mileage-store";
import { getStartOfDay } from "./stats-analytics";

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
  const currentDailyTotals = mileageStore.dailyTotals;
  const currentWeeklyTotals = mileageStore.weeklyTotals;
  
  // Generate route-specific mileage for dummy routes
  // Each stop gets 0.2-8.0 miles (one decimal place)
  const routeMilesById: Record<string, number> = { ...dummyMileage.routeMilesById };
  const updatedDailyTotals: Record<string, number> = { ...currentDailyTotals, ...dummyMileage.dailyTotals };
  const updatedWeeklyTotals: Record<string, number> = { ...currentWeeklyTotals, ...dummyMileage.weeklyTotals };
  
  // Helper to generate random mileage (0.2-8.0, one decimal place)
  const generateRandomMileage = (): number => {
    return Math.round((Math.random() * 7.8 + 0.2) * 10) / 10; // 0.2 to 8.0, one decimal
  };
  
  // Helper to get date string
  const getDateString = (timestamp: number): string => {
    const date = new Date(timestamp);
    const startOfDay = getStartOfDay(date);
    const dateObj = new Date(startOfDay);
    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, "0");
    const day = String(dateObj.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };
  
  // Add mileage for each dummy route
  dummyRoutes.forEach((route) => {
    const routeId = route.id;
    const routeMiles = route.addresses?.reduce((total, addr) => {
      return total + generateRandomMileage();
    }, 0);
    
    // Round to one decimal place
    const roundedRouteMiles = Math.round(routeMiles || 0 * 10) / 10;
    routeMilesById[routeId] = roundedRouteMiles;
    
    // Update daily totals
    const dateStr = getDateString(route.completedAt || route.createdAt);
    updatedDailyTotals[dateStr] = (updatedDailyTotals[dateStr] || 0) + roundedRouteMiles;
    
    // Update weekly totals
    const weekStart = getWeekStart(route.completedAt || route.createdAt);
    const weekStartStr = String(weekStart);
    updatedWeeklyTotals[weekStartStr] = (updatedWeeklyTotals[weekStartStr] || 0) + roundedRouteMiles;
  });
  
  // Merge dummy mileage with existing (dummy data takes precedence for overlapping dates)
  useMileageStore.setState({
    dailyTotals: updatedDailyTotals,
    weeklyTotals: updatedWeeklyTotals,
    routeMilesById: { ...mileageStore.routeMilesById, ...routeMilesById },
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
  
  useMileageStore.setState({
    dailyTotals: filteredDailyTotals,
    weeklyTotals: filteredWeeklyTotals,
  });
};

