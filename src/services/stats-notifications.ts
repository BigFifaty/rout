import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTipHistoryStore } from "../state/tip-history-store";
import { useDeliveryStore } from "../state/delivery-store";
import { useSettingsStore } from "../state/settings-store";
// FUTURE: Import useShiftStore when refactoring to shift-based logic
// import { useShiftStore } from "../state/shift-store";
import {
  getTodayWeekdayComparison,
  getRecordChaseInfo,
  getPaceToGoal,
  getBestHours,
  getStreaks,
  getMilestones,
  getStartOfDay,
  CONFIG,
} from "../utils/stats-analytics";

const STORAGE_KEY = "rout-stats-notifications-state";
const WEEKLY_WRAP_STORAGE_KEY = "last-weekly-wrap";
const WEEKLY_WRAP_SCHEDULED_KEY = "weekly-wrap-scheduled"; // Guard flag to prevent duplicate scheduling

// Dev mode flag - set to true ONLY for explicit testing (default OFF)
const ENABLE_DEV_WEEKLY_WRAP = false;

interface StatsNotificationState {
  lastNightlyComparisonSent: number | null;
  lastRecordChaseSent: Record<number, number>; // weekday -> timestamp
  lastPaceNotificationSent: number | null;
  lastBestHoursSent: Record<number, number>; // weekday -> timestamp
  lastStreakNotificationSent: number | null;
  lastMilestoneNotificationSent: number | null;
  lastWeeklyWrapSent: number | null;
  firstOrderTimestamp: number | null;
  lastMilestoneReached: number | null; // Track which milestone was last reached
}

let notificationState: StatsNotificationState = {
  lastNightlyComparisonSent: null,
  lastRecordChaseSent: {},
  lastPaceNotificationSent: null,
  lastBestHoursSent: {},
  lastStreakNotificationSent: null,
  lastMilestoneNotificationSent: null,
  lastWeeklyWrapSent: null,
  firstOrderTimestamp: null,
  lastMilestoneReached: null,
};

/**
 * Get ISO week string (e.g., "2025-W47")
 */
const getISOWeekString = (date: Date = new Date()): string => {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${weekNo.toString().padStart(2, "0")}`;
};

/**
 * Get the last weekly wrap week string from AsyncStorage
 */
const getLastWeeklyWrapWeek = async (): Promise<string | null> => {
  try {
    return await AsyncStorage.getItem(WEEKLY_WRAP_STORAGE_KEY);
  } catch (error) {
    console.error("[StatsNotifications] Error getting last weekly wrap week:", error);
    return null;
  }
};

/**
 * Store the current week string when weekly wrap fires
 */
export const markWeeklyWrapSent = async (): Promise<void> => {
  try {
    const currentWeek = getISOWeekString();
    await AsyncStorage.setItem(WEEKLY_WRAP_STORAGE_KEY, currentWeek);
    // Clear the scheduled flag when wrap is sent
    await AsyncStorage.removeItem(WEEKLY_WRAP_SCHEDULED_KEY);
    console.log(`[StatsNotifications] Marked weekly wrap sent for week: ${currentWeek}`);
  } catch (error) {
    console.error("[StatsNotifications] Error marking weekly wrap sent:", error);
  }
};

/**
 * Check if user has usage history (completed routes or marked stops)
 * Returns true if user has at least 1 completed route
 */
const hasUsageHistory = (): boolean => {
  const deliveryStore = useDeliveryStore.getState();
  const tipStore = useTipHistoryStore.getState();
  
  // Check if user has completed at least 1 route
  const hasCompletedRoute = deliveryStore.routeHistory.some(
    (route) => route.completedAt !== undefined && route.completedAt !== null
  );
  
  // Check if user has at least 1 tip entry (indicates delivery activity)
  const hasTipHistory = tipStore.entries.length > 0;
  
  return hasCompletedRoute || hasTipHistory;
};

/**
 * Get the weekly wrap scheduled flag from AsyncStorage
 */
const getWeeklyWrapScheduledFlag = async (): Promise<boolean> => {
  try {
    const flag = await AsyncStorage.getItem(WEEKLY_WRAP_SCHEDULED_KEY);
    return flag === "true";
  } catch (error) {
    console.error("[StatsNotifications] Error getting weekly wrap scheduled flag:", error);
    return false;
  }
};

/**
 * Set the weekly wrap scheduled flag in AsyncStorage
 */
const setWeeklyWrapScheduledFlag = async (scheduled: boolean): Promise<void> => {
  try {
    if (scheduled) {
      await AsyncStorage.setItem(WEEKLY_WRAP_SCHEDULED_KEY, "true");
    } else {
      await AsyncStorage.removeItem(WEEKLY_WRAP_SCHEDULED_KEY);
    }
  } catch (error) {
    console.error("[StatsNotifications] Error setting weekly wrap scheduled flag:", error);
  }
};

/**
 * Get day total for a specific date (using 3am cutoff)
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
 * Get weekday name (e.g., "Monday", "Tuesday")
 */
const getWeekdayName = (weekday: number): string => {
  const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return names[weekday];
};

/**
 * Calculate rolling 7-day summary (last 7 days ending now)
 * 
 * FUTURE REFACTOR: This will use shift-based logic instead of calendar days.
 * Instead of filtering routes by date ranges, use:
 * - shiftStore.getShiftsByDateRange() to get shifts in the last 7 days
 * - Aggregate shift summaries instead of individual routes
 * - Calculate bestNight from shift summaries
 */
const getRolling7DaySummary = (): {
  totalTips: number;
  hours: number;
  bestNight: { day: string; total: number };
  avgPerHour: number;
} | null => {
  const tipStore = useTipHistoryStore.getState();
  const deliveryStore = useDeliveryStore.getState();
  const now = Date.now();
  
  // Rolling 7-day window: now minus 7 days to now
  const startDate = now - 7 * 24 * 60 * 60 * 1000;
  const endDate = now;
  
  // Get tips for the last 7 days
  const entries = tipStore.entries.filter(
    (entry) => entry.timestamp >= startDate && entry.timestamp < endDate
  );
  
  // Group by orderKey to avoid double-counting
  const uniqueOrders = new Set<string>();
  let totalTips = 0;
  for (const entry of entries) {
    const key = entry.orderKey || `legacy-${entry.timestamp}`;
    if (!uniqueOrders.has(key)) {
      uniqueOrders.add(key);
      totalTips += entry.tip;
    }
  }
  
  // Get routes for the last 7 days
  const routes = deliveryStore.routeHistory.filter(
    (route) => {
      const routeTime = route.completedAt || route.createdAt;
      return routeTime >= startDate && routeTime < endDate;
    }
  );
  
  // Calculate total hours
  let totalHours = 0;
  for (const route of routes) {
    const duration = route.estimatedDuration || route.duration || 0;
    totalHours += duration / (60 * 60 * 1000); // Convert ms to hours
  }
  
  if (totalHours === 0) return null;
  
  // Find best night (single day with highest tips) in the last 7 days
  let bestDayDate: Date | null = null;
  let bestTotal = 0;
  
  for (let i = 0; i < 7; i++) {
    const dayDate = new Date(startDate + i * 24 * 60 * 60 * 1000);
    const dayTotal = getDayTotal(dayDate);
    
    if (dayTotal > bestTotal) {
      bestTotal = dayTotal;
      bestDayDate = dayDate;
    }
  }
  
  // Get weekday name for the best day
  const bestWeekday = bestDayDate ? bestDayDate.getDay() : 0;
  const bestNightDay = getWeekdayName(bestWeekday).slice(0, 3); // "Mon", "Tue", etc.
  const avgPerHour = totalTips / totalHours;
  
  return {
    totalTips: Math.round(totalTips * 100) / 100,
    hours: Math.round(totalHours * 10) / 10,
    bestNight: { day: bestNightDay, total: Math.round(bestTotal) },
    avgPerHour: Math.round(avgPerHour * 10) / 10,
  };
};

/**
 * Load notification state from AsyncStorage
 */
const loadNotificationState = async (): Promise<void> => {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    if (stored) {
      notificationState = { ...notificationState, ...JSON.parse(stored) };
    }
  } catch (error) {
    console.error("[StatsNotifications] Error loading state:", error);
  }
};

/**
 * Save notification state to AsyncStorage
 */
const saveNotificationState = async (): Promise<void> => {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(notificationState));
  } catch (error) {
    console.error("[StatsNotifications] Error saving state:", error);
  }
};

/**
 * Get today's weekday (0 = Sunday, 1 = Monday, etc.)
 */
const getTodayWeekday = (): number => {
  return new Date().getDay();
};

/**
 * Get today's total tips
 */
const getTodayTotal = (): number => {
  const tipStore = useTipHistoryStore.getState();
  const startOfToday = getStartOfDay();
  const endOfToday = startOfToday + 24 * 60 * 60 * 1000;
  
  const entries = tipStore.entries.filter(
    (entry) => entry.timestamp >= startOfToday && entry.timestamp < endOfToday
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
 * Send a notification
 */
const sendNotification = async (
  title: string,
  body: string,
  identifier: string
): Promise<void> => {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: "default",
        priority: Notifications.AndroidNotificationPriority.HIGH,
        data: {
          type: "stats-notification",
          identifier,
        },
      },
      trigger: null, // Immediate
    });
    console.log(`[StatsNotifications] Sent: ${identifier}`);
  } catch (error) {
    console.error(`[StatsNotifications] Error sending notification ${identifier}:`, error);
  }
};

/**
 * Check and send nightly comparison notification
 * 
 * FUTURE REFACTOR: This will use shift-based logic instead of time-based logic.
 * Instead of getStartOfDay() and getTodayTotal(), use:
 * - shiftStore.getActiveShift() to get current shift
 * - Calculate shift totals from shift summary
 * - Compare active shift to previous shifts on same weekday
 */
export const checkAndSendNightlyComparison = async (): Promise<void> => {
  await loadNotificationState();
  
  const startOfToday = getStartOfDay();
  const todayTotal = getTodayTotal();
  
  // Only send if we have tips today and haven't sent today
  if (todayTotal === 0) return;
  if (notificationState.lastNightlyComparisonSent === startOfToday) return;
  
  const comparison = getTodayWeekdayComparison();
  if (!comparison) return;
  
  await sendNotification("📊 Tonight's Stats", comparison.message, "nightly-comparison");
  
  notificationState.lastNightlyComparisonSent = startOfToday;
  await saveNotificationState();
};

/**
 * Check and send record chase notification
 */
export const checkAndSendRecordChase = async (): Promise<void> => {
  await loadNotificationState();
  
  const weekday = getTodayWeekday();
  const startOfToday = getStartOfDay();
  const todayTotal = getTodayTotal();
  
  // Only send if we have tips today and haven't sent today for this weekday
  if (todayTotal === 0) return;
  if (notificationState.lastRecordChaseSent[weekday] === startOfToday) return;
  
  const recordInfo = getRecordChaseInfo(weekday, todayTotal);
  if (!recordInfo) return;
  
  await sendNotification("🎯 Record Alert", recordInfo.message, `record-chase-${weekday}`);
  
  notificationState.lastRecordChaseSent[weekday] = startOfToday;
  await saveNotificationState();
};

/**
 * Check and send pace-to-goal notification
 * 
 * FUTURE REFACTOR: This will use shift-based logic instead of time-based logic.
 * Instead of firstOrderTimestamp and getStartOfDay(), use:
 * - shiftStore.getActiveShift() to get current shift
 * - Use shift.startTime instead of firstOrderTimestamp
 * - Calculate hours worked from shift duration
 * - Use shift summary totalEarnings instead of todayTotal
 */
export const checkAndSendPaceToGoal = async (): Promise<void> => {
  await loadNotificationState();
  
  const settings = useSettingsStore.getState();
  if (!settings.nightlyGoal || settings.nightlyGoal <= 0) return;
  
  const startOfToday = getStartOfDay();
  const todayTotal = getTodayTotal();
  
  // Only send once per day
  if (notificationState.lastPaceNotificationSent === startOfToday) return;
  
  // Need first order timestamp to calculate hours worked
  if (!notificationState.firstOrderTimestamp) return;
  
  const now = Date.now();
  const hoursWorked = (now - notificationState.firstOrderTimestamp) / (60 * 60 * 1000);
  
  // Only check if we're in the 60-90 minute window
  if (hoursWorked < CONFIG.PACE_CHECK_DELAY_MIN / 60 || hoursWorked > CONFIG.PACE_CHECK_DELAY_MAX / 60) {
    return;
  }
  
  const paceInfo = getPaceToGoal(todayTotal, hoursWorked, settings.nightlyGoal);
  if (!paceInfo) return;
  
  await sendNotification("📈 Pace Check", paceInfo.message, "pace-to-goal");
  
  notificationState.lastPaceNotificationSent = startOfToday;
  await saveNotificationState();
};

/**
 * Check and send best hours reminder
 */
export const checkAndSendBestHours = async (): Promise<void> => {
  await loadNotificationState();
  
  const weekday = getTodayWeekday();
  const startOfToday = getStartOfDay();
  const now = new Date();
  const currentHour = now.getHours();
  
  // Only send once per day for this weekday
  if (notificationState.lastBestHoursSent[weekday] === startOfToday) return;
  
  const bestHours = getBestHours(weekday);
  if (!bestHours || bestHours.length === 0) return;
  
  // Find if current hour is in top 3 best hours
  const topHours = bestHours.slice(0, 3);
  const isInBestHour = topHours.some((h) => h.hour === currentHour);
  
  if (!isInBestHour) return;
  
  // Convert 24-hour format to 12-hour format for display
  const formatHour12 = (hour24: number): { hour: number; period: string } => {
    if (hour24 === 0) return { hour: 12, period: "AM" };
    if (hour24 < 12) return { hour: hour24, period: "AM" };
    if (hour24 === 12) return { hour: 12, period: "PM" };
    return { hour: hour24 - 12, period: "PM" };
  };
  
  const bestHour = topHours[0];
  let hourRange: string;
  
  if (topHours.length > 1) {
    // Multiple hours: create a range (e.g., "5–6 PM")
    // Sort by hour value to ensure correct range order
    const sortedHours = [...topHours].sort((a, b) => a.hour - b.hour);
    const startHour = formatHour12(sortedHours[0].hour);
    const endHour = formatHour12(sortedHours[sortedHours.length - 1].hour);
    
    // If same period, show range; otherwise show both with periods
    if (startHour.period === endHour.period) {
      hourRange = `${startHour.hour}–${endHour.hour} ${startHour.period}`;
    } else {
      hourRange = `${startHour.hour} ${startHour.period}–${endHour.hour} ${endHour.period}`;
    }
  } else {
    // Single hour
    const hour12 = formatHour12(bestHour.hour);
    hourRange = `${hour12.hour} ${hour12.period}`;
  }
  
  const weekdayName = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][weekday];
  const message = `Your last 4 ${weekdayName}s peaked ${hourRange}. You're in your money hour now. 🔥`;
  
  await sendNotification("🔥 Peak Hour", message, `best-hours-${weekday}`);
  
  notificationState.lastBestHoursSent[weekday] = startOfToday;
  await saveNotificationState();
};

/**
 * Check and send streak notifications
 */
export const checkAndSendStreaks = async (): Promise<void> => {
  await loadNotificationState();
  
  const startOfToday = getStartOfDay();
  
  // Only check once per day
  if (notificationState.lastStreakNotificationSent === startOfToday) return;
  
  const streaks = getStreaks();
  
  let message: string | null = null;
  
  if (streaks.nightsOver100 >= CONFIG.STREAK_THRESHOLD_100) {
    message = `${streaks.nightsOver100} nights over $100! You're on fire! 🔥`;
  } else if (streaks.nightsOver75 >= CONFIG.STREAK_THRESHOLD_75) {
    message = `${streaks.nightsOver75} nights over $75! Keep it up! 📈`;
  }
  
  if (!message) return;
  
  await sendNotification("🔥 Streak Alert", message, "streak");
  
  notificationState.lastStreakNotificationSent = startOfToday;
  await saveNotificationState();
};

/**
 * Check and send milestone notifications
 */
export const checkAndSendMilestones = async (): Promise<void> => {
  await loadNotificationState();
  
  const milestones = getMilestones();
  
  // Check if we've hit a milestone
  for (const milestone of CONFIG.MILESTONES) {
    if (milestones.totalDeliveries >= milestone) {
      // Only notify if we haven't notified for this milestone yet
      if (notificationState.lastMilestoneReached !== milestone) {
        const message = `You've completed ${milestone} deliveries! 🎉`;
        await sendNotification("🎯 Milestone Reached", message, `milestone-${milestone}`);
        
        notificationState.lastMilestoneReached = milestone;
        notificationState.lastMilestoneNotificationSent = Date.now();
        await saveNotificationState();
        break; // Only notify for the highest milestone reached
      }
    }
  }
};

/**
 * Schedule weekly wrap notification for next Sunday night at configured time
 * IMPORTANT: Only schedules if user has usage history and conditions are met
 */
export const scheduleWeeklyWrap = async (): Promise<void> => {
  try {
    // CRITICAL: Check if user has usage history BEFORE scheduling
    if (!hasUsageHistory()) {
      console.log("[StatsNotifications] No usage history found, skipping weekly wrap schedule");
      return;
    }
    
    // Check AsyncStorage guard - only schedule if stored week !== current ISO week
    const lastWeek = await getLastWeeklyWrapWeek();
    const currentWeek = getISOWeekString();
    
    if (lastWeek === currentWeek) {
      console.log(`[StatsNotifications] Weekly wrap already sent for week ${currentWeek}, skipping schedule`);
      return;
    }
    
    // Check duplicate scheduling guard
    const alreadyScheduled = await getWeeklyWrapScheduledFlag();
    if (alreadyScheduled) {
      console.log("[StatsNotifications] Weekly wrap already scheduled (flag set), skipping duplicate schedule");
      return;
    }
    
    // Cancel any existing weekly-wrap notifications BEFORE scheduling
    const scheduledNotifications = await Notifications.getAllScheduledNotificationsAsync();
    for (const notification of scheduledNotifications) {
      if (notification.identifier === "weekly-wrap") {
        await Notifications.cancelScheduledNotificationAsync(notification.identifier);
        console.log(`[StatsNotifications] Cancelled existing weekly wrap notification: ${notification.identifier}`);
      }
    }
    
    // Calculate next Sunday at configured time (from CONFIG)
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0 = Sunday, 1 = Monday, etc.
    
    // Calculate days until next Sunday
    // Always schedule for NEXT Sunday (never same day to avoid immediate firing)
    let daysToSunday: number;
    if (dayOfWeek === 0) {
      // It's Sunday - always schedule for next Sunday
      daysToSunday = 7;
    } else {
      daysToSunday = 7 - dayOfWeek; // Days until next Sunday
    }
    
    const nextSunday = new Date(now);
    nextSunday.setDate(now.getDate() + daysToSunday);
    // Use configured hour from CONFIG (23 = 11pm), but keep minutes at 55 for consistency
    nextSunday.setHours(CONFIG.WEEKLY_WRAP_HOUR, 55, 0, 0);
    
    // CRITICAL: If computed time <= now, add 7 days to ensure it's always in the future
    // This prevents iOS from firing immediately on app open
    if (nextSunday.getTime() <= now.getTime()) {
      nextSunday.setDate(nextSunday.getDate() + 7);
      console.log("[StatsNotifications] Scheduled time was in the past, moved to next week");
    }
    
    // Get rolling 7-day summary for notification message (computed at schedule time)
    // Note: The actual summary will be computed when the notification fires
    const summary = getRolling7DaySummary();
    const message = summary
      ? `Last 7 days: $${summary.totalTips} tips in ${summary.hours} hours. Best night: ${summary.bestNight.day} ($${summary.bestNight.total}). Avg: $${summary.avgPerHour}/hr.`
      : "Your weekly stats are ready!";
    
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "📊 Weekly Wrap",
        body: message,
        sound: "default",
        priority: Notifications.AndroidNotificationPriority.HIGH,
        data: {
          type: "stats-notification",
          identifier: "weekly-wrap",
        },
      },
      trigger: {
        type: "date",
        date: nextSunday,
      },
      identifier: "weekly-wrap",
    });
    
    // Set the scheduled flag to prevent duplicate scheduling
    await setWeeklyWrapScheduledFlag(true);
    
    console.log(`[StatsNotifications] Scheduled weekly wrap for ${nextSunday.toISOString()} (${nextSunday.getTime() - now.getTime()}ms from now)`);
  } catch (error) {
    console.error("[StatsNotifications] Error scheduling weekly wrap:", error);
  }
};

/**
 * Hook called when route completes
 */
export const onRouteCompleted = async (routeId: string): Promise<void> => {
  console.log(`[StatsNotifications] Route completed: ${routeId}`);
  
  // Trigger nightly comparison and record chase checks
  await Promise.all([
    checkAndSendNightlyComparison(),
    checkAndSendRecordChase(),
  ]);
  
  // After first route completion, schedule weekly wrap if not already scheduled
  // This ensures new users get their first wrap-up scheduled after they start using the app
  const scheduledNotifications = await Notifications.getAllScheduledNotificationsAsync();
  const hasWeeklyWrap = scheduledNotifications.some(
    (n) => n.identifier === "weekly-wrap"
  );
  
  if (!hasWeeklyWrap) {
    const lastWeek = await getLastWeeklyWrapWeek();
    const currentWeek = getISOWeekString();
    
    // Only schedule if we haven't sent for this week
    if (lastWeek !== currentWeek) {
      console.log("[StatsNotifications] Route completed - scheduling weekly wrap for first-time user");
      await scheduleWeeklyWrap();
    }
  }
};

/**
 * Track first order of shift
 */
export const onFirstOrderOfShift = async (): Promise<void> => {
  await loadNotificationState();
  
  const startOfToday = getStartOfDay();
  
  // Only set if not already set today
  if (notificationState.firstOrderTimestamp && notificationState.firstOrderTimestamp >= startOfToday) {
    return;
  }
  
  notificationState.firstOrderTimestamp = Date.now();
  await saveNotificationState();
  
  console.log("[StatsNotifications] First order of shift tracked");
  
  // Schedule pace check for 60-90 minutes from now
  setTimeout(async () => {
    await checkAndSendPaceToGoal();
  }, CONFIG.PACE_CHECK_DELAY_MIN * 60 * 1000);
};

/**
 * Hook called when app becomes active
 * NO weekly wrap logic here - only re-scheduling if needed
 */
export const onAppActive = async (): Promise<void> => {
  console.log("[StatsNotifications] App active - checking best hours");
  // Only check best hours - NO weekly wrap logic here
  await checkAndSendBestHours();
  
  // Optionally check if we need to re-schedule (but don't send immediately)
  // CRITICAL: Only schedule if user has usage history
  if (!hasUsageHistory()) {
    console.log("[StatsNotifications] No usage history, skipping weekly wrap re-schedule on app active");
    return;
  }
  
  const lastWeek = await getLastWeeklyWrapWeek();
  const currentWeek = getISOWeekString();
  const scheduledNotifications = await Notifications.getAllScheduledNotificationsAsync();
  const hasWeeklyWrap = scheduledNotifications.some(
    (n) => n.identifier === "weekly-wrap"
  );
  
  // Only re-schedule if no schedule exists and we haven't sent for this week
  if (!hasWeeklyWrap && lastWeek !== currentWeek) {
    console.log("[StatsNotifications] No weekly wrap scheduled, scheduling now");
    await scheduleWeeklyWrap();
  }
};

/**
 * Initialize stats notifications (call on app start)
 * NO immediate weekly wrap triggers - only scheduling
 * CRITICAL: Only schedules if user has usage history
 */
export const initializeStatsNotifications = async (): Promise<void> => {
  await loadNotificationState();
  
  // Set up notification received handler to mark weekly wrap as sent when it fires
  // This only runs when the notification is actually received (not on app open)
  Notifications.addNotificationReceivedListener(async (notification) => {
    const identifier = notification.request.content.data?.identifier;
    if (identifier === "weekly-wrap") {
      await markWeeklyWrapSent();
      console.log("[StatsNotifications] Weekly wrap notification received, marked as sent");
    }
  });
  
  // Dev mode: Only fire weekly wrap immediately if explicitly enabled
  // This is gated behind both __DEV__ AND the flag, so normal dev reloads won't trigger it
  if (__DEV__ && ENABLE_DEV_WEEKLY_WRAP) {
    console.log("[StatsNotifications] DEV MODE: Firing weekly wrap immediately (dev mode enabled)");
    const summary = getRolling7DaySummary();
    if (summary) {
      const message = `Last 7 days: $${summary.totalTips} tips in ${summary.hours} hours. Best night: ${summary.bestNight.day} ($${summary.bestNight.total}). Avg: $${summary.avgPerHour}/hr.`;
      // Directly use Notifications.scheduleNotificationAsync here to control the sound property
      await Notifications.scheduleNotificationAsync({
        content: {
          title: "📊 Weekly Wrap",
          body: message,
          sound: "default",
          priority: Notifications.AndroidNotificationPriority.HIGH,
          data: {
            type: "stats-notification",
            identifier: "weekly-wrap",
          },
        },
        trigger: null,
      });
      await markWeeklyWrapSent();
    }
    return; // Exit early in dev mode to avoid scheduling
  }
  
  // CRITICAL: Check usage history BEFORE any scheduling logic
  // Brand new users should NOT get weekly wrap notifications
  if (!hasUsageHistory()) {
    console.log("[StatsNotifications] No usage history found on app start, skipping weekly wrap scheduling");
    // Clear any existing scheduled notifications for new users
    const scheduledNotifications = await Notifications.getAllScheduledNotificationsAsync();
    for (const notification of scheduledNotifications) {
      if (notification.identifier === "weekly-wrap") {
        await Notifications.cancelScheduledNotificationAsync(notification.identifier);
        console.log(`[StatsNotifications] Cancelled weekly wrap notification for new user: ${notification.identifier}`);
      }
    }
    // Clear the scheduled flag
    await setWeeklyWrapScheduledFlag(false);
    console.log("[StatsNotifications] Initialized (no usage history)");
    return;
  }
  
  // Get the current week and last sent week
  const currentWeek = getISOWeekString();
  const lastWeek = await getLastWeeklyWrapWeek();
  
  // Check if a schedule exists
  const scheduledNotifications = await Notifications.getAllScheduledNotificationsAsync();
  const hasWeeklyWrap = scheduledNotifications.some(
    (n) => n.identifier === "weekly-wrap"
  );
  
  // Only schedule if:
  // 1. No schedule exists, AND
  // 2. We haven't sent for this week (stored week !== current week)
  if (!hasWeeklyWrap && lastWeek !== currentWeek) {
    await scheduleWeeklyWrap();
  } else if (hasWeeklyWrap) {
    // Verify the scheduled notification is in the future
    const weeklyWrapNotification = scheduledNotifications.find(
      (n) => n.identifier === "weekly-wrap"
    );
    
    if (weeklyWrapNotification && weeklyWrapNotification.trigger && "date" in weeklyWrapNotification.trigger) {
      const scheduledDate = new Date(weeklyWrapNotification.trigger.date);
      const now = new Date();
      
      // If scheduled time is in the past, cancel and reschedule (only if user has usage history)
      if (scheduledDate.getTime() <= now.getTime()) {
        console.log("[StatsNotifications] Scheduled weekly wrap is in the past, cancelling and rescheduling");
        await Notifications.cancelScheduledNotificationAsync(weeklyWrapNotification.identifier);
        await setWeeklyWrapScheduledFlag(false); // Clear flag before rescheduling
        if (lastWeek !== currentWeek) {
          await scheduleWeeklyWrap();
        }
      }
    }
  }
  
  console.log("[StatsNotifications] Initialized");
};
