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

  const { lastFreeRouteDate } = useSettingsStore.getState();

  // Free users: check daily limit
  const today = new Date().toISOString().split("T")[0]; // YYYY-MM-DD

  if (lastFreeRouteDate === today) {
    return {
      canCreate: false,
      reason: "You've used your free route for today. Upgrade to Pro for unlimited routes.",
    };
  }

  // Can create - will update lastFreeRouteDate when route is created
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

  // Mark today's date
  const today = new Date().toISOString().split("T")[0]; // YYYY-MM-DD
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

