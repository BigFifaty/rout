import { useMemo } from "react";
import { useSettingsStore } from "../state/settings-store";

/**
 * Free users get 3 free routes per day
 * We store this in settings-store as:
 * lastFreeRouteDate: "YYYY-MM-DD"
 * freeRouteCountToday: number
 */
export const canCreateRoute = (): { canCreate: boolean; reason?: string } => {
  const {
    isProUser,
    forceProDevMode,
    lastFreeRouteDate,
    freeRouteCountToday,
  } = useSettingsStore.getState();

  // Dev override always allows
  if (forceProDevMode) return { canCreate: true };

  // Pro users always allowed
  if (isProUser) return { canCreate: true };

  // Free users: check daily limit
  const today = new Date().toISOString().split("T")[0];

  const count =
    lastFreeRouteDate === today ? freeRouteCountToday ?? 0 : 0;

  if (count >= 3) {
    return {
      canCreate: false,
      reason:
        "You've used your 3 free routes for today. Upgrade to Pro for unlimited routes.",
    };
  }

  return { canCreate: true };
};

/**
 * Mark that a free route was used today
 */
export const markFreeRouteUsed = (): void => {
  const { isProUser, forceProDevMode, lastFreeRouteDate, freeRouteCountToday } =
    useSettingsStore.getState();

  // Don't track if Pro or dev mode
  if (isProUser || forceProDevMode) return;

  const today = new Date().toISOString().split("T")[0];

  const count =
    lastFreeRouteDate === today ? freeRouteCountToday ?? 0 : 0;

  useSettingsStore.getState().setLastFreeRouteDate(today);
  useSettingsStore.getState().setFreeRouteCountToday(count + 1);
};

export const hasProAccess = (): boolean => {
  const { isProUser, forceProDevMode } = useSettingsStore.getState();
  return !!(isProUser || forceProDevMode);
};

export const useProAccess = (): boolean => {
  const isPro = useSettingsStore((state) => state.isProUser);
  const forcePro = useSettingsStore((state) => state.forceProDevMode);

  return useMemo(() => Boolean(isPro || forcePro), [isPro, forcePro]);
};

/**
 * Check if user can export mileage for a specific month
 * Free users can only export "This Month"
 */
export const canExportMonth = (
  year: number,
  month: number
): { canExport: boolean; reason?: string } => {
  const { isProUser, forceProDevMode } = useSettingsStore.getState();

  // Dev override always allows
  if (forceProDevMode) {
    return { canExport: true };
  }

  // Pro users always allowed
  if (isProUser) {
    return { canExport: true };
  }

  // Free users: only allow this month
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1; // getMonth() returns 0-11

  if (year === currentYear && month === currentMonth) {
    return { canExport: true };
  }

  return {
    canExport: false,
    reason: "Exporting past months requires ROUT Pro. Upgrade to unlock all features.",
  };
};

/**
 * Check if user can add a vault entry
 * Free users are limited to 3 vault entries
 */
export const canAddVaultEntry = (
  currentVaultCount: number
): { canAdd: boolean; reason?: string } => {
  const { isProUser, forceProDevMode } = useSettingsStore.getState();

  // Dev override always allows
  if (forceProDevMode) {
    return { canAdd: true };
  }

  // Pro users always allowed
  if (isProUser) {
    return { canAdd: true };
  }

  // Free users: max 3 entries
  if (currentVaultCount >= 3) {
    return {
      canAdd: false,
      reason: "Free users are limited to 3 saved locations. Upgrade to Pro for unlimited vault entries.",
    };
  }

  return { canAdd: true };
};
