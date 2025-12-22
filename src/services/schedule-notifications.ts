import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { ScheduleEntry } from "../state/schedule-store";

const NOTIFICATION_ID_PREFIX = "shift-reminder";

// Guard to prevent concurrent scheduling
let isScheduling: boolean = false;

/**
 * Calculate the next occurrence of a day+time combination
 * @param dayOfWeek - Day of week (0-6, Sunday=0)
 * @param startTime - Time in HH:MM format (24-hour)
 * @returns Date object for the next occurrence, or null if invalid
 */
export const calculateNextOccurrence = (
  dayOfWeek: number,
  startTime: string
): Date | null => {
  try {
    const [hours, minutes] = startTime.split(":").map(Number);
    if (isNaN(hours) || isNaN(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
      console.error("[ScheduleNotifications] Invalid time format:", startTime);
      return null;
    }

    const now = new Date();
    const currentDay = now.getDay();
    const currentHour = now.getHours();
    const currentMinute = now.getMinutes();

    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/a3b6ab55-5801-4a62-a515-2b69d361d07c',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'schedule-notifications.ts:27',message:'calculateNextOccurrence entry',data:{dayOfWeek,startTime,currentDay,currentHour,currentMinute,nowTime:now.getTime()},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'B'})}).catch(()=>{});
    // #endregion

    // Calculate days until target day
    let daysUntilTarget = dayOfWeek - currentDay;
    if (daysUntilTarget < 0) {
      daysUntilTarget += 7; // Next week
    }

    // Create target date
    const targetDate = new Date(now);
    targetDate.setDate(now.getDate() + daysUntilTarget);
    targetDate.setHours(hours, minutes, 0, 0);

    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/a3b6ab55-5801-4a62-a515-2b69d361d07c',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'schedule-notifications.ts:42',message:'Before time check',data:{daysUntilTarget,targetDateTime:targetDate.getTime(),nowTime:now.getTime(),targetDateISO:targetDate.toISOString()},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'B'})}).catch(()=>{});
    // #endregion

    // If the target time has already passed today (or it's today and time passed), schedule for next week
    if (
      (daysUntilTarget === 0 && (currentHour > hours || (currentHour === hours && currentMinute >= minutes))) ||
      targetDate.getTime() <= now.getTime()
    ) {
      targetDate.setDate(targetDate.getDate() + 7);
      // #region agent log
      fetch('http://127.0.0.1:7242/ingest/a3b6ab55-5801-4a62-a515-2b69d361d07c',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'schedule-notifications.ts:48',message:'Scheduled for next week',data:{targetDateTime:targetDate.getTime(),targetDateISO:targetDate.toISOString()},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'B'})}).catch(()=>{});
      // #endregion
    }

    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/a3b6ab55-5801-4a62-a515-2b69d361d07c',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'schedule-notifications.ts:51',message:'calculateNextOccurrence return',data:{targetDateTime:targetDate.getTime(),targetDateISO:targetDate.toISOString(),nowTime:now.getTime(),isFuture:targetDate.getTime()>now.getTime()},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'B'})}).catch(()=>{});
    // #endregion

    return targetDate;
  } catch (error) {
    console.error("[ScheduleNotifications] Error calculating next occurrence:", error);
    return null;
  }
};

/**
 * Schedule shift reminder notification for the NEXT upcoming shift only
 * @param entries - Array of schedule entries
 * @param minutesBefore - Minutes before shift start to send notification (30 or 60)
 */
export const scheduleShiftReminders = async (
  entries: ScheduleEntry[],
  minutesBefore: number
): Promise<void> => {
  // Prevent concurrent scheduling
  if (isScheduling) {
    console.warn("[ScheduleNotifications] Already scheduling reminders, skipping duplicate call");
    return;
  }
  
  isScheduling = true;
  
  try {
    const now = Date.now();
    const nowDate = new Date(now);
    
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/a3b6ab55-5801-4a62-a515-2b69d361d07c',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'schedule-notifications.ts:78',message:'scheduleShiftReminders entry - NEXT SHIFT ONLY',data:{entriesCount:entries.length,entries:entries.map(e=>({id:e.id,dayOfWeek:e.dayOfWeek,startTime:e.startTime})),minutesBefore,nowISO:nowDate.toISOString()},timestamp:Date.now(),sessionId:'debug-session',runId:'run4',hypothesisId:'L'})}).catch(()=>{});
    // #endregion
    
    console.log(`[ScheduleNotifications] Finding next upcoming shift from ${entries.length} entry(ies) with ${minutesBefore} minutes before`);
    
    // Cancel all existing shift reminders first
    await cancelAllShiftReminders();
    
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/a3b6ab55-5801-4a62-a515-2b69d361d07c',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'schedule-notifications.ts:88',message:'After cancelAllShiftReminders',data:{entriesCount:entries.length},timestamp:Date.now(),sessionId:'debug-session',runId:'run4',hypothesisId:'L'})}).catch(()=>{});
    // #endregion
    
    // Build list of candidate shifts
    interface CandidateShift {
      entry: ScheduleEntry;
      shiftStart: Date;
      notifyAt: Date;
    }
    
    const candidates: CandidateShift[] = [];
    
    for (const entry of entries) {
      // Calculate next occurrence of shift start time
      const shiftStart = calculateNextOccurrence(entry.dayOfWeek, entry.startTime);
      if (!shiftStart) {
        console.warn(
          `[ScheduleNotifications] Could not calculate next occurrence for entry ${entry.id}`
        );
        continue;
      }

      // Calculate notification time (shift start - minutesBefore)
      const notifyAt = new Date(shiftStart);
      notifyAt.setMinutes(notifyAt.getMinutes() - minutesBefore);

      // Discard if notification time is in the past
      if (notifyAt.getTime() <= now) {
        // #region agent log
        fetch('http://127.0.0.1:7242/ingest/a3b6ab55-5801-4a62-a515-2b69d361d07c',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'schedule-notifications.ts:110',message:'Discarding candidate - notifyAt in past',data:{entryId:entry.id,dayOfWeek:entry.dayOfWeek,startTime:entry.startTime,shiftStartISO:shiftStart.toISOString(),notifyAtISO:notifyAt.toISOString(),nowISO:nowDate.toISOString(),timeDiffMs:notifyAt.getTime()-now},timestamp:Date.now(),sessionId:'debug-session',runId:'run4',hypothesisId:'L'})}).catch(()=>{});
        // #endregion
        console.log(
          `[ScheduleNotifications] Discarding entry ${entry.id}: notification time is in the past (${notifyAt.toISOString()})`
        );
        continue;
      }

      candidates.push({ entry, shiftStart, notifyAt });
    }

    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/a3b6ab55-5801-4a62-a515-2b69d361d07c',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'schedule-notifications.ts:120',message:'Candidates built',data:{candidatesCount:candidates.length,candidates:candidates.map(c=>({entryId:c.entry.id,dayOfWeek:c.entry.dayOfWeek,startTime:c.entry.startTime,shiftStartISO:c.shiftStart.toISOString(),notifyAtISO:c.notifyAt.toISOString()}))},timestamp:Date.now(),sessionId:'debug-session',runId:'run4',hypothesisId:'L'})}).catch(()=>{});
    // #endregion

    // If no valid candidates, exit cleanly
    if (candidates.length === 0) {
      console.log(`[ScheduleNotifications] No valid upcoming shifts found, not scheduling any notifications`);
      return;
    }

    // Sort candidates by notifyAt ascending (earliest first)
    candidates.sort((a, b) => a.notifyAt.getTime() - b.notifyAt.getTime());

    // Select ONLY the earliest candidate (next upcoming shift)
    const nextShift = candidates[0];
    
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/a3b6ab55-5801-4a62-a515-2b69d361d07c',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'schedule-notifications.ts:135',message:'Selected next shift',data:{entryId:nextShift.entry.id,dayOfWeek:nextShift.entry.dayOfWeek,startTime:nextShift.entry.startTime,shiftStartISO:nextShift.shiftStart.toISOString(),notifyAtISO:nextShift.notifyAt.toISOString(),nowISO:nowDate.toISOString(),minutesUntilNotification:(nextShift.notifyAt.getTime()-now)/(60*1000),totalCandidates:candidates.length},timestamp:Date.now(),sessionId:'debug-session',runId:'run4',hypothesisId:'L'})}).catch(()=>{});
    // #endregion

    // Format day name for notification body
    const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const dayName = dayNames[nextShift.entry.dayOfWeek];
    
    // Format time for notification body (12-hour format)
    const [hours, minutes] = nextShift.entry.startTime.split(":").map(Number);
    const ampm = hours >= 12 ? "PM" : "AM";
    const displayHours = hours % 12 || 12;
    const timeString = `${displayHours}:${minutes.toString().padStart(2, "0")} ${ampm}`;

    // Create stable notification identifier
    const identifier = `${NOTIFICATION_ID_PREFIX}-next-shift`;

    try {
      // Schedule ONE notification for the next upcoming shift
      await Notifications.scheduleNotificationAsync({
        identifier,
        content: {
          title: "Shift Starting Soon",
          body: `Your shift starts in ${minutesBefore} minutes (${dayName} at ${timeString})`,
          sound: true,
          priority: Notifications.AndroidNotificationPriority.HIGH,
          data: {
            type: "shift-reminder",
            entryId: nextShift.entry.id,
            dayOfWeek: nextShift.entry.dayOfWeek,
            startTime: nextShift.entry.startTime,
          },
          ...(Platform.OS === "android" && { channelId: "shift-reminders" }),
        },
        trigger: {
          date: nextShift.notifyAt,
        } as Notifications.NotificationTriggerInput,
      });

      // #region agent log
      fetch('http://127.0.0.1:7242/ingest/a3b6ab55-5801-4a62-a515-2b69d361d07c',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'schedule-notifications.ts:170',message:'Notification scheduled - NEXT SHIFT ONLY',data:{identifier,entryId:nextShift.entry.id,dayName,timeString,shiftStartISO:nextShift.shiftStart.toISOString(),notifyAtISO:nextShift.notifyAt.toISOString(),minutesUntilNotification:(nextShift.notifyAt.getTime()-now)/(60*1000)},timestamp:Date.now(),sessionId:'debug-session',runId:'run4',hypothesisId:'L'})}).catch(()=>{});
      // #endregion
      
      const minutesUntil = Math.round((nextShift.notifyAt.getTime() - now) / (60 * 1000));
      console.log(
        `[ScheduleNotifications] ✅ Scheduled reminder for NEXT shift: ${dayName} at ${timeString} ` +
        `(notification at ${nextShift.notifyAt.toISOString()}, ${minutesUntil} minutes from now, ` +
        `device local time: ${nextShift.notifyAt.toLocaleString()})`
      );
    } catch (error) {
      // #region agent log
      fetch('http://127.0.0.1:7242/ingest/a3b6ab55-5801-4a62-a515-2b69d361d07c',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'schedule-notifications.ts:178',message:'Error scheduling notification',data:{error:String(error),entryId:nextShift.entry.id},timestamp:Date.now(),sessionId:'debug-session',runId:'run4',hypothesisId:'L'})}).catch(()=>{});
      // #endregion
      console.error(
        `[ScheduleNotifications] Error scheduling notification for entry ${nextShift.entry.id}:`,
        error
      );
    }
  } catch (error) {
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/a3b6ab55-5801-4a62-a515-2b69d361d07c',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'schedule-notifications.ts:186',message:'scheduleShiftReminders ERROR',data:{error:String(error)},timestamp:Date.now(),sessionId:'debug-session',runId:'run4',hypothesisId:'L'})}).catch(()=>{});
    // #endregion
    console.error("[ScheduleNotifications] Error scheduling shift reminders:", error);
  } finally {
    isScheduling = false;
  }
};

/**
 * Cancel all scheduled shift reminder notifications
 */
export const cancelAllShiftReminders = async (): Promise<void> => {
  try {
    const scheduledNotifications = await Notifications.getAllScheduledNotificationsAsync();
    let cancelledCount = 0;
    
    for (const notification of scheduledNotifications) {
      if (notification.identifier.startsWith(NOTIFICATION_ID_PREFIX)) {
        try {
          await Notifications.cancelScheduledNotificationAsync(notification.identifier);
          cancelledCount++;
          console.log(`[ScheduleNotifications] Cancelled notification: ${notification.identifier}`);
        } catch (error) {
          console.error(`[ScheduleNotifications] Error cancelling notification ${notification.identifier}:`, error);
        }
      }
    }
    
    console.log(`[ScheduleNotifications] Cancelled ${cancelledCount} shift reminder notification(s)`);
  } catch (error) {
    console.error("[ScheduleNotifications] Error cancelling shift reminders:", error);
  }
};

// Guard to ensure initialization only runs once per app session
let hasInitialized = false;

/**
 * List all pending shift reminder notifications (debug helper)
 */
export const listPendingShiftReminders = async (): Promise<Notifications.NotificationRequest[]> => {
  try {
    const scheduledNotifications = await Notifications.getAllScheduledNotificationsAsync();
    const shiftReminders = scheduledNotifications.filter(
      (n) => n.identifier.startsWith(NOTIFICATION_ID_PREFIX)
    );
    
    console.log(`[ScheduleNotifications] Found ${shiftReminders.length} pending shift reminder(s):`);
    shiftReminders.forEach((notification) => {
      const trigger = notification.trigger as any;
      const triggerDate = trigger?.date ? new Date(trigger.date) : null;
      const now = new Date();
      const minutesUntil = triggerDate 
        ? Math.round((triggerDate.getTime() - now.getTime()) / (60 * 1000))
        : null;
      
      console.log(
        `  - ${notification.identifier}: ` +
        `title="${notification.content.title}", ` +
        `trigger=${triggerDate ? triggerDate.toISOString() : 'null'}, ` +
        `minutesUntil=${minutesUntil !== null ? minutesUntil : 'N/A'}`
      );
    });
    
    return shiftReminders;
  } catch (error) {
    console.error("[ScheduleNotifications] Error listing pending reminders:", error);
    return [];
  }
};

/**
 * Reschedule shift reminders based on current schedule entries
 * Can be called after schedule save/edit/remove to ensure notifications are up to date
 */
export const rescheduleShiftReminders = async (): Promise<void> => {
  try {
    const { useScheduleStore } = await import("../state/schedule-store");
    const { useSettingsStore } = await import("../state/settings-store");
    
    const scheduleStore = useScheduleStore.getState();
    const settingsStore = useSettingsStore.getState();
    
    const entries = scheduleStore.entries;
    const minutesBefore = settingsStore.scheduleNotificationMinutesBefore ?? scheduleStore.notificationMinutesBefore ?? 30;

    // If minutesBefore is null, notifications are OFF - cancel existing and return
    if (minutesBefore === null) {
      console.log("[ScheduleNotifications] Shift reminders are OFF, cancelling existing reminders");
      await cancelAllShiftReminders();
      return;
    }

    if (entries.length > 0) {
      console.log(`[ScheduleNotifications] Rescheduling reminders for ${entries.length} schedule entry(ies)`);
      await scheduleShiftReminders(entries, minutesBefore);
      
      // Debug: List pending notifications after scheduling
      await listPendingShiftReminders();
    } else {
      console.log("[ScheduleNotifications] No schedule entries found, cancelling all reminders");
      await cancelAllShiftReminders();
    }
  } catch (error) {
    console.error("[ScheduleNotifications] Error rescheduling shift reminders:", error);
  }
};

/**
 * Initialize schedule notifications on app start
 * Reschedules notifications based on current schedule entries
 * 
 * CRITICAL: This function MUST only be called during app startup.
 * It will only execute once per app session to prevent duplicate scheduling.
 */
export const initializeScheduleNotifications = async (): Promise<void> => {
  // Hard guard: only allow initialization once per app session
  if (hasInitialized) {
    console.warn("[ScheduleNotifications] Initialization already completed this session, skipping");
    return;
  }
  
  try {
    const { useScheduleStore } = await import("../state/schedule-store");
    const { useSettingsStore } = await import("../state/settings-store");
    
    const scheduleStore = useScheduleStore.getState();
    const settingsStore = useSettingsStore.getState();
    
    const entries = scheduleStore.entries;
    const minutesBefore = settingsStore.scheduleNotificationMinutesBefore ?? scheduleStore.notificationMinutesBefore ?? 30;

    // If minutesBefore is null, notifications are OFF - don't schedule
    if (minutesBefore === null) {
      console.log("[ScheduleNotifications] Shift reminders are OFF, skipping initialization");
      hasInitialized = true;
      return;
    }

    if (entries.length > 0) {
      console.log(`[ScheduleNotifications] Initializing ${entries.length} schedule entry(ies) on app start`);
      await scheduleShiftReminders(entries, minutesBefore);
      
      // Debug: List pending notifications after scheduling
      await listPendingShiftReminders();
      
      hasInitialized = true;
    } else {
      console.log("[ScheduleNotifications] No schedule entries found, skipping initialization");
      hasInitialized = true; // Mark as initialized even if no entries
    }
  } catch (error) {
    console.error("[ScheduleNotifications] Error initializing schedule notifications:", error);
    // Don't mark as initialized on error, allow retry on next app start
  }
};
