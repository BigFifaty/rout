import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTipHistoryStore } from "../state/tip-history-store";
import { useSettingsStore } from "../state/settings-store";
import {
  getTodayWeekdayComparison,
  getRecordChaseInfo,
  getPaceToGoal,
  getBestHours,
  getStreaks,
  getMilestones,
  getWeeklySummary,
  getStartOfDay,
  CONFIG,
} from "../utils/stats-analytics";

const STORAGE_KEY = "rout-stats-notifications-state";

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
        sound: true,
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
  
  const bestHour = topHours[0];
  const hourRange = topHours.length > 1 
    ? `${topHours[topHours.length - 1].hour}-${bestHour.hour} PM`
    : `${bestHour.hour} PM`;
  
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
 * Check and send weekly wrap notification
 */
export const checkAndSendWeeklyWrap = async (): Promise<void> => {
  await loadNotificationState();
  
  const now = Date.now();
  const oneWeekAgo = now - 7 * 24 * 60 * 60 * 1000;
  
  // Only send once per week
  if (notificationState.lastWeeklyWrapSent && notificationState.lastWeeklyWrapSent > oneWeekAgo) {
    return;
  }
  
  const summary = getWeeklySummary();
  if (!summary) return;
  
  const message = `Last week: $${summary.totalTips} tips in ${summary.hours} hours. Best night: ${summary.bestNight.day} ($${summary.bestNight.total}). Avg: $${summary.avgPerHour}/hr.`;
  
  await sendNotification("📊 Weekly Wrap", message, "weekly-wrap");
  
  notificationState.lastWeeklyWrapSent = now;
  await saveNotificationState();
};

/**
 * Schedule weekly wrap notification for next Sunday night
 */
export const scheduleWeeklyWrap = async (): Promise<void> => {
  try {
    const now = new Date();
    const dayOfWeek = now.getDay();
    // If it's Sunday and before 11pm, schedule for tonight. Otherwise, schedule for next Sunday.
    let daysToSunday: number;
    if (dayOfWeek === 0 && now.getHours() < CONFIG.WEEKLY_WRAP_HOUR) {
      daysToSunday = 0; // Same day (tonight)
    } else if (dayOfWeek === 0) {
      daysToSunday = 7; // Next Sunday (already past 11pm today)
    } else {
      daysToSunday = 7 - dayOfWeek; // Days until next Sunday
    }
    
    const nextSunday = new Date(now);
    nextSunday.setDate(now.getDate() + daysToSunday);
    nextSunday.setHours(CONFIG.WEEKLY_WRAP_HOUR, 0, 0, 0);
    
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "📊 Weekly Wrap",
        body: "Your weekly stats are ready!",
        sound: true,
        priority: Notifications.AndroidNotificationPriority.HIGH,
        data: {
          type: "stats-notification",
          identifier: "weekly-wrap-scheduled",
        },
      },
      trigger: {
        date: nextSunday,
      },
    });
    
    console.log(`[StatsNotifications] Scheduled weekly wrap for ${nextSunday.toISOString()}`);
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
 */
export const onAppActive = async (): Promise<void> => {
  console.log("[StatsNotifications] App active - checking best hours");
  await checkAndSendBestHours();
};

/**
 * Initialize stats notifications (call on app start)
 */
export const initializeStatsNotifications = async (): Promise<void> => {
  await loadNotificationState();
  
  // Schedule weekly wrap if not already scheduled
  const scheduledNotifications = await Notifications.getAllScheduledNotificationsAsync();
  const hasWeeklyWrap = scheduledNotifications.some(
    (n) => n.content.data?.identifier === "weekly-wrap-scheduled"
  );
  
  if (!hasWeeklyWrap) {
    await scheduleWeeklyWrap();
  }
  
  // Check for weekly wrap if it's Sunday night (end of week)
  const now = new Date();
  if (now.getDay() === CONFIG.WEEKLY_WRAP_DAY && now.getHours() === CONFIG.WEEKLY_WRAP_HOUR) {
    await checkAndSendWeeklyWrap();
  }
  
  console.log("[StatsNotifications] Initialized");
};

