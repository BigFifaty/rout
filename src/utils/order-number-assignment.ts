import { useDeliveryStore } from "../state/delivery-store";
import { getStartOfDay } from "./stats-analytics";

/**
 * Get the next auto-assigned order number for today
 * This function finds the highest auto-assigned number for today and returns the next one
 * Auto-assigned numbers are stored as negative numbers to distinguish them from real order numbers
 */
export const getNextAutoOrderNumber = (): number => {
  const deliveryStore = useDeliveryStore.getState();
  const now = Date.now();
  const startOfDay = getStartOfDay(new Date(now));

  // Get all routes created today
  const todayRoutes = deliveryStore.routeHistory.filter((route) => {
    const routeDate = route.completedAt || route.createdAt;
    return routeDate >= startOfDay;
  });

  // Collect all order numbers from today's routes
  const todayOrderNumbers: number[] = [];
  todayRoutes.forEach((route) => {
    if (route.addresses) {
      route.addresses.forEach((addr) => {
        if (addr.orderNumber !== undefined && addr.orderNumber !== null) {
          todayOrderNumbers.push(addr.orderNumber);
        }
      });
    }
  });

  // Find the highest auto-assigned number (negative numbers are auto-assigned)
  // If no auto-assigned numbers exist, start from -1
  const autoAssignedNumbers = todayOrderNumbers.filter((n) => n < 0);
  const maxAutoNumber = autoAssignedNumbers.length > 0 
    ? Math.min(...autoAssignedNumbers) // Most negative (e.g., -1, -2, -3)
    : 0;

  // Return the next auto-assigned number (more negative)
  return maxAutoNumber - 1;
};

/**
 * Auto-assign order numbers to addresses that don't have one
 * This function modifies the addresses array in place
 */
export const autoAssignOrderNumbers = (addresses: Array<{ orderNumber?: number }>): void => {
  let nextNumber = getNextAutoOrderNumber();

  addresses.forEach((addr) => {
    // Only assign if orderNumber is missing or empty
    if (addr.orderNumber === undefined || addr.orderNumber === null) {
      addr.orderNumber = nextNumber;
      nextNumber -= 1; // Decrement for next address
    }
  });
};

/**
 * Format an order number for display
 * Auto-assigned numbers (negative) are displayed as positive numbers
 * Real order numbers are displayed as-is
 */
export const formatOrderNumber = (orderNumber: number | undefined | null): string => {
  if (orderNumber === undefined || orderNumber === null) {
    return "-";
  }
  
  // Auto-assigned numbers are negative, display as positive
  if (orderNumber < 0) {
    return String(Math.abs(orderNumber));
  }
  
  return String(orderNumber);
};

