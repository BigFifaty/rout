import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useMileageStore } from "../state/mileage-store";
import { useDeliveryStore } from "../state/delivery-store";
import { format } from "date-fns";
import { getStartOfDay } from "./stats-analytics";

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
 * Get all mileage data organized by date
 */
interface MileageEntry {
  date: string;
  timestamp: string;
  orderNumber: string;
  stopAddress: string;
  perStopMileage: number;
  dailyTotal: number;
}

/**
 * Collect mileage data from routes
 * @param year Optional year filter (1-12)
 * @param month Optional month filter (1-12)
 */
const collectMileageData = (year?: number, month?: number): MileageEntry[] => {
  const mileageStore = useMileageStore.getState();
  const deliveryStore = useDeliveryStore.getState();
  const entries: MileageEntry[] = [];

  // Get all routes from history
  let routes = deliveryStore.routeHistory;

  // Filter by month if specified
  if (year !== undefined && month !== undefined) {
    routes = routes.filter((route) => {
      const routeDate = new Date(route.completedAt || route.createdAt);
      const routeYear = routeDate.getFullYear();
      const routeMonth = routeDate.getMonth() + 1; // getMonth() returns 0-11
      return routeYear === year && routeMonth === month;
    });
  }

  // Group routes by date
  const routesByDate: Record<string, typeof routes> = {};
  routes.forEach((route) => {
    const dateStr = getDateString(route.completedAt || route.createdAt);
    if (!routesByDate[dateStr]) {
      routesByDate[dateStr] = [];
    }
    routesByDate[dateStr].push(route);
  });

  // Process each date
  Object.keys(routesByDate).sort().forEach((dateStr) => {
    const dateRoutes = routesByDate[dateStr];
    let dailyTotal = 0;

    dateRoutes.forEach((route) => {
      // Get mileage from mileage store (geofence-tracked)
      let routeMiles = mileageStore.getRouteMiles(route.id);
      
      // Fallback: If no mileage was tracked via geofences, use route distances
      if (routeMiles === 0 || routeMiles === undefined) {
        const routeDistances = deliveryStore.getRouteDistances(route.id);
        if (routeDistances && routeDistances.tripTotal > 0) {
          routeMiles = routeDistances.tripTotal;
        }
      }
      
      dailyTotal += routeMiles;

      // Get timestamp from route (use completedAt if available, otherwise createdAt)
      const routeTimestamp = route.completedAt || route.createdAt;
      const timestampDate = new Date(routeTimestamp);
      // Format as "h:mm A" (12-hour format with AM/PM, e.g., "5:42 PM")
      const hours = timestampDate.getHours();
      const minutes = timestampDate.getMinutes();
      const hour12 = hours === 0 ? 12 : hours > 12 ? hours - 12 : hours;
      const ampm = hours >= 12 ? "PM" : "AM";
      const timestamp = `${hour12}:${String(minutes).padStart(2, "0")} ${ampm}`;

      // Get route distances for per-stop mileage
      const routeDistances = deliveryStore.getRouteDistances(route.id);

      // Get per-stop mileage from route distances
      if (route.addresses && route.addresses.length > 0) {
        route.addresses.forEach((addr, idx) => {
          let perStopMileage = 0;
          
          // Priority 1: Use real segmented mileage from MileageStore (actual driven distance)
          const segmentMiles = mileageStore.getStopMiles(addr.id);
          if (segmentMiles > 0) {
            perStopMileage = segmentMiles;
          }
          // Priority 2: Use route distances (pre-calculated distances)
          else if (routeDistances && routeDistances.distances && routeDistances.distances[addr.id] !== undefined) {
            perStopMileage = routeDistances.distances[addr.id];
          }
          // Priority 3: Fallback to even division (only if no other data exists)
          else if (routeMiles > 0 && route.addresses.length > 0) {
            perStopMileage = routeMiles / route.addresses.length;
          }

          const orderNumber = addr.orderNumber !== undefined 
            ? String(addr.orderNumber) 
            : "";

          entries.push({
            date: dateStr,
            timestamp,
            orderNumber,
            stopAddress: addr.address,
            perStopMileage: perStopMileage > 0 ? perStopMileage : 0,
            dailyTotal: 0, // Will be set after processing all routes for the day
          });
        });
      } else {
        // Route without addresses - just add route total
        entries.push({
          date: dateStr,
          timestamp,
          orderNumber: route.orderNumbers && route.orderNumbers.length > 0
            ? route.orderNumbers.join(", ")
            : "",
          stopAddress: route.name || "Route",
          perStopMileage: routeMiles,
          dailyTotal: 0, // Will be set after processing all routes for the day
        });
      }
    });

    // Update daily totals for all entries of this date
    entries.forEach((entry) => {
      if (entry.date === dateStr) {
        entry.dailyTotal = dailyTotal;
      }
    });
  });

  return entries;
};

/**
 * Export mileage data as CSV
 * @param year Optional year filter (1-12)
 * @param month Optional month filter (1-12)
 */
export const exportMileageCSV = async (year?: number, month?: number): Promise<void> => {
  try {
    const entries = collectMileageData(year, month);

    // Handle empty data
    if (entries.length === 0) {
      // Create empty CSV with headers
      const headers = ["Date", "Time", "Order#", "Stop Address", "Miles", "Daily Total"];
      const csvContent = headers.join(",") + "\n";
      
      // Generate filename based on month if specified, otherwise use current date
      let fileName: string;
      if (year !== undefined && month !== undefined) {
        const monthStr = String(month).padStart(2, "0");
        fileName = `mileage-export-${year}-${monthStr}.csv`;
      } else {
        fileName = `mileage-export-${format(new Date(), "yyyy-MM-dd")}.csv`;
      }
      const fileUri = `${FileSystem.cacheDirectory}${fileName}`;

      // Write UTF-8 BOM + content
      const bom = "\uFEFF";
      await FileSystem.writeAsStringAsync(fileUri, bom + csvContent, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      const isAvailable = await Sharing.isAvailableAsync();
      if (isAvailable) {
        await Sharing.shareAsync(fileUri, {
          mimeType: "text/csv",
          dialogTitle: "Export Mileage (CSV)",
        });
      } else {
        throw new Error("Sharing is not available on this device");
      }
      return;
    }

    // Create CSV content with proper formatting
    // Column order: Date | Time | Order# | Stop Address | Miles | Daily Total
    const headers = ["Date", "Time", "Order#", "Stop Address", "Miles", "Daily Total"];
    const csvRows: string[] = [];

    // Helper to escape CSV fields (only quote if contains comma, quote, or newline)
    // Note: We'll add padding spaces after escaping, so we don't quote for spaces alone
    const escapeCsvField = (field: string | number): string => {
      const str = String(field);
      // Only quote if contains comma, quote, or newline (not just spaces)
      if (str.includes(",") || str.includes('"') || str.includes("\n")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    // Helper to center-align a field (add padding on both sides)
    const centerAlign = (value: string, width: number): string => {
      const str = String(value);
      const padding = Math.max(0, width - str.length);
      const leftPad = Math.floor(padding / 2);
      const rightPad = padding - leftPad;
      return " ".repeat(leftPad) + str + " ".repeat(rightPad);
    };

    // Helper to left-align with trailing spaces (for wide column)
    const leftAlignWide = (value: string, width: number): string => {
      const str = String(value);
      const padding = Math.max(0, width - str.length);
      return str + " ".repeat(padding);
    };

    // Helper to right-align a field (add leading spaces)
    const rightAlign = (value: string, width: number): string => {
      const str = String(value);
      const padding = Math.max(0, width - str.length);
      return " ".repeat(padding) + str;
    };

    // Helper to right-align with trailing spaces (for wider column)
    const rightAlignWide = (value: string, width: number): string => {
      const str = String(value);
      const padding = Math.max(0, width - str.length);
      const leftPad = Math.floor(padding * 0.7); // More leading, less trailing
      const rightPad = padding - leftPad;
      return " ".repeat(leftPad) + str + " ".repeat(rightPad);
    };

    // Column widths matching the screenshot
    const COLUMN_WIDTHS = {
      date: 12,        // Narrow, center-aligned (unchanged)
      time: 10,        // Shortened by 20% (12 * 0.8 = 9.6, rounded to 10)
      orderNumber: 6,  // Shortened by 40% (10 * 0.6 = 6)
      stopAddress: 60, // Original width
      miles: 6,        // Shortened by 50% (11 * 0.5 = 5.5, rounded to 6)
      dailyTotal: 8,   // Shortened by 20% (10 * 0.8 = 8)
    };

    // Format headers with proper spacing
    const formattedHeaders = [
      centerAlign(headers[0], COLUMN_WIDTHS.date),
      centerAlign(headers[1], COLUMN_WIDTHS.time),
      centerAlign(headers[2], COLUMN_WIDTHS.orderNumber),
      leftAlignWide(headers[3], COLUMN_WIDTHS.stopAddress),
      rightAlignWide(headers[4], COLUMN_WIDTHS.miles),
      rightAlign(headers[5], COLUMN_WIDTHS.dailyTotal),
    ];
    csvRows.push(formattedHeaders.join(","));

    // Add data rows with proper formatting
    entries.forEach((entry) => {
      // Escape fields first (only quote if contains comma, quote, or newline)
      const dateStr = escapeCsvField(entry.date);
      const timeStr = escapeCsvField(entry.timestamp);
      const orderStr = escapeCsvField(entry.orderNumber || "");
      const addressStr = escapeCsvField(entry.stopAddress);
      const milesStr = entry.perStopMileage.toFixed(2);
      const dailyTotalStr = entry.dailyTotal.toFixed(2);

      // Apply padding/alignment after escaping
      const row = [
        centerAlign(dateStr, COLUMN_WIDTHS.date),           // Date - center-aligned, narrow
        centerAlign(timeStr, COLUMN_WIDTHS.time),           // Time - center-aligned, narrow
        centerAlign(orderStr, COLUMN_WIDTHS.orderNumber),  // Order# - center-aligned, narrow
        leftAlignWide(addressStr, COLUMN_WIDTHS.stopAddress), // Stop Address - left-aligned, very wide
        rightAlignWide(milesStr, COLUMN_WIDTHS.miles),      // Miles - right-aligned, wider
        rightAlign(dailyTotalStr, COLUMN_WIDTHS.dailyTotal), // Daily Total - right-aligned, narrow
      ];
      csvRows.push(row.join(","));
    });

    const csvContent = csvRows.join("\n");

    // Generate filename based on month if specified, otherwise use current date
    let fileName: string;
    if (year !== undefined && month !== undefined) {
      const monthStr = String(month).padStart(2, "0");
      fileName = `mileage-export-${year}-${monthStr}.csv`;
    } else {
      fileName = `mileage-export-${format(new Date(), "yyyy-MM-dd")}.csv`;
    }
    const fileUri = `${FileSystem.cacheDirectory}${fileName}`;

    // Add UTF-8 BOM for Excel/Numbers compatibility
    const bom = "\uFEFF";
    await FileSystem.writeAsStringAsync(fileUri, bom + csvContent, {
      encoding: FileSystem.EncodingType.UTF8,
    });

    // Share the file
    const isAvailable = await Sharing.isAvailableAsync();
    if (isAvailable) {
      await Sharing.shareAsync(fileUri, {
        mimeType: "text/csv",
        dialogTitle: "Export Mileage (CSV)",
      });
    } else {
      throw new Error("Sharing is not available on this device");
    }
  } catch (error) {
    console.error("[Mileage Export] Error exporting CSV:", error);
    throw error;
  }
};


