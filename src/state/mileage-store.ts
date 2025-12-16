import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getStartOfDay } from "../utils/stats-analytics";

interface MileagePoint {
  latitude: number;
  longitude: number;
}

interface MileageState {
  dailyTotals: Record<string, number>; // date string (YYYY-MM-DD) -> miles
  weeklyTotals: Record<string, number>; // week start timestamp -> miles
  routeMilesById: Record<string, number>; // routeId -> miles
  stopMilesById: Record<string, number>; // stopId -> miles (segmented per-stop mileage)
  lastMileagePoint: MileagePoint | null;
  currentLocation: MileagePoint | null; // Driver's current location (updated during active routes)

  // Actions
  addMileage: (miles: number) => void;
  addRouteMiles: (routeId: string, miles: number) => void;
  getTodayMiles: () => number;
  getWeeklyMiles: () => number;
  getRouteMiles: (routeId: string) => number;
  setStopMiles: (stopId: string, miles: number) => void;
  getStopMiles: (stopId: string) => number;
  setLastMileagePoint: (point: MileagePoint) => void;
  getLastMileagePoint: () => MileagePoint | null;
  setCurrentLocation: (point: MileagePoint | null) => void;
  getCurrentLocation: () => MileagePoint | null;
  resetMileage: () => void;
}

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

export const useMileageStore = create<MileageState>()(
  persist(
    (set, get) => ({
      dailyTotals: {},
      weeklyTotals: {},
      routeMilesById: {},
      stopMilesById: {},
      lastMileagePoint: null,
      currentLocation: null,

      addMileage: (miles: number) => {
        if (miles <= 0) return; // Don't add zero or negative mileage

        const now = Date.now();
        const dateString = getDateString(now);
        const weekStart = getWeekStart(now);

        set((state) => {
          const newDailyTotals = { ...state.dailyTotals };
          const newWeeklyTotals = { ...state.weeklyTotals };

          // Add to daily total
          newDailyTotals[dateString] = (newDailyTotals[dateString] || 0) + miles;

          // Add to weekly total
          const weekStartStr = String(weekStart);
          newWeeklyTotals[weekStartStr] = (newWeeklyTotals[weekStartStr] || 0) + miles;

          return {
            dailyTotals: newDailyTotals,
            weeklyTotals: newWeeklyTotals,
          };
        });
      },

      addRouteMiles: (routeId: string, miles: number) => {
        if (miles <= 0 || !routeId) return; // Don't add zero or negative mileage, or if no route ID

        set((state) => {
          const newRouteMilesById = { ...state.routeMilesById };
          newRouteMilesById[routeId] = (newRouteMilesById[routeId] || 0) + miles;

          return {
            routeMilesById: newRouteMilesById,
          };
        });
      },

      getRouteMiles: (routeId: string) => {
        if (!routeId) return 0;
        return get().routeMilesById[routeId] || 0;
      },

      setStopMiles: (stopId: string, miles: number) => {
        if (miles <= 0 || !stopId) return; // Don't store zero or negative mileage
        
        set((state) => {
          const newStopMilesById = { ...state.stopMilesById };
          newStopMilesById[stopId] = miles; // Store exact segment value (don't accumulate)
          
          return {
            stopMilesById: newStopMilesById,
          };
        });
      },

      getStopMiles: (stopId: string) => {
        if (!stopId) return 0;
        return get().stopMilesById[stopId] || 0;
      },

      getTodayMiles: () => {
        const now = Date.now();
        const dateString = getDateString(now);
        return get().dailyTotals[dateString] || 0;
      },

      getWeeklyMiles: () => {
        const now = Date.now();
        const weekStart = getWeekStart(now);
        const weekStartStr = String(weekStart);
        return get().weeklyTotals[weekStartStr] || 0;
      },

      setLastMileagePoint: (point: MileagePoint) => {
        set({ lastMileagePoint: point });
      },

      getLastMileagePoint: () => {
        return get().lastMileagePoint;
      },

      setCurrentLocation: (point: MileagePoint | null) => {
        set({ currentLocation: point });
      },

      getCurrentLocation: () => {
        return get().currentLocation;
      },

      resetMileage: () => {
        set({
          dailyTotals: {},
          weeklyTotals: {},
          routeMilesById: {},
          stopMilesById: {},
          lastMileagePoint: null,
          currentLocation: null,
        });
      },
    }),
    {
      name: "rout-mileage-storage",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        dailyTotals: state.dailyTotals,
        weeklyTotals: state.weeklyTotals,
        routeMilesById: state.routeMilesById,
        stopMilesById: state.stopMilesById,
        lastMileagePoint: state.lastMileagePoint,
        // Exclude currentLocation from persistence (ephemeral, only relevant during active routes)
      }),
    }
  )
);

