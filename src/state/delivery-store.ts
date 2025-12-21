import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { DeliveryAddress, Route, SavedLocation, RouteHistory } from "../types/delivery";
import { onRouteCompleted } from "../services/stats-notifications";
import { generateAppleMapsUrl } from "../utils/maps";
import { recalculateRouteDistances } from "../utils/route-distances";
import { calculateRouteETA } from "../utils/eta-calculator";
import { useMileageStore } from "./mileage-store";
import { useSettingsStore } from "./settings-store";
import { useShiftStore } from "./shift-store";

// Helper function to extract emoji badges from notes
export const extractEmojiBadges = (address: DeliveryAddress): string[] => {
  const badges: string[] = [];
  const text = `${address.notes || ""} ${address.specialInstructions || ""}`.toLowerCase();

  if (text.includes("leave at door") || text.includes("leave at the door")) badges.push("📦");
  if (text.includes("hand") || text.includes("handed")) badges.push("👋");
  if (text.includes("ring bell") || text.includes("ring doorbell")) badges.push("🔔");
  if (text.includes("don't ring") || text.includes("do not ring") || text.includes("no bell")) badges.push("🤫");
  if (text.includes("customer present") || text.includes("meet customer")) badges.push("🧍");
  if (text.includes("cash") || text.includes("cod") || text.includes("collect")) badges.push("💰");

  return badges;
};

// Route distances: routeId -> { addressId -> distance, tripTotal }
export type RouteDistances = Record<string, {
  distances: Record<string, number>; // addressId -> distance from previous stop (or store) to this stop
  tripTotal: number; // Total trip distance: sum of all legs + return to store
}>;

interface DeliveryState {
  currentRoute: Route | null;
  routeHistory: RouteHistory[];
  savedLocations: Record<string, SavedLocation>;
  routeDistances: RouteDistances; // routeId -> distances

  // Actions
  setCurrentRoute: (route: Route) => void;
  addAddressToCurrentRoute: (address: DeliveryAddress) => void;
  updateAddress: (addressId: string, updates: Partial<DeliveryAddress>) => void;
  removeAddressFromCurrentRoute: (addressId: string) => void;
  completeRoute: (estimatedDuration?: number | null) => void;
  clearCurrentRoute: () => void;

  // Route distances
  setRouteDistances: (routeId: string, distances: Record<string, number>, tripTotal: number) => void;
  getRouteDistances: (routeId: string) => { distances: Record<string, number>; tripTotal: number } | undefined;
  getStopDistance: (routeId: string, addressId: string) => number | null;

  // Saved locations
  saveLocation: (address: string, details: Omit<SavedLocation, "visitCount" | "lastVisited" | "address">) => void;
  getSavedLocation: (address: string) => SavedLocation | undefined;
  updateSavedLocation: (address: string, updates: Partial<SavedLocation>) => void;

  // History
  getRouteHistory: () => RouteHistory[];
  clearHistory: () => void;
  clearRoutesOnly: () => void;
  deleteRouteFromHistory: (routeId: string) => void;
  removeAddressFromRoute: (routeId: string, addressId: string) => void;
  updateHistoryAddress: (routeId: string, addressId: string, updates: Partial<DeliveryAddress>) => void;
  updateRouteEstimatedDuration: (routeId: string, estimatedDuration: number | null) => void;
  resetUsageData: () => void;
}

export const useDeliveryStore = create<DeliveryState>()(
  persist(
    (set, get) => ({
      currentRoute: null,
      routeHistory: [],
      savedLocations: {},
      routeDistances: {},

      setCurrentRoute: (route) => {
        set({ currentRoute: route });
      },

      addAddressToCurrentRoute: (address) => {
        const current = get().currentRoute;
        if (current) {
          set({
            currentRoute: {
              ...current,
              addresses: [...current.addresses, address],
            },
          });
        }
      },

      updateAddress: (addressId, updates) => {
        const current = get().currentRoute;
        if (current) {
          set({
            currentRoute: {
              ...current,
              addresses: current.addresses.map((addr) =>
                addr.id === addressId ? { ...addr, ...updates } : addr
              ),
            },
          });
        }
      },

      removeAddressFromCurrentRoute: (addressId) => {
        const current = get().currentRoute;
        if (current) {
          set({
            currentRoute: {
              ...current,
              addresses: current.addresses.filter((addr) => addr.id !== addressId),
            },
          });
        }
      },

      completeRoute: (estimatedDuration) => {
        const current = get().currentRoute;
        if (current) {
          // Extract all emoji badges from addresses
          const allBadges = current.addresses.flatMap((addr) => extractEmojiBadges(addr));
          const uniqueBadges = Array.from(new Set(allBadges));

          const completedAt = Date.now();
          const duration = completedAt - current.createdAt;

          // Use plannedDurationMinutes from route if available (convert to milliseconds),
          // otherwise use the passed estimatedDuration parameter
          const finalEstimatedDuration = current.plannedDurationMinutes !== undefined && current.plannedDurationMinutes !== null
            ? current.plannedDurationMinutes * 60 * 1000 // Convert minutes to milliseconds
            : estimatedDuration || undefined;

          const completedRoute: RouteHistory = {
            id: current.id,
            name: current.name,
            addresses: current.addresses,
            addressCount: current.addresses.length,
            createdAt: current.createdAt,
            completedAt,
            duration,
            estimatedDuration: finalEstimatedDuration,
            mapUrl: current.mapUrl || "",
            emojiBadges: uniqueBadges,
            orderNumbers: current.orderNumbers || [],
            imageUri: current.imageUri || undefined, // Ensure imageUri is preserved
            photoSource: current.photoSource, // Preserve photo source
            photoAssetIdentifier: current.photoAssetIdentifier, // Preserve asset identifier
          };

          // Update saved locations
          const savedLocations = { ...get().savedLocations };
          current.addresses.forEach((addr) => {
            const key = addr.address.toLowerCase().trim();
            if (savedLocations[key]) {
              savedLocations[key] = {
                ...savedLocations[key],
                visitCount: savedLocations[key].visitCount + 1,
                lastVisited: Date.now(),
              };
            } else {
              savedLocations[key] = {
                address: addr.address,
                gateCode: addr.gateCode,
                notes: addr.notes,
                apartmentNumber: addr.apartmentNumber,
                specialInstructions: addr.specialInstructions,
                visitCount: 1,
                lastVisited: Date.now(),
              };
            }
          });

          set({
            routeHistory: [completedRoute, ...get().routeHistory],
            savedLocations,
            currentRoute: null,
          });

          // Track mileage from route distances if geofence tracking didn't record any
          // This ensures mileage is always recorded even if proximity tracking wasn't used
          try {
            const mileageStore = useMileageStore.getState();
            const { trackMileage } = useSettingsStore.getState();
            
            if (trackMileage) {
              // Check if mileage was already tracked via geofences
              const existingRouteMiles = mileageStore.getRouteMiles(current.id);
              
              // If no mileage was tracked (or it's 0), use route distances as fallback
              if (existingRouteMiles === 0 || existingRouteMiles === undefined) {
                const routeDistances = get().routeDistances[current.id];
                if (routeDistances && routeDistances.tripTotal > 0) {
                  // Add route mileage from calculated trip total
                  mileageStore.addRouteMiles(current.id, routeDistances.tripTotal);
                  // Add to daily/weekly totals
                  mileageStore.addMileage(routeDistances.tripTotal);
                  console.log(`[Mileage] Recorded ${routeDistances.tripTotal.toFixed(2)} miles from route distances for route: ${current.id}`);
                }
              }
            }
          } catch (error) {
            console.error("[DeliveryStore] Error tracking mileage on route completion:", error);
            // Continue - mileage tracking is optional
          }

          // Trigger shift detection and assignment
          try {
            const shiftStore = useShiftStore.getState();
            shiftStore.detectAndAssignShift(completedRoute.id, completedAt);
          } catch (error) {
            console.error("[DeliveryStore] Error detecting/assigning shift:", error);
            // Continue - shift detection is optional
          }

          // Trigger stats notifications after route completion
          onRouteCompleted(completedRoute.id).catch((error) => {
            console.error("[DeliveryStore] Error triggering stats notifications:", error);
          });
        }
      },

      clearCurrentRoute: () => {
        set({ currentRoute: null });
      },

      setRouteDistances: (routeId, distances, tripTotal) => {
        set((state) => ({
          routeDistances: {
            ...state.routeDistances,
            [routeId]: {
              distances,
              tripTotal,
            },
          },
        }));
      },

      getRouteDistances: (routeId) => {
        return get().routeDistances[routeId];
      },

      getStopDistance: (routeId, addressId) => {
        const routeDist = get().routeDistances[routeId];
        if (!routeDist) return null;
        return routeDist.distances[addressId] ?? null;
      },

      saveLocation: (address, details) => {
        const key = address.toLowerCase().trim();
        const existing = get().savedLocations[key];

        set({
          savedLocations: {
            ...get().savedLocations,
            [key]: {
              address,
              ...details,
              visitCount: existing ? existing.visitCount + 1 : 1,
              lastVisited: Date.now(),
            },
          },
        });
      },

      getSavedLocation: (address) => {
        const key = address.toLowerCase().trim();
        return get().savedLocations[key];
      },

      updateSavedLocation: (address, updates) => {
        const key = address.toLowerCase().trim();
        const existing = get().savedLocations[key];

        if (existing) {
          set({
            savedLocations: {
              ...get().savedLocations,
              [key]: {
                ...existing,
                ...updates,
              },
            },
          });
        }
      },

      getRouteHistory: () => {
        return get().routeHistory;
      },

      clearHistory: () => {
        set({ routeHistory: [] });
      },

      clearRoutesOnly: () => {
        set({ routeHistory: [] });
      },

      deleteRouteFromHistory: (routeId: string) => {
        set((state) => ({
          routeHistory: state.routeHistory.filter((route) => route.id !== routeId),
        }));
      },

      removeAddressFromRoute: (routeId: string, addressId: string) => {
        set((state) => ({
          routeHistory: state.routeHistory.map((route) => {
            if (route.id === routeId && route.addresses) {
              const updatedAddresses = route.addresses.filter((addr) => addr.id !== addressId);
              // Regenerate mapUrl with updated addresses
              const newMapUrl = generateAppleMapsUrl(updatedAddresses);
              return {
                ...route,
                addresses: updatedAddresses,
                addressCount: updatedAddresses.length,
                mapUrl: newMapUrl,
              };
            }
            return route;
          }),
        }));
      },

      updateHistoryAddress: (routeId: string, addressId: string, updates: Partial<DeliveryAddress>) => {
        // Check if address field changed (need to recalculate distances)
        const state = get();
        const route = state.routeHistory.find((r) => r.id === routeId);
        const address = route?.addresses?.find((addr) => addr.id === addressId);
        const addressChanged = address && updates.address !== undefined && updates.address !== address.address;
        
        // If address changed, clear coordinates so they get re-geocoded
        const updatesWithClearedCoords = addressChanged
          ? { ...updates, latitude: undefined, longitude: undefined }
          : updates;
        
        set((state) => ({
          routeHistory: state.routeHistory.map((route) => {
            if (route.id === routeId && route.addresses) {
              // Update the address
              const updatedAddresses = route.addresses.map((addr) =>
                addr.id === addressId ? { ...addr, ...updatesWithClearedCoords } : addr
              );
              
              // Regenerate mapUrl with updated addresses (always regenerate to ensure it's current)
              const newMapUrl = generateAppleMapsUrl(updatedAddresses);
              
              return {
                ...route,
                addresses: updatedAddresses,
                mapUrl: newMapUrl,
              };
            }
            return route;
          }),
        }));
        
        // Recalculate distances and ETA if address field changed (async, after state update)
        if (addressChanged) {
          // Get the updated route from the new state
          const updatedState = get();
          const updatedRoute = updatedState.routeHistory.find((r) => r.id === routeId);
          if (updatedRoute && updatedRoute.addresses) {
            // Recalculate distances asynchronously
            recalculateRouteDistances(updatedRoute).catch((error) => {
              console.error("[DeliveryStore] Error recalculating route distances:", error);
            });
            
            // Recalculate ETA asynchronously
            calculateRouteETA(updatedRoute.addresses)
              .then((etaMs) => {
                if (etaMs !== null) {
                  // Update estimatedDuration in the route
                  set((state) => ({
                    routeHistory: state.routeHistory.map((route) => {
                      if (route.id === routeId) {
                        return {
                          ...route,
                          estimatedDuration: etaMs,
                        };
                      }
                      return route;
                    }),
                  }));
                }
              })
              .catch((error) => {
                console.error("[DeliveryStore] Error recalculating route ETA:", error);
              });
          }
        }
      },

      updateRouteEstimatedDuration: (routeId: string, estimatedDuration: number | null) => {
        set((state) => ({
          routeHistory: state.routeHistory.map((route) => {
            if (route.id === routeId) {
              return {
                ...route,
                estimatedDuration: estimatedDuration || undefined,
              };
            }
            return route;
          }),
        }));
      },

      resetUsageData: () => {
        set({
          routeHistory: [],
          savedLocations: {},
        });
      },
    }),
    {
      name: "rout-delivery-storage",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        routeHistory: state.routeHistory,
        savedLocations: state.savedLocations,
      }),
    }
  )
);
