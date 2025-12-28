import React, { useMemo, useRef, useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Platform,
  Animated,
  Easing,
  Alert,
  Image,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { useShiftStore } from "../state/shift-store";
import { useDeliveryStore } from "../state/delivery-store";
import { useTipHistoryStore } from "../state/tip-history-store";
import { useMileageStore } from "../state/mileage-store";
import { useSettingsStore, HERO_THEMES, isProActive } from "../state/settings-store";
import { getAllReferencedPhotos, deleteInternalPhotoFile } from "../utils/photo-cleanup";
import * as MediaLibrary from "expo-media-library";
import { startOfDay, endOfDay, isToday, subDays } from "date-fns";
import Svg, { Circle } from "react-native-svg";
import * as Haptics from "expo-haptics";
import AsyncStorage from "@react-native-async-storage/async-storage";
import ProPaywallModal from "../components/ProPaywallModal";
import ScheduleScannerModal from "../components/ScheduleScannerModal";
import ScheduleConfirmationScreen from "../components/ScheduleConfirmationScreen";
import ScheduleViewerModal from "../components/ScheduleViewerModal";
import { useScheduleStore } from "../state/schedule-store";

// Format money helper
const formatMoney = (n: number | null | undefined): string => {
  if (n === null || n === undefined) return "N/A";
  return `$${Number(n).toFixed(2)}`;
};

// Format time helper (timestamp to HH:MM AM/PM)
const formatTime = (timestamp: number): string => {
  const date = new Date(timestamp);
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const ampm = hours >= 12 ? "PM" : "AM";
  const displayHours = hours % 12 || 12;
  const displayMinutes = minutes.toString().padStart(2, "0");
  return `${displayHours}:${displayMinutes} ${ampm}`;
};

// Format duration helper (milliseconds to hours:minutes)
const formatDuration = (ms: number): string => {
  const hours = Math.floor(ms / (60 * 60 * 1000));
  const minutes = Math.floor((ms % (60 * 60 * 1000)) / (60 * 1000));
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
};

// Format idle time helper (milliseconds to human-readable)
const formatIdleTime = (ms: number): string => {
  const hours = Math.floor(ms / (60 * 60 * 1000));
  const minutes = Math.floor((ms % (60 * 60 * 1000)) / (60 * 1000));
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m`;
  }
  return "< 1m";
};

const SHIFT_INACTIVITY_THRESHOLD_MS = 6 * 60 * 60 * 1000;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * Get today's shift (active or most recent finalized)
 * Prioritizes active shift regardless of date, then falls back to finalized shifts from today
 */
const getTodayShift = (
  shifts: ReturnType<typeof useShiftStore.getState>["shifts"],
  getActiveShift: () => ReturnType<typeof useShiftStore.getState>["shifts"][0] | null
) => {
  // First check for active shift - always prioritize active shift
  const activeShift = getActiveShift();
  if (activeShift) {
    return activeShift;
  }

  // Then check for most recent finalized shift from today
  const now = Date.now();
  const todayStart = startOfDay(now).getTime();
  const todayEnd = endOfDay(now).getTime();

  const todayShifts = shifts.filter((shift) => {
    const shiftStart = shift.startTime;
    const shiftEnd = shift.endTime || now;
    return shiftStart >= todayStart && shiftStart <= todayEnd;
  });

  if (todayShifts.length > 0) {
    // Return most recent shift (shifts are sorted newest first)
    return todayShifts[0];
  }

  return null;
};

/**
 * Get yesterday's shift (most recent finalized shift from yesterday)
 * Also handles dummy data by checking for routes from yesterday even if no shift exists
 */
const getYesterdayShift = (
  shifts: ReturnType<typeof useShiftStore.getState>["shifts"],
  routeHistory?: ReturnType<typeof useDeliveryStore.getState>["routeHistory"]
) => {
  const now = Date.now();
  const yesterday = subDays(now, 1);
  const yesterdayStart = startOfDay(yesterday).getTime();
  const yesterdayEnd = endOfDay(yesterday).getTime();

  const yesterdayShifts = shifts.filter((shift) => {
    const shiftStart = shift.startTime;
    return shiftStart >= yesterdayStart && shiftStart <= yesterdayEnd;
  });

  if (yesterdayShifts.length > 0) {
    // Return most recent shift from yesterday (shifts are sorted newest first)
    return yesterdayShifts[0];
  }

  // For dummy data: if no shift exists but routes exist from yesterday, create a virtual shift
  if (routeHistory) {
    const yesterdayRoutes = routeHistory.filter((route) => {
      const routeTime = route.completedAt || route.createdAt;
      return routeTime >= yesterdayStart && routeTime <= yesterdayEnd;
    });

    if (yesterdayRoutes.length > 0) {
      // Create a virtual shift object for yesterday's routes
      return {
        id: `virtual-yesterday-${yesterdayStart}`,
        startTime: yesterdayStart,
        endTime: yesterdayEnd,
        routeIds: yesterdayRoutes.map((r) => r.id),
        finalized: true,
      };
    }
  }

  return null;
};

/**
 * Clean up photos for a specific shift
 * Uses the existing bulkDeletePhotos logic but scoped to shift routes
 */
const cleanupShiftPhotos = async (shift: ReturnType<typeof getTodayShift>) => {
  if (!shift) return { deleted: 0, failed: 0 };

  const shiftRouteIds = new Set(shift.routeIds);

  // Get all photos
  const allPhotos = await getAllReferencedPhotos();

  // Filter photos that belong to routes in this shift
  const shiftPhotos = allPhotos.filter((photo) => {
    if (!photo.routeId) return false;
    return shiftRouteIds.has(photo.routeId);
  });

  if (shiftPhotos.length === 0) {
    return { deleted: 0, failed: 0 };
  }

  // Separate screenshots from camera photos
  const screenshotsToDelete = shiftPhotos.filter(
    (photo) => photo.photoSource === 'screenshot' && photo.photoAssetIdentifier && Platform.OS === 'ios'
  );

  // Batch delete screenshot assets if any
  if (screenshotsToDelete.length > 0) {
    try {
      const { status } = await MediaLibrary.getPermissionsAsync();
      if (status === 'granted') {
        const screenshotIdentifiers = screenshotsToDelete
          .map((photo) => photo.photoAssetIdentifier!)
          .filter((id) => id);

        if (screenshotIdentifiers.length > 0) {
          try {
            const assets = await MediaLibrary.getAssetsAsync({
              first: 10000,
              mediaType: MediaLibrary.MediaType.photo,
              sortBy: MediaLibrary.SortBy.creationTime,
            });

            const assetsToDelete = assets.assets.filter((asset) =>
              screenshotIdentifiers.includes(asset.id)
            );

            if (assetsToDelete.length > 0) {
              await MediaLibrary.deleteAssetsAsync(assetsToDelete);
              console.log(`[DailySummary] Batch deleted ${assetsToDelete.length} screenshot(s) from Photos library`);
            }
          } catch (batchDeleteError) {
            console.warn(`[DailySummary] Error batch deleting screenshot assets:`, batchDeleteError);
          }
        }
      }
    } catch (error) {
      console.warn(`[DailySummary] Error checking Photos library permission:`, error);
    }
  }

  // Delete internal files for all photos (screenshots and camera photos)
  let deleted = 0;
  let failed = 0;

  for (const photo of shiftPhotos) {
    const success = await deleteInternalPhotoFile(photo.uri);
    if (success) {
      deleted++;
    } else {
      failed++;
    }
  }

  return { deleted, failed };
};

export default function DailySummaryScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const shifts = useShiftStore((s) => s.shifts);
  const getActiveShift = useShiftStore((s) => s.getActiveShift);
  const finalizeShift = useShiftStore((s) => s.finalizeShift);
  const routeHistory = useDeliveryStore((s) => s.routeHistory);
  const tipEntries = useTipHistoryStore((s) => s.entries);
  const routeMilesById = useMileageStore((s) => s.routeMilesById);

  // Theme integration
  const { heroThemeId, mileageRate } = useSettingsStore();
  const isPro = isProActive();
  const effectiveThemeId = isPro ? heroThemeId : "rout-blue";
  const currentTheme = HERO_THEMES.find((t) => t.id === effectiveThemeId) || HERO_THEMES[0];
  const activeColor = currentTheme.colors.iconGlow;

  // Get today's shift - prioritize active shift, then fall back to finalized from today
  const todayShift = useMemo(
    () => getTodayShift(shifts, getActiveShift),
    [shifts, getActiveShift]
  );

  // Get yesterday's shift for comparison
  const yesterdayShift = useMemo(
    () => getYesterdayShift(shifts, routeHistory),
    [shifts, routeHistory]
  );

  // Live update timer for active shifts (updates idle time and duration)
  const [liveUpdate, setLiveUpdate] = useState(0);
  useEffect(() => {
    if (!todayShift) return;
    const isActive = !todayShift.finalized && todayShift.endTime === null;
    if (!isActive) return;
    
    const interval = setInterval(() => {
      setLiveUpdate((prev) => prev + 1);
    }, 1000); // Update every second for live metrics
    
    return () => clearInterval(interval);
  }, [todayShift?.id]);

  // Tooltip state for broom icon
  const [showBroomTooltip, setShowBroomTooltip] = useState(false);
  const broomTooltipTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const tooltipOpacity = useRef(new Animated.Value(0)).current;
  const tooltipScale = useRef(new Animated.Value(0.9)).current;
  const overlayOpacity = useRef(new Animated.Value(0)).current;

  // Pro paywall state
  const [showPaywall, setShowPaywall] = useState(false);

  // Schedule scanner state
  const [showScheduleScanner, setShowScheduleScanner] = useState(false);
  const [showScheduleConfirmation, setShowScheduleConfirmation] = useState(false);
  const [showScheduleViewer, setShowScheduleViewer] = useState(false);
  const [parsedScheduleEntries, setParsedScheduleEntries] = useState<{ dayOfWeek: number; startTime: string }[]>([]);
  
  // Check if schedule exists
  const scheduleStore = useScheduleStore();
  const hasSchedule = scheduleStore.hasSchedule();
  
  // #region agent log
  React.useEffect(() => {
    fetch('http://127.0.0.1:7242/ingest/a3b6ab55-5801-4a62-a515-2b69d361d07c',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'DailySummaryScreen.tsx:242',message:'hasSchedule computed',data:{hasSchedule,entriesCount:scheduleStore.entries.length,hasImage:!!scheduleStore.scheduleImageUri},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'E'})}).catch(()=>{});
  }, [hasSchedule, scheduleStore.entries.length, scheduleStore.scheduleImageUri]);
  // #endregion

  // ProPill badge for Pro-locked features
  const ProPill = () => (
    <View className="ml-2 px-2 py-0.5 rounded-full" style={{ backgroundColor: activeColor }}>
      <Text className="text-[#0F1112] text-[10px] font-bold tracking-wide">
        PRO
      </Text>
    </View>
  );

  const dismissBroomTooltip = async () => {
    if (broomTooltipTimeoutRef.current) {
      clearTimeout(broomTooltipTimeoutRef.current);
      broomTooltipTimeoutRef.current = null;
    }
    
    // Animate out
    Animated.parallel([
      Animated.timing(tooltipOpacity, {
        toValue: 0,
        duration: 200,
        easing: Easing.ease,
        useNativeDriver: true,
      }),
      Animated.timing(tooltipScale, {
        toValue: 0.9,
        duration: 200,
        easing: Easing.ease,
        useNativeDriver: true,
      }),
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 200,
        easing: Easing.ease,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setShowBroomTooltip(false);
    });
    
    try {
      await AsyncStorage.setItem("rout.broomTooltip.shown", "true");
    } catch (error) {
      console.error("[DailySummary] Error saving broom tooltip flag:", error);
    }
  };

  const showTooltip = () => {
    setShowBroomTooltip(true);
    // Animate in
    Animated.parallel([
      Animated.timing(tooltipOpacity, {
        toValue: 1,
        duration: 250,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(tooltipScale, {
        toValue: 1,
        duration: 250,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(overlayOpacity, {
        toValue: 1,
        duration: 250,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
    ]).start();
  };

  // Check if broom tooltip should be shown on mount (Pro users only)
  useEffect(() => {
    const checkBroomTooltip = async () => {
      if (!todayShift || !isPro) return;
      
      try {
        const hasSeenTooltip = await AsyncStorage.getItem("rout.broomTooltip.shown");
        if (!hasSeenTooltip) {
          // Small delay to ensure icon is rendered
          setTimeout(() => {
            showTooltip();
            // Auto-dismiss after 4 seconds
            broomTooltipTimeoutRef.current = setTimeout(() => {
              dismissBroomTooltip();
            }, 4000);
          }, 500);
        }
      } catch (error) {
        console.error("[DailySummary] Error checking broom tooltip flag:", error);
      }
    };

    checkBroomTooltip();

    return () => {
      if (broomTooltipTimeoutRef.current) {
        clearTimeout(broomTooltipTimeoutRef.current);
      }
    };
  }, [todayShift?.id, isPro]);

  // Calculate metrics from shift - always calculate if shift exists
  // Include liveUpdate in dependencies to trigger recalculation for active shifts
  const metrics = useMemo(() => {
    if (!todayShift) {
      return null;
    }

    // Get routes for this shift
    const routes = todayShift.routeIds
      .map((routeId) => routeHistory.find((r) => r.id === routeId))
      .filter((r): r is NonNullable<typeof r> => r !== undefined)
      .sort((a, b) => (a.completedAt || a.createdAt) - (b.completedAt || b.createdAt));

    const firstActivityTime =
      routes.length > 0 ? routes[0].completedAt || routes[0].createdAt : todayShift.startTime;
    const lastActivityTime =
      routes.length > 0
        ? routes[routes.length - 1].completedAt || routes[routes.length - 1].createdAt
        : todayShift.startTime;

    // Determine end status
    const isActive = !todayShift.finalized && todayShift.endTime === null;
    const autoEndTime = lastActivityTime + SHIFT_INACTIVITY_THRESHOLD_MS;
    // For active shifts, use current time for live duration calculation
    // For finalized shifts, use endTime or autoEndTime
    const endTime = isActive 
      ? Date.now() 
      : todayShift.endTime ?? autoEndTime;
    
    const isManualEnd =
      todayShift.finalized &&
      todayShift.endTime !== null &&
      autoEndTime - todayShift.endTime > 60 * 1000;
    const isAutoEnded = !isActive && !isManualEnd;

    // Tips for this shift
    const routeIdsSet = new Set(todayShift.routeIds);
    const now = Date.now();
    const todayStart = startOfDay(now).getTime();
    const todayEnd = endOfDay(now).getTime();
    
    const shiftTips = tipEntries.filter((entry) => {
      if (!entry.orderKey) return false;
      
      // Handle dummy data: dummy tips have orderKeys like "dummy-tip-0-1" or "dummy-tip-older-1"
      if (entry.orderKey.startsWith("dummy-tip")) {
        const tipTime = entry.timestamp;
        // Check if tip timestamp is within today's range
        const isTodayTip = tipTime >= todayStart && tipTime <= todayEnd;
        
        if (isTodayTip) {
          // Match to today's dummy routes by checking if route is also a dummy route and timestamp is close
          return routes.some((route) => {
            if (!route.id.startsWith("dummy-route-")) return false;
            const routeTime = route.completedAt || route.createdAt;
            // Match if tip timestamp is within 6 hours of route completion time (very lenient for dummy data)
            return Math.abs(tipTime - routeTime) < 6 * 60 * 60 * 1000;
          });
        }
        return false;
      }
      
      // Normal tips: orderKey format is "routeId:addressId"
      const routeId = entry.orderKey.split(":")[0];
      return routeIdsSet.has(routeId);
    });

    // Mileage and earnings
    const totalTrips = routes.length;
    const totalStops = routes.reduce((sum, route) => sum + (route.addressCount || 0), 0);
    const totalMileage = routes.reduce(
      (sum, route) => sum + (routeMilesById[route.id] || 0),
      0
    );

    // Calculate total earnings without double-counting order keys
    const uniqueOrders = new Set<string>();
    let totalEarnings = 0;
    for (const entry of shiftTips) {
      const key = entry.orderKey || `legacy-${entry.timestamp}`;
      if (!uniqueOrders.has(key)) {
        uniqueOrders.add(key);
        totalEarnings += entry.tip;
      }
    }

    const duration = Math.max(endTime - todayShift.startTime, 0);

    // Calculate efficiency metrics
    const earningsPerMile = totalMileage > 0 ? totalEarnings / totalMileage : 0;
    const earningsPerDelivery = totalStops > 0 ? totalEarnings / totalStops : 0;

    // Calculate mileage pay if rate is set
    const mileagePay = mileageRate !== null && mileageRate > 0 
      ? Math.round(totalMileage * mileageRate * 100) / 100 
      : null;

    // Calculate idle time (time since last activity) - only for active shifts (reuse now from above)
    const idleTime = isActive ? Math.max(0, now - lastActivityTime) : 0;

    // Calculate yesterday's metrics for comparison
    let yesterdayEarningsPerMile: number | null = null;
    let yesterdayEarningsPerDelivery: number | null = null;
    let earningsPerMilePercentDiff: number | null = null;
    let earningsPerDeliveryPercentDiff: number | null = null;

    // Get yesterday's date range (reuse now variable)
    const yesterdayStart = startOfDay(subDays(now, 1)).getTime();
    const yesterdayEnd = endOfDay(subDays(now, 1)).getTime();

    // Get yesterday's routes (from shift if exists, or directly from routeHistory for dummy data)
    let yesterdayRoutes: typeof routes = [];
    if (yesterdayShift) {
      yesterdayRoutes = yesterdayShift.routeIds
        .map((routeId) => routeHistory.find((r) => r.id === routeId))
        .filter((r): r is NonNullable<typeof r> => r !== undefined);
    }
    
    // Fallback: if no routes from shift, get routes directly from routeHistory for yesterday (handles dummy data)
    if (yesterdayRoutes.length === 0) {
      yesterdayRoutes = routeHistory.filter((route) => {
        const routeTime = route.completedAt || route.createdAt;
        return routeTime >= yesterdayStart && routeTime <= yesterdayEnd;
      });
    }

    if (yesterdayRoutes.length > 0) {
      const yesterdayRouteIdsSet = new Set(yesterdayRoutes.map((r) => r.id));
      
      const yesterdayShiftTips = tipEntries.filter((entry) => {
        if (!entry.orderKey) return false;
        
        // Handle dummy data: dummy tips have orderKeys like "dummy-tip-0-1" or "dummy-tip-older-1"
        if (entry.orderKey.startsWith("dummy-tip")) {
          const tipTime = entry.timestamp;
          // Check if tip timestamp is within yesterday's range
          const isYesterdayTip = tipTime >= yesterdayStart && tipTime <= yesterdayEnd;
          
          if (isYesterdayTip) {
            // Match to yesterday's dummy routes by checking if route is also a dummy route and timestamp is close
            return yesterdayRoutes.some((route) => {
              if (!route.id.startsWith("dummy-route-")) return false;
              const routeTime = route.completedAt || route.createdAt;
              // Match if tip timestamp is within 6 hours of route completion time (very lenient for dummy data)
              return Math.abs(tipTime - routeTime) < 6 * 60 * 60 * 1000;
            });
          }
          return false;
        }
        
        // Normal tips: orderKey format is "routeId:addressId"
        const routeId = entry.orderKey.split(":")[0];
        return yesterdayRouteIdsSet.has(routeId);
      });

      const yesterdayTotalStops = yesterdayRoutes.reduce((sum, route) => sum + (route.addressCount || 0), 0);
      const yesterdayTotalMileage = yesterdayRoutes.reduce(
        (sum, route) => sum + (routeMilesById[route.id] || 0),
        0
      );

      const yesterdayUniqueOrders = new Set<string>();
      let yesterdayTotalEarnings = 0;
      for (const entry of yesterdayShiftTips) {
        const key = entry.orderKey || `legacy-${entry.timestamp}`;
        if (!yesterdayUniqueOrders.has(key)) {
          yesterdayUniqueOrders.add(key);
          yesterdayTotalEarnings += entry.tip;
        }
      }

      yesterdayEarningsPerMile = yesterdayTotalMileage > 0 ? yesterdayTotalEarnings / yesterdayTotalMileage : 0;
      yesterdayEarningsPerDelivery = yesterdayTotalStops > 0 ? yesterdayTotalEarnings / yesterdayTotalStops : 0;

      // Calculate percentage differences
      // Only calculate if both values are valid (> 0) and we have routes/stops
      if (yesterdayEarningsPerMile > 0 && earningsPerMile > 0 && yesterdayTotalMileage > 0 && totalMileage > 0) {
        const diff = ((earningsPerMile - yesterdayEarningsPerMile) / yesterdayEarningsPerMile) * 100;
        earningsPerMilePercentDiff = isNaN(diff) || !isFinite(diff) ? null : diff;
      }
      if (yesterdayEarningsPerDelivery > 0 && earningsPerDelivery > 0 && yesterdayTotalStops > 0 && totalStops > 0) {
        const diff = ((earningsPerDelivery - yesterdayEarningsPerDelivery) / yesterdayEarningsPerDelivery) * 100;
        earningsPerDeliveryPercentDiff = isNaN(diff) || !isFinite(diff) ? null : diff;
      }
      
      // Debug logging for dummy data
      if (__DEV__) {
        console.log("[DailySummary] Yesterday metrics:", {
          hasYesterdayShift: !!yesterdayShift,
          yesterdayRoutesCount: yesterdayRoutes.length,
          yesterdayTipsCount: yesterdayShiftTips.length,
          yesterdayTotalEarnings,
          yesterdayTotalMileage,
          yesterdayTotalStops,
          yesterdayEarningsPerMile,
          yesterdayEarningsPerDelivery,
          todayEarningsPerMile: earningsPerMile,
          todayEarningsPerDelivery: earningsPerDelivery,
          earningsPerMilePercentDiff,
          earningsPerDeliveryPercentDiff,
        });
      }
    }

    // Determine shift health based on idle time
    // Active: < 1 hour idle
    // Idle: 1-5 hours idle
    // Near Auto-End: >= 5 hours idle (approaching 6 hour threshold)
    let shiftHealth: "active" | "idle" | "near-auto-end" = "active";
    if (isActive) {
      if (idleTime >= 5 * 60 * 60 * 1000) {
        shiftHealth = "near-auto-end";
      } else if (idleTime >= 60 * 60 * 1000) {
        shiftHealth = "idle";
      }
    }

    return {
      summary: {
        totalTrips,
        totalStops,
        totalMileage: Math.round(totalMileage * 100) / 100,
        totalEarnings: Math.round(totalEarnings * 100) / 100,
        duration,
      },
      earningsPerMile: Math.round(earningsPerMile * 100) / 100,
      earningsPerDelivery: Math.round(earningsPerDelivery * 100) / 100,
      mileagePay,
      idleTime,
      shiftHealth,
      firstActivityTime,
      lastActivityTime,
      isActive,
      isManualEnd,
      isAutoEnded,
      earningsPerMilePercentDiff: earningsPerMilePercentDiff !== null && isFinite(earningsPerMilePercentDiff) ? Math.round(earningsPerMilePercentDiff * 10) / 10 : null,
      earningsPerDeliveryPercentDiff: earningsPerDeliveryPercentDiff !== null && isFinite(earningsPerDeliveryPercentDiff) ? Math.round(earningsPerDeliveryPercentDiff * 10) / 10 : null,
    };
  }, [todayShift, yesterdayShift, routeHistory, tipEntries, routeMilesById, liveUpdate, mileageRate]);

  const holdProgress = useRef(new Animated.Value(0)).current;
  const holdTimerRef = useRef<NodeJS.Timeout | null>(null);
  const HOLD_DURATION = 900;

  const resetHold = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdProgress.stopAnimation();
    holdProgress.setValue(0);
  };

  const completeHold = async () => {
    resetHold();
    if (todayShift) {
      finalizeShift(todayShift.id);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  };

  const handleHoldStart = () => {
    if (!metrics?.isActive) return;
    resetHold();
    Animated.timing(holdProgress, {
      toValue: 1,
      duration: HOLD_DURATION,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
    holdTimerRef.current = setTimeout(completeHold, HOLD_DURATION);
  };

  const handleHoldEnd = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    Animated.timing(holdProgress, {
      toValue: 0,
      duration: 150,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
  };

  const handleCleanupPhotos = async () => {
    if (!todayShift) return;
    
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    Alert.alert(
      "Clean Up Photos",
      "This will delete all photos from routes in today's shift. This action cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clean Up",
          style: "destructive",
          onPress: async () => {
            const result = await cleanupShiftPhotos(todayShift);
            Alert.alert(
              "Photos Cleaned",
              `Deleted ${result.deleted} photo(s). ${result.failed > 0 ? `${result.failed} failed.` : ""}`
            );
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-[#0F1112]" edges={["top"]}>
      {/* Dimmed overlay for tooltip */}
      {showBroomTooltip && (
        <Animated.View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "#000000",
            opacity: overlayOpacity.interpolate({
              inputRange: [0, 1],
              outputRange: [0, 0.35],
            }),
            zIndex: 999,
          }}
          pointerEvents="box-none"
        >
          <Pressable
            style={{ flex: 1 }}
            onPress={dismissBroomTooltip}
            accessible={false}
          />
        </Animated.View>
      )}
      {/* Header */}
      <View
        className="bg-[#0F1112] px-6 border-b flex-row items-center justify-between"
        style={{
          paddingTop: 13,
          paddingBottom: 13,
          borderBottomColor: `${activeColor}33`,
        }}
      >
        <View className="flex-row items-center">
          <Pressable
            onPress={() => navigation.goBack()}
            className="p-1 -ml-1 mr-3"
          >
            <Ionicons name="arrow-back" size={24} color={activeColor} />
          </Pressable>
          <View>
            <Text className="text-white font-bold text-xl">
              Shift Summary
            </Text>
            {todayShift && (
              <Text className="text-[#9CA3AF] text-xs">
                {metrics?.isActive
                  ? "Live stats from today"
                  : metrics?.isManualEnd
                  ? "Manual End"
                  : "Auto-Ended"}
              </Text>
            )}
          </View>
        </View>
        
        {/* Header Actions */}
        <View className="flex-row items-center" style={{ gap: 8 }}>
          {/* Schedule Scanner Icon (Always visible) */}
          <Pressable
            onPress={() => {
              // #region agent log
              fetch('http://127.0.0.1:7242/ingest/a3b6ab55-5801-4a62-a515-2b69d361d07c',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'DailySummaryScreen.tsx:591',message:'Calendar icon pressed',data:{hasSchedule:hasSchedule,entriesCount:scheduleStore.entries.length,hasImage:!!scheduleStore.scheduleImageUri},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A'})}).catch(()=>{});
              // #endregion
              if (hasSchedule) {
                setShowScheduleViewer(true);
              } else {
                setShowScheduleScanner(true);
              }
            }}
            className="p-2 active:opacity-70"
          >
            <Ionicons name="calendar-outline" size={24} color={activeColor} />
          </Pressable>

          {/* Photo Cleanup (Pro-only) */}
          {todayShift && isPro && (
          <View style={{ position: "relative", zIndex: 1000 }}>
            <Pressable
              onPress={() => {
                if (showBroomTooltip) {
                  dismissBroomTooltip();
                }
                handleCleanupPhotos();
              }}
              className="p-2 active:opacity-70"
            >
              <Image
                source={require("../../assets/broom.png")}
                style={{ width: 24, height: 24 }}
                resizeMode="contain"
              />
            </Pressable>
            
            {/* Tooltip */}
            {showBroomTooltip && (
              <Animated.View
                style={{
                  position: "absolute",
                  top: 36,
                  right: -8,
                  opacity: tooltipOpacity,
                  transform: [{ scale: tooltipScale }],
                  zIndex: 1001,
                }}
              >
                <Pressable
                  onPress={dismissBroomTooltip}
                  style={{
                    backgroundColor: "#1A1D20",
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: "#333",
                    shadowColor: "#000",
                    shadowOffset: { width: 0, height: 4 },
                    shadowOpacity: 0.3,
                    shadowRadius: 8,
                    elevation: 5,
                    maxWidth: 200,
                    minWidth: 160,
                  }}
                >
                  <Text className="text-white text-xs font-medium" style={{ lineHeight: 16 }}>
                    Clean up photos from this shift
                  </Text>
                </Pressable>
                {/* Tooltip arrow pointing up to icon */}
                <View
                  style={{
                    position: "absolute",
                    top: -6,
                    right: 20,
                    width: 0,
                    height: 0,
                    borderLeftWidth: 6,
                    borderRightWidth: 6,
                    borderBottomWidth: 6,
                    borderLeftColor: "transparent",
                    borderRightColor: "transparent",
                    borderBottomColor: "#1A1D20",
                  }}
                />
                <View
                  style={{
                    position: "absolute",
                    top: -7,
                    right: 20,
                    width: 0,
                    height: 0,
                    borderLeftWidth: 6,
                    borderRightWidth: 6,
                    borderBottomWidth: 6,
                    borderLeftColor: "transparent",
                    borderRightColor: "transparent",
                    borderBottomColor: "#333",
                  }}
                />
              </Animated.View>
            )}
          </View>
          )}
        </View>
      </View>

      <ScrollView
        className="flex-1 px-6"
        style={{ paddingTop: 20 }}
        contentContainerStyle={{ paddingBottom: 160 + insets.bottom }}
        showsVerticalScrollIndicator={false}
      >
        {!todayShift ? (
          <View className="items-center justify-center py-20">
            <Ionicons name="calendar-outline" size={64} color="#9CA3AF" />
            <Text className="text-[#9CA3AF] text-lg mt-4 text-center">
              No shift activity today
            </Text>
          </View>
        ) : !metrics ? (
          <View className="items-center justify-center py-20">
            <Ionicons name="alert-circle-outline" size={64} color="#9CA3AF" />
            <Text className="text-[#9CA3AF] text-lg mt-4 text-center">
              Unable to load shift metrics
            </Text>
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            {/* Row 1: Shift Health & Status */}
            <View className="bg-white/5 rounded-2xl p-4 mb-1">
              <View className="flex-row justify-between items-start">
                <View className="flex-1">
                  <Text className="text-[#9CA3AF] text-xs font-semibold uppercase tracking-wider mb-1">Shift Status</Text>
                  <View className="flex-row items-center">
                    <View
                      className="w-2 h-2 rounded-full mr-2"
                      style={{
                        backgroundColor:
                          metrics.isActive
                            ? metrics.shiftHealth === "active"
                              ? "#4ADE80"
                              : metrics.shiftHealth === "idle"
                              ? "#FBBF24"
                              : "#EF4444"
                            : metrics.isManualEnd
                            ? "#3B82F6"
                            : "#9CA3AF",
                      }}
                    />
                    <Text className="text-white text-lg font-semibold">
                      {metrics.isActive
                        ? metrics.shiftHealth === "active"
                          ? "Active"
                          : metrics.shiftHealth === "idle"
                          ? "Idle"
                          : "Near Auto-End"
                        : metrics.isManualEnd
                        ? "Manual End"
                        : "Auto-Ended"}
                    </Text>
                  </View>
                </View>
                {metrics.isActive && metrics.idleTime > 0 && (
                  <View className="items-end">
                    <Text className="text-[#9CA3AF] text-xs font-medium mb-0.5">Active</Text>
                    <Text 
                      className="text-sm font-semibold"
                      style={{
                        color:
                          metrics.shiftHealth === "active"
                            ? "#4ADE80"
                            : metrics.shiftHealth === "idle"
                            ? "#FBBF24"
                            : "#EF4444",
                      }}
                    >
                      {formatIdleTime(metrics.idleTime)}
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {/* Row 2: Tips & Mileage Pay (50/50 when Pro and rate is set, or Tips only otherwise) */}
            <View className="flex-row" style={{ gap: 12 }}>
              <View className="flex-1 bg-white/5 rounded-2xl p-4">
                <View className="flex-row items-center mb-2">
                  <Ionicons name="cash-outline" size={16} color="#9CA3AF" style={{ marginRight: 6 }} />
                  <Text className="text-[#9CA3AF] text-xs font-medium">Tips</Text>
                </View>
                <Text className="text-white text-2xl font-bold">
                  {formatMoney(metrics.summary.totalEarnings)}
                </Text>
              </View>
              {isPro && metrics.mileagePay !== null && (
                <View className="flex-1 bg-white/5 rounded-2xl p-4">
                  <View className="flex-row items-center mb-2">
                    <Ionicons name="car-outline" size={16} color="#9CA3AF" style={{ marginRight: 6 }} />
                    <Text className="text-[#9CA3AF] text-xs font-medium">Mileage Pay</Text>
                  </View>
                  <Text className="text-white text-2xl font-bold">
                    {formatMoney(metrics.mileagePay)}
                  </Text>
                </View>
              )}
            </View>

            {/* Estimated Total - Only show when Pro and mileage rate is set */}
            {isPro && metrics.mileagePay !== null && (
              <View className="bg-white/5 rounded-2xl p-4">
                <View className="flex-row items-center mb-3">
                  <Ionicons name="calculator-outline" size={18} color="#9CA3AF" style={{ marginRight: 6 }} />
                  <Text className="text-[#9CA3AF] text-xs font-semibold uppercase tracking-wider">Estimated Total</Text>
                </View>
                <View className="flex-row items-baseline justify-between mb-2">
                  <Text className="text-[#9CA3AF] text-sm">Tips</Text>
                  <Text className="text-white text-base font-semibold">
                    {formatMoney(metrics.summary.totalEarnings)}
                  </Text>
                </View>
                <View className="flex-row items-baseline justify-between mb-3">
                  <Text className="text-[#9CA3AF] text-sm">Mileage Pay</Text>
                  <Text className="text-white text-base font-semibold">
                    {formatMoney(metrics.mileagePay)}
                  </Text>
                </View>
                <View className="border-t pt-3 mt-2" style={{ borderTopColor: "#333" }}>
                  <View className="flex-row items-baseline justify-between">
                    <Text className="text-white text-base font-bold">Total</Text>
                    <Text className="text-white text-2xl font-bold" style={{ color: activeColor }}>
                      {formatMoney((metrics.summary.totalEarnings || 0) + (metrics.mileagePay || 0))}
                    </Text>
                  </View>
                </View>
                <Text className="text-[#9CA3AF] text-xs mt-2 italic">
                  Estimate based on shift mileage and configured rate
                </Text>
              </View>
            )}

            {/* Row 3: Efficiency Metrics - Earnings per Mile & per Delivery (Pro-only) */}
            {isPro ? (
              <View className="flex-row" style={{ gap: 12 }}>
                <View className="flex-1 bg-white/5 rounded-2xl p-4">
                  <View className="flex-row items-center justify-between mb-2">
                    <View className="flex-row items-center flex-1">
                      <Ionicons name="trending-up-outline" size={16} color="#9CA3AF" style={{ marginRight: 6 }} />
                      <Text className="text-[#9CA3AF] text-xs font-medium">Tips/Mile</Text>
                    </View>
                    {metrics.earningsPerMilePercentDiff !== null && (
                      <View className="flex-row items-center">
                        <Ionicons 
                          name={metrics.earningsPerMilePercentDiff >= 0 ? "arrow-up" : "arrow-down"} 
                          size={12} 
                          color={metrics.earningsPerMilePercentDiff >= 0 ? "#4ADE80" : "#9CA3AF"} 
                          style={{ marginRight: 4 }} 
                        />
                        <Text 
                          className="text-xs font-semibold"
                          style={{ color: metrics.earningsPerMilePercentDiff >= 0 ? "#4ADE80" : "#9CA3AF" }}
                        >
                          {Math.abs(metrics.earningsPerMilePercentDiff).toFixed(1)}%
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text className="text-white text-2xl font-bold">
                    {metrics.summary.totalMileage > 0 ? formatMoney(metrics.earningsPerMile) : "N/A"}
                  </Text>
                </View>
                <View className="flex-1 bg-white/5 rounded-2xl p-4">
                  <View className="flex-row items-center justify-between mb-2">
                    <View className="flex-row items-center flex-1">
                      <Ionicons name="pricetag-outline" size={16} color="#9CA3AF" style={{ marginRight: 6 }} />
                      <Text className="text-[#9CA3AF] text-xs font-medium">Tip Average</Text>
                    </View>
                    {metrics.earningsPerDeliveryPercentDiff !== null && (
                      <View className="flex-row items-center">
                        <Ionicons 
                          name={metrics.earningsPerDeliveryPercentDiff >= 0 ? "arrow-up" : "arrow-down"} 
                          size={12} 
                          color={metrics.earningsPerDeliveryPercentDiff >= 0 ? "#4ADE80" : "#9CA3AF"} 
                          style={{ marginRight: 4 }} 
                        />
                        <Text 
                          className="text-xs font-semibold"
                          style={{ color: metrics.earningsPerDeliveryPercentDiff >= 0 ? "#4ADE80" : "#9CA3AF" }}
                        >
                          {Math.abs(metrics.earningsPerDeliveryPercentDiff).toFixed(1)}%
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text className="text-white text-2xl font-bold">
                    {metrics.summary.totalStops > 0 ? formatMoney(metrics.earningsPerDelivery) : "N/A"}
                  </Text>
                </View>
              </View>
            ) : (
              <Pressable
                onPress={() => setShowPaywall(true)}
                className="bg-white/5 rounded-2xl p-4 active:opacity-70"
              >
                <View className="flex-row items-center justify-between">
                  <View className="flex-1">
                    <View className="flex-row items-center mb-2">
                      <Ionicons name="trending-up-outline" size={16} color="#9CA3AF" style={{ marginRight: 6 }} />
                      <Text className="text-[#9CA3AF] text-xs font-medium">Efficiency Metrics</Text>
                      <ProPill />
                    </View>
                    <Text className="text-[#9CA3AF] text-sm">Earnings per mile and per delivery</Text>
                  </View>
                  <Ionicons name="lock-closed" size={20} color={activeColor} />
                </View>
              </Pressable>
            )}

            {/* Row 4: Deliveries & Mileage */}
            <View className="flex-row" style={{ gap: 12 }}>
              <View className="flex-1 bg-white/5 rounded-2xl p-4">
                <View className="flex-row items-center mb-2">
                  <Ionicons name="cube-outline" size={16} color="#9CA3AF" style={{ marginRight: 6 }} />
                  <Text className="text-[#9CA3AF] text-xs font-medium">Deliveries</Text>
                </View>
                <Text className="text-white text-2xl font-bold">
                  {metrics.summary.totalStops}
                </Text>
              </View>
              <View className="flex-1 bg-white/5 rounded-2xl p-4">
                <View className="flex-row items-center mb-2">
                  <Ionicons name="speedometer-outline" size={16} color="#9CA3AF" style={{ marginRight: 6 }} />
                  <Text className="text-[#9CA3AF] text-xs font-medium">Mileage</Text>
                </View>
                <Text className="text-white text-2xl font-bold">
                  {metrics.summary.totalMileage.toFixed(1)} <Text className="text-sm font-normal text-[#9CA3AF]">mi</Text>
                </Text>
              </View>
            </View>

          </View>
        )}
      </ScrollView>

      {/* Docked End Shift Control */}
      {metrics?.isActive && (
        <View 
          className="absolute bottom-0 left-0 right-0 items-center justify-center"
          style={{ 
            paddingBottom: insets.bottom + 20,
            paddingTop: 20,
            // Gradient background for seamless integration
          }}
          pointerEvents="box-none"
        >
          {/* Subtle gradient scrim behind the button for readability over content */}
          <View 
            className="absolute bottom-0 left-0 right-0 top-0 bg-[#0F1112]"
            style={{ opacity: 0.9 }}
          />
          
          <Pressable
            onPressIn={handleHoldStart}
            onPressOut={handleHoldEnd}
            className="active:opacity-80"
            style={{ alignItems: "center", zIndex: 10 }}
          >
            <View
              style={{
                width: 80,
                height: 80,
                borderRadius: 40,
                backgroundColor: "#1A1A1A",
                borderWidth: 1,
                borderColor: "#333",
                alignItems: "center",
                justifyContent: "center",
                position: "relative",
                shadowColor: "#000",
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.3,
                shadowRadius: 8,
                elevation: 5,
              }}
            >
              <Svg width={80} height={80} style={{ position: "absolute" }}>
                <AnimatedCircle
                  cx={40}
                  cy={40}
                  r={36}
                  stroke="#EF4444"
                  strokeWidth={4}
                  fill="none"
                  strokeDasharray={2 * Math.PI * 36}
                  strokeDashoffset={holdProgress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [2 * Math.PI * 36, 0],
                  })}
                  strokeLinecap="round"
                  transform="rotate(-90 40 40)"
                />
              </Svg>
              <Ionicons name="power" size={28} color="#EF4444" />
            </View>
            <Text className="text-[#9CA3AF] text-xs font-medium mt-3 uppercase tracking-wide">Hold to End Shift</Text>
          </Pressable>
        </View>
      )}

      <ProPaywallModal
        visible={showPaywall}
        onClose={() => setShowPaywall(false)}
      />

      <ScheduleScannerModal
        visible={showScheduleScanner}
        onClose={() => setShowScheduleScanner(false)}
        onScheduleExtracted={(entries: { dayOfWeek: number; startTime: string }[]) => {
          setParsedScheduleEntries(entries);
          setShowScheduleScanner(false);
          setShowScheduleConfirmation(true);
        }}
      />

      <ScheduleConfirmationScreen
        visible={showScheduleConfirmation}
        onClose={() => setShowScheduleConfirmation(false)}
        parsedEntries={parsedScheduleEntries}
      />

      <ScheduleViewerModal
        visible={showScheduleViewer}
        onClose={() => setShowScheduleViewer(false)}
        onReplaceSchedule={() => {
          setShowScheduleViewer(false);
          setShowScheduleScanner(true);
        }}
      />
    </SafeAreaView>
  );
}
