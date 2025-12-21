import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useDeliveryStore } from "./delivery-store";
import { useMileageStore } from "./mileage-store";
import { useTipHistoryStore } from "./tip-history-store";
import { RouteHistory } from "../types/delivery";

export interface ShiftSummary {
  totalTrips: number;
  totalStops: number;
  totalMileage: number;
  totalEarnings: number;
  duration: number; // in milliseconds
}

export interface Shift {
  id: string;
  startTime: number;
  endTime: number | null; // null if active
  routeIds: string[];
  finalized: boolean;
  summary?: ShiftSummary;
}

interface ShiftState {
  shifts: Shift[];
  activeShiftId: string | null;
  retroactiveGroupingCompleted: boolean;
  shiftFinalizationTimers: Record<string, NodeJS.Timeout>; // Not persisted

  // Actions
  detectAndAssignShift: (routeId: string, completedAt: number) => string;
  finalizeShift: (shiftId: string) => void;
  getShiftSummary: (shiftId: string) => ShiftSummary | null;
  retroactivelyGroupRoutes: () => void;
  getActiveShift: () => Shift | null;
  getShiftsByDateRange: (start: number, end: number) => Shift[];
  initializeShiftSystem: () => void;
}

const SHIFT_INACTIVITY_THRESHOLD_MS = 6 * 60 * 60 * 1000; // 6 hours

export const useShiftStore = create<ShiftState>()(
  persist(
    (set, get) => ({
      shifts: [],
      activeShiftId: null,
      retroactiveGroupingCompleted: false,
      shiftFinalizationTimers: {},

      /**
       * Detect if a new shift is needed and assign route to appropriate shift
       * Returns the shift ID the route was assigned to
       */
      detectAndAssignShift: (routeId: string, completedAt: number) => {
        const state = get();
        const deliveryStore = useDeliveryStore.getState();
        const routeHistory = deliveryStore.routeHistory;

        // Get the last completed route (excluding the current one)
        // Use completedAt if available, otherwise fall back to createdAt
        const lastRoute = routeHistory
          .filter((r) => r.id !== routeId)
          .sort((a, b) => {
            const aTime = a.completedAt || a.createdAt;
            const bTime = b.completedAt || b.createdAt;
            return bTime - aTime;
          })[0];

        const now = Date.now();
        const timeSinceLastRoute = lastRoute
          ? completedAt - (lastRoute.completedAt || lastRoute.createdAt)
          : Infinity;

        let shiftId: string;

        // Check if we need a new shift (no last route OR >= 6 hours since last route)
        if (!lastRoute || timeSinceLastRoute >= SHIFT_INACTIVITY_THRESHOLD_MS) {
          // Create new shift
          const newShift: Shift = {
            id: `shift-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            startTime: completedAt,
            endTime: null,
            routeIds: [routeId],
            finalized: false,
          };

          set((state) => ({
            shifts: [newShift, ...state.shifts],
            activeShiftId: newShift.id,
          }));

          shiftId = newShift.id;
        } else {
          // Add to active shift
          const activeShift = state.shifts.find(
            (s) => s.id === state.activeShiftId && !s.finalized
          );

          if (activeShift) {
            // Cancel old finalization timer
            const oldTimer = state.shiftFinalizationTimers[activeShift.id];
            if (oldTimer) {
              clearTimeout(oldTimer);
            }

            // Add route to active shift
            set((state) => ({
              shifts: state.shifts.map((s) =>
                s.id === activeShift.id
                  ? { ...s, routeIds: [...s.routeIds, routeId] }
                  : s
              ),
            }));

            shiftId = activeShift.id;
          } else {
            // No active shift found, create new one
            const newShift: Shift = {
              id: `shift-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
              startTime: completedAt,
              endTime: null,
              routeIds: [routeId],
              finalized: false,
            };

            set((state) => ({
              shifts: [newShift, ...state.shifts],
              activeShiftId: newShift.id,
            }));

            shiftId = newShift.id;
          }
        }

        // Schedule finalization timer (6 hours from this route's completion)
        const timer = setTimeout(() => {
          get().finalizeShift(shiftId);
        }, SHIFT_INACTIVITY_THRESHOLD_MS);

        set((state) => ({
          shiftFinalizationTimers: {
            ...state.shiftFinalizationTimers,
            [shiftId]: timer,
          },
        }));

        return shiftId;
      },

      /**
       * Finalize a shift and generate its summary
       */
      finalizeShift: (shiftId: string) => {
        const state = get();
        const shift = state.shifts.find((s) => s.id === shiftId);
        if (!shift || shift.finalized) return;

        const deliveryStore = useDeliveryStore.getState();
        const mileageStore = useMileageStore.getState();
        const tipStore = useTipHistoryStore.getState();

        // Get routes for this shift, sorted by completion time
        const routes = shift.routeIds
          .map((routeId) =>
            deliveryStore.routeHistory.find((r) => r.id === routeId)
          )
          .filter((r): r is RouteHistory => r !== undefined)
          .sort(
            (a, b) =>
              (a.completedAt || a.createdAt) - (b.completedAt || b.createdAt)
          );

        if (routes.length === 0) {
          // No routes, mark as finalized and remove
          set((state) => ({
            shifts: state.shifts.filter((s) => s.id !== shiftId),
            activeShiftId:
              state.activeShiftId === shiftId ? null : state.activeShiftId,
          }));
          return;
        }

        // Calculate endTime: last route's completedAt + 6 hours (or current time if > 6 hours passed)
        const lastRoute = routes[routes.length - 1];
        const lastRouteCompletedAt =
          lastRoute.completedAt || lastRoute.createdAt;
        const now = Date.now();
        const endTime = Math.min(
          lastRouteCompletedAt + SHIFT_INACTIVITY_THRESHOLD_MS,
          now
        );

        // Generate summary
        const summary = get().getShiftSummary(shiftId);
        if (!summary) {
          console.error(`[ShiftStore] Failed to generate summary for shift ${shiftId}`);
          return;
        }

        // Update shift with finalization
        set((state) => ({
          shifts: state.shifts.map((s) =>
            s.id === shiftId
              ? {
                  ...s,
                  finalized: true,
                  endTime,
                  summary,
                }
              : s
          ),
          activeShiftId:
            state.activeShiftId === shiftId ? null : state.activeShiftId,
        }));

        // Clear timer
        const timer = state.shiftFinalizationTimers[shiftId];
        if (timer) {
          clearTimeout(timer);
          set((state) => {
            const newTimers = { ...state.shiftFinalizationTimers };
            delete newTimers[shiftId];
            return { shiftFinalizationTimers: newTimers };
          });
        }

        console.log(`[ShiftStore] Finalized shift ${shiftId} with ${routes.length} routes`);
      },

      /**
       * Calculate summary for a shift
       */
      getShiftSummary: (shiftId: string) => {
        const state = get();
        const shift = state.shifts.find((s) => s.id === shiftId);
        if (!shift) return null;

        const deliveryStore = useDeliveryStore.getState();
        const mileageStore = useMileageStore.getState();
        const tipStore = useTipHistoryStore.getState();

        // Get routes for this shift
        const routes = shift.routeIds
          .map((routeId) =>
            deliveryStore.routeHistory.find((r) => r.id === routeId)
          )
          .filter((r): r is RouteHistory => r !== undefined);

        if (routes.length === 0) return null;

        // Calculate totals
        const totalTrips = routes.length;
        const totalStops = routes.reduce(
          (sum, route) => sum + (route.addressCount || 0),
          0
        );
        const totalMileage = routes.reduce(
          (sum, route) => sum + mileageStore.getRouteMiles(route.id),
          0
        );

        // Calculate total earnings from tips
        // Filter tips by orderKey matching routeIds (format: routeId:stopId)
        const routeIdsSet = new Set(shift.routeIds);
        const shiftTips = tipStore.entries.filter((entry) => {
          if (!entry.orderKey) return false;
          // Extract routeId from orderKey (format: routeId:stopId)
          const routeId = entry.orderKey.split(":")[0];
          return routeIdsSet.has(routeId);
        });

        // Group by orderKey to avoid double-counting
        const uniqueOrders = new Set<string>();
        let totalEarnings = 0;
        for (const entry of shiftTips) {
          const key = entry.orderKey || `legacy-${entry.timestamp}`;
          if (!uniqueOrders.has(key)) {
            uniqueOrders.add(key);
            totalEarnings += entry.tip;
          }
        }

        // Calculate duration
        const sortedRoutes = routes.sort(
          (a, b) =>
            (a.completedAt || a.createdAt) - (b.completedAt || b.createdAt)
        );
        const startTime = shift.startTime;
        const endTime =
          shift.endTime ||
          (sortedRoutes.length > 0
            ? sortedRoutes[sortedRoutes.length - 1].completedAt ||
              sortedRoutes[sortedRoutes.length - 1].createdAt
            : startTime);
        const duration = endTime - startTime;

        return {
          totalTrips,
          totalStops,
          totalMileage: Math.round(totalMileage * 100) / 100,
          totalEarnings: Math.round(totalEarnings * 100) / 100,
          duration,
        };
      },

      /**
       * Retroactively group all existing routes into shifts
       */
      retroactivelyGroupRoutes: () => {
        const state = get();
        if (state.retroactiveGroupingCompleted) {
          console.log("[ShiftStore] Retroactive grouping already completed");
          return;
        }

        console.log("[ShiftStore] Starting retroactive route grouping...");
        const deliveryStore = useDeliveryStore.getState();
        const routeHistory = deliveryStore.routeHistory;

        if (routeHistory.length === 0) {
          console.log("[ShiftStore] No routes to group");
          set({ retroactiveGroupingCompleted: true });
          return;
        }

        // Sort routes chronologically by completedAt (or createdAt if no completedAt)
        const sortedRoutes = [...routeHistory].sort((a, b) => {
          const aTime = a.completedAt || a.createdAt;
          const bTime = b.completedAt || b.createdAt;
          return aTime - bTime;
        });

        const shifts: Shift[] = [];
        let currentShift: Shift | null = null;

        for (const route of sortedRoutes) {
          const routeTime = route.completedAt || route.createdAt;

          if (!currentShift) {
            // First route - create first shift
            currentShift = {
              id: `shift-${routeTime}-${Math.random().toString(36).substr(2, 9)}`,
              startTime: routeTime,
              endTime: null,
              routeIds: [route.id],
              finalized: false,
            };
          } else {
            // Check if this route belongs to current shift (< 6 hours since last route)
            const lastRouteInShift = deliveryStore.routeHistory.find(
              (r) => r.id === currentShift!.routeIds[currentShift!.routeIds.length - 1]
            );
            const lastRouteTime =
              lastRouteInShift?.completedAt || lastRouteInShift?.createdAt || 0;
            const timeSinceLastRoute = routeTime - lastRouteTime;

            if (timeSinceLastRoute < SHIFT_INACTIVITY_THRESHOLD_MS) {
              // Add to current shift
              currentShift.routeIds.push(route.id);
            } else {
              // Finalize current shift and create new one
              const finalizedEndTime =
                lastRouteTime + SHIFT_INACTIVITY_THRESHOLD_MS;
              currentShift.endTime = finalizedEndTime;
              currentShift.finalized = true;

              // Generate summary for finalized shift
              const tempState = { ...state, shifts: [...shifts, currentShift] };
              const summary = (() => {
                const mileageStore = useMileageStore.getState();
                const tipStore = useTipHistoryStore.getState();
                const routes = currentShift.routeIds
                  .map((routeId) =>
                    deliveryStore.routeHistory.find((r) => r.id === routeId)
                  )
                  .filter((r): r is RouteHistory => r !== undefined);

                if (routes.length === 0) return null;

                const totalTrips = routes.length;
                const totalStops = routes.reduce(
                  (sum, route) => sum + (route.addressCount || 0),
                  0
                );
                const totalMileage = routes.reduce(
                  (sum, route) => sum + mileageStore.getRouteMiles(route.id),
                  0
                );

                const routeIdsSet = new Set(currentShift.routeIds);
                const shiftTips = tipStore.entries.filter((entry) => {
                  if (!entry.orderKey) return false;
                  const routeId = entry.orderKey.split(":")[0];
                  return routeIdsSet.has(routeId);
                });

                const uniqueOrders = new Set<string>();
                let totalEarnings = 0;
                for (const entry of shiftTips) {
                  const key = entry.orderKey || `legacy-${entry.timestamp}`;
                  if (!uniqueOrders.has(key)) {
                    uniqueOrders.add(key);
                    totalEarnings += entry.tip;
                  }
                }

                const duration = finalizedEndTime - currentShift.startTime;

                return {
                  totalTrips,
                  totalStops,
                  totalMileage: Math.round(totalMileage * 100) / 100,
                  totalEarnings: Math.round(totalEarnings * 100) / 100,
                  duration,
                };
              })();

              currentShift.summary = summary || undefined;
              shifts.push(currentShift);

              // Create new shift
              currentShift = {
                id: `shift-${routeTime}-${Math.random().toString(36).substr(2, 9)}`,
                startTime: routeTime,
                endTime: null,
                routeIds: [route.id],
                finalized: false,
              };
            }
          }
        }

        // Finalize last shift if it exists
        if (currentShift) {
          const lastRouteInShift = deliveryStore.routeHistory.find(
            (r) => r.id === currentShift!.routeIds[currentShift!.routeIds.length - 1]
          );
          const lastRouteTime =
            lastRouteInShift?.completedAt || lastRouteInShift?.createdAt || currentShift.startTime;
          const finalizedEndTime = lastRouteTime + SHIFT_INACTIVITY_THRESHOLD_MS;
          currentShift.endTime = finalizedEndTime;
          currentShift.finalized = true;

          // Generate summary for last shift
          const summary = (() => {
            const mileageStore = useMileageStore.getState();
            const tipStore = useTipHistoryStore.getState();
            const routes = currentShift.routeIds
              .map((routeId) =>
                deliveryStore.routeHistory.find((r) => r.id === routeId)
              )
              .filter((r): r is RouteHistory => r !== undefined);

            if (routes.length === 0) return null;

            const totalTrips = routes.length;
            const totalStops = routes.reduce(
              (sum, route) => sum + (route.addressCount || 0),
              0
            );
            const totalMileage = routes.reduce(
              (sum, route) => sum + mileageStore.getRouteMiles(route.id),
              0
            );

            const routeIdsSet = new Set(currentShift.routeIds);
            const shiftTips = tipStore.entries.filter((entry) => {
              if (!entry.orderKey) return false;
              const routeId = entry.orderKey.split(":")[0];
              return routeIdsSet.has(routeId);
            });

            const uniqueOrders = new Set<string>();
            let totalEarnings = 0;
            for (const entry of shiftTips) {
              const key = entry.orderKey || `legacy-${entry.timestamp}`;
              if (!uniqueOrders.has(key)) {
                uniqueOrders.add(key);
                totalEarnings += entry.tip;
              }
            }

            const duration = finalizedEndTime - currentShift.startTime;

            return {
              totalTrips,
              totalStops,
              totalMileage: Math.round(totalMileage * 100) / 100,
              totalEarnings: Math.round(totalEarnings * 100) / 100,
              duration,
            };
          })();

          currentShift.summary = summary || undefined;
          shifts.push(currentShift);
        }

        // Check if there's an active shift (most recent, not finalized, and recent enough)
        const now = Date.now();
        const mostRecentShift = shifts[0];
        let activeShiftId: string | null = null;

        if (
          mostRecentShift &&
          !mostRecentShift.finalized &&
          mostRecentShift.endTime === null
        ) {
          const lastRouteInShift = deliveryStore.routeHistory.find(
            (r) => r.id === mostRecentShift.routeIds[mostRecentShift.routeIds.length - 1]
          );
          const lastRouteTime =
            lastRouteInShift?.completedAt || lastRouteInShift?.createdAt || mostRecentShift.startTime;
          const timeSinceLastRoute = now - lastRouteTime;

          // If less than 6 hours since last route, it's still active
          if (timeSinceLastRoute < SHIFT_INACTIVITY_THRESHOLD_MS) {
            activeShiftId = mostRecentShift.id;

            // Schedule finalization timer
            const timer = setTimeout(() => {
              get().finalizeShift(mostRecentShift.id);
            }, SHIFT_INACTIVITY_THRESHOLD_MS - timeSinceLastRoute);

            set((state) => ({
              shiftFinalizationTimers: {
                ...state.shiftFinalizationTimers,
                [mostRecentShift.id]: timer,
              },
            }));
          } else {
            // Finalize it now
            const finalizedEndTime = lastRouteTime + SHIFT_INACTIVITY_THRESHOLD_MS;
            mostRecentShift.endTime = finalizedEndTime;
            mostRecentShift.finalized = true;

            // Regenerate summary with finalized endTime
            const summary = get().getShiftSummary(mostRecentShift.id);
            if (summary) {
              mostRecentShift.summary = summary;
            }
          }
        }

        set({
          shifts,
          activeShiftId,
          retroactiveGroupingCompleted: true,
        });

        console.log(
          `[ShiftStore] Retroactive grouping completed: ${shifts.length} shifts created`
        );
      },

      /**
       * Get the currently active shift
       */
      getActiveShift: () => {
        const state = get();
        if (!state.activeShiftId) return null;
        return (
          state.shifts.find((s) => s.id === state.activeShiftId && !s.finalized) ||
          null
        );
      },

      /**
       * Get shifts within a date range
       */
      getShiftsByDateRange: (start: number, end: number) => {
        return get().shifts.filter((shift) => {
          const shiftStart = shift.startTime;
          const shiftEnd = shift.endTime || Date.now();
          return shiftStart < end && shiftEnd > start;
        });
      },

      /**
       * Initialize shift system (call on app start)
       */
      initializeShiftSystem: () => {
        const state = get();
        if (!state.retroactiveGroupingCompleted) {
          console.log("[ShiftStore] Running retroactive grouping on app start");
          get().retroactivelyGroupRoutes();
        } else {
          // Ensure active shift has a finalization timer if needed
          const activeShift = get().getActiveShift();
          if (activeShift) {
            const deliveryStore = useDeliveryStore.getState();
            const lastRouteInShift = deliveryStore.routeHistory.find(
              (r) => r.id === activeShift.routeIds[activeShift.routeIds.length - 1]
            );
            if (lastRouteInShift) {
              const lastRouteTime =
                lastRouteInShift.completedAt || lastRouteInShift.createdAt;
              const now = Date.now();
              const timeSinceLastRoute = now - lastRouteTime;
              const timeUntilFinalization =
                SHIFT_INACTIVITY_THRESHOLD_MS - timeSinceLastRoute;

              if (timeUntilFinalization > 0) {
                // Cancel existing timer if any
                const existingTimer = state.shiftFinalizationTimers[activeShift.id];
                if (existingTimer) {
                  clearTimeout(existingTimer);
                }

                // Schedule new timer
                const timer = setTimeout(() => {
                  get().finalizeShift(activeShift.id);
                }, timeUntilFinalization);

                set((state) => ({
                  shiftFinalizationTimers: {
                    ...state.shiftFinalizationTimers,
                    [activeShift.id]: timer,
                  },
                }));

                console.log(
                  `[ShiftStore] Scheduled finalization timer for active shift ${activeShift.id} in ${Math.round(timeUntilFinalization / 1000 / 60)} minutes`
                );
              } else {
                // Should have been finalized already, finalize now
                get().finalizeShift(activeShift.id);
              }
            }
          }
        }
      },
    }),
    {
      name: "rout-shift-storage",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        shifts: state.shifts,
        activeShiftId: state.activeShiftId,
        retroactiveGroupingCompleted: state.retroactiveGroupingCompleted,
        // Don't persist timers - they're recreated on app start
      }),
    }
  )
);
