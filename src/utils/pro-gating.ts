import { useSettingsStore, isProActive } from "../state/settings-store";

/**
 * Check if user can create a route (OCR scan or manual)
 * Returns { canCreate: boolean, reason?: string }
 */
export const canCreateRoute = (): { canCreate: boolean; reason?: string } => {
  // TESTFLIGHT OVERRIDE: Use global Pro check that respects override
  if (isProActive()) {
    return { canCreate: true };
  }

  const { freeRouteCountToday, freeRouteCountDate } = useSettingsStore.getState();

  // Free users: check daily limit (3 routes per day)
  const today = new Date().toISOString().split("T")[0]; // YYYY-MM-DD

  // Reset count if it's a new day
  if (freeRouteCountDate !== today) {
    useSettingsStore.getState().setFreeRouteCountToday(0);
    useSettingsStore.getState().setFreeRouteCountDate(today);
  }

  // Check if user has reached the daily limit (3 routes)
  if (freeRouteCountToday >= 3) {
    return {
      canCreate: false,
      reason: "You've used your 3 free routes for today. Upgrade to Pro for unlimited routes.",
    };
  }

  // Can create - will update count when route is created
  return { canCreate: true };
};

/**
 * Mark that a free route was used today
 */
export const markFreeRouteUsed = (): void => {
  // TESTFLIGHT OVERRIDE: Don't track usage if Pro is active (via override or normal)
  if (isProActive()) {
    return;
  }

  const today = new Date().toISOString().split("T")[0]; // YYYY-MM-DD
  const { freeRouteCountToday, freeRouteCountDate } = useSettingsStore.getState();

  // Reset count if it's a new day
  if (freeRouteCountDate !== today) {
    useSettingsStore.getState().setFreeRouteCountToday(1);
    useSettingsStore.getState().setFreeRouteCountDate(today);
  } else {
    // Increment count for today
    useSettingsStore.getState().setFreeRouteCountToday(freeRouteCountToday + 1);
  }

  // Keep lastFreeRouteDate for backward compatibility
  useSettingsStore.getState().setLastFreeRouteDate(today);
};

/**
 * Check if user can export mileage for a specific month
 * Free users can only export "This Month"
 */
export const canExportMonth = (
  year: number,
  month: number
): { canExport: boolean; reason?: string } => {
  // TESTFLIGHT OVERRIDE: Use global Pro check that respects override
  if (isProActive()) {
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
  // TESTFLIGHT OVERRIDE: Use global Pro check that respects override
  if (isProActive()) {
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

