import { DeliveryAddress } from "../types/delivery";
import * as Linking from "expo-linking";
import { Alert, Platform } from "react-native";
import { getStoreAddress, isStoreAddressSet } from "../state/settings-store";

/**
 * Build a complete address string for Google Maps on Android
 * Ensures we use the full address (street, city, state, ZIP) to avoid pin misplacement
 * On Android, Google Maps needs complete addresses for accurate geocoding
 */
const buildFullAddressForAndroid = (address: DeliveryAddress): string => {
  // Use the address field as-is - it should contain the full address string
  // The address field from OCR includes street, city, state, and ZIP together
  // We use it directly to ensure Google Maps gets complete location information
  let fullAddress = address.address.trim();
  
  // If apartment number exists, append it to the address for better accuracy
  // Google Maps handles apartment numbers well when included in the address string
  if (address.apartmentNumber) {
    // Check if apartment number is already in the address string
    const aptLower = address.apartmentNumber.toLowerCase();
    const addressLower = fullAddress.toLowerCase();
    
    if (!addressLower.includes(aptLower) && !addressLower.includes(`apt ${aptLower}`) && !addressLower.includes(`unit ${aptLower}`)) {
      // Append apartment number if not already present
      fullAddress = `${fullAddress}, ${address.apartmentNumber}`;
    }
  }
  
  return fullAddress;
};

/**
 * Build Google Maps URL for multiple delivery addresses (Android)
 * De-duplicates and filters empty/invalid addresses
 * Automatically appends Domino's store as hidden final stop (not shown in UI)
 * Uses HTTPS format for better reliability on Android
 * Uses full address strings (street, city, state, ZIP) for accurate pin placement
 * Format: https://www.google.com/maps/dir/?api=1&destination=STOP1&waypoints=STOP2|STOP3|DOMINOES&travelmode=driving
 */
export const buildGoogleMapsUrl = (stops: DeliveryAddress[]): string => {
  // Filter and deduplicate addresses
  const validStops = stops.filter(
    (stop, index, self) =>
      stop.address &&
      stop.address.trim().length > 0 &&
      self.findIndex((s) => s.address === stop.address) === index
  );

  if (validStops.length === 0) {
    return "";
  }

  // Build address list using full addresses for Android accuracy
  // Use complete address strings (street, city, state, ZIP) to avoid pin misplacement
  const addressList = validStops.map((addr) => buildFullAddressForAndroid(addr));
  
  // Only add store address if user has actually set it (not using default)
  if (isStoreAddressSet()) {
    const storeAddress = getStoreAddress();
    const storeAddressLower = storeAddress.toLowerCase();

    // Check if store address is already in the list
    const hasStoreAddress = validStops.some(
      (stop) => {
        const stopLower = stop.address.toLowerCase();
        return stopLower.includes(storeAddressLower) ||
               stopLower.includes("dominoes") ||
               stopLower.includes("domino's");
      }
    );

    // Append store address if not already present
    if (!hasStoreAddress) {
      addressList.push(storeAddress);
    }
  }

  // Use HTTPS format for better reliability on Android
  if (addressList.length === 1) {
    const encodedAddress = encodeURIComponent(addressList[0]);
    return `https://www.google.com/maps/dir/?api=1&destination=${encodedAddress}&travelmode=driving`;
  }

  // Multiple destinations - last stop (Domino's store) is destination, earlier stops are waypoints
  const destination = encodeURIComponent(addressList[addressList.length - 1]);
  const waypoints = addressList.slice(0, -1)
    .map((addr) => encodeURIComponent(addr))
    .join("|");

  return `https://www.google.com/maps/dir/?api=1&destination=${destination}&waypoints=${waypoints}&travelmode=driving`;
};

/**
 * Build Apple Maps URL for multiple delivery addresses
 * De-duplicates and filters empty/invalid addresses
 * Automatically appends Domino's store as hidden final stop (not shown in UI)
 * Format: maps://?daddr=STOP1+to:STOP2+to:STOP3+to:DOMINOES&dirflg=d
 */
export const buildAppleMapsUrl = (stops: DeliveryAddress[]): string => {
  // Filter and deduplicate addresses
  const validStops = stops.filter(
    (stop, index, self) =>
      stop.address &&
      stop.address.trim().length > 0 &&
      self.findIndex((s) => s.address === stop.address) === index
  );

  if (validStops.length === 0) {
    return "";
  }

  // Build address list - only add store address if it's actually set by user
  const addressList = validStops.map((addr) => addr.address);
  
  // Only add store address if user has actually set it (not using default)
  if (isStoreAddressSet()) {
    const storeAddress = getStoreAddress();
    const storeAddressLower = storeAddress.toLowerCase();

    // Check if store address is already in the list
    const hasStoreAddress = validStops.some(
      (stop) => {
        const stopLower = stop.address.toLowerCase();
        return stopLower.includes(storeAddressLower) ||
               stopLower.includes("dominoes") ||
               stopLower.includes("domino's");
      }
    );

    // Append store address if not already present
    if (!hasStoreAddress) {
      addressList.push(storeAddress);
    }
  }

  if (addressList.length === 1) {
    const encodedAddress = encodeURIComponent(addressList[0]);
    return `maps://?daddr=${encodedAddress}&dirflg=d`;
  }

  // Multiple destinations - build proper multi-stop route
  const encodedStops = addressList
    .map((addr) => encodeURIComponent(addr))
    .join("+to:");

  return `maps://?daddr=${encodedStops}&dirflg=d`;
};

/**
 * Start navigation with platform-specific maps app
 * Uses Google Maps on Android and Apple Maps on iOS
 */
export const startNavigation = async (
  stops: DeliveryAddress[]
): Promise<{ success: boolean; usedInApp: boolean; error?: string }> => {
  try {
    if (stops.length === 0) {
      return { success: false, usedInApp: false, error: "No stops provided" };
    }

    // Build platform-specific URL
    let url: string;
    if (Platform.OS === "android") {
      // Android: Always use Google Maps HTTPS URL
      url = buildGoogleMapsUrl(stops);
      // Safety check: Ensure we never use Apple Maps URLs on Android
      if (url.startsWith("maps://")) {
        console.error("[Maps] Error: Apple Maps URL detected on Android, falling back to Google Maps");
        url = buildGoogleMapsUrl(stops); // Rebuild to ensure correct format
      }
    } else {
      // iOS: Use Apple Maps
      url = buildAppleMapsUrl(stops);
    }
    
    if (!url) {
      return {
        success: false,
        usedInApp: false,
        error: "No valid addresses found",
      };
    }

    // Safety check: Prevent Apple Maps URLs on Android
    if (Platform.OS === "android" && url.startsWith("maps://")) {
      console.error("[Maps] Error: Attempted to use Apple Maps on Android, aborting");
      return {
        success: false,
        usedInApp: false,
        error: "Invalid maps URL for Android platform",
      };
    }

    // Check if we can open the URL
    const canOpen = await Linking.canOpenURL(url);
    if (!canOpen) {
      const mapApp = Platform.OS === "android" ? "Google Maps" : "Apple Maps";
      return {
        success: false,
        usedInApp: false,
        error: `Cannot open ${mapApp}`,
      };
    }

    // Open the appropriate maps app
    await Linking.openURL(url);

    return { success: true, usedInApp: false };
  } catch (error) {
    console.error("Error starting navigation:", error);
    return {
      success: false,
      usedInApp: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
};

/**
 * Legacy: Generate an Apple Maps URL for multiple delivery addresses
 * @deprecated Use buildAppleMapsUrl instead
 */
export const generateAppleMapsUrl = buildAppleMapsUrl;

/**
 * Legacy: Open Apple Maps with the route
 * @deprecated Use startNavigation instead
 */
export const openAppleMapsRoute = async (
  addresses: DeliveryAddress[]
): Promise<void> => {
  const result = await startNavigation(addresses);
  if (!result.success) {
    Alert.alert(
      "Navigation Error",
      result.error || "Could not open Apple Maps. Please try again."
    );
  }
};

/**
 * Open maps app for a single address (platform-specific)
 * Uses Google Maps on Android and Apple Maps on iOS
 */
/**
 * Open maps app for a single address (platform-specific)
 * Uses Google Maps on Android and Apple Maps on iOS
 * On Android, uses the full address string for accurate geocoding
 */
export const openSingleAddressInMaps = async (
  address: string
): Promise<void> => {
  try {
    // On Android, use the full address string as-is to ensure accurate pin placement
    // Google Maps needs complete addresses (street, city, state, ZIP) for best results
    const encodedAddress = encodeURIComponent(address.trim());
    // Use HTTPS format for Android (more reliable than google.navigation:)
    const url = Platform.OS === "android"
      ? `https://www.google.com/maps/dir/?api=1&destination=${encodedAddress}&travelmode=driving`
      : `maps://?daddr=${encodedAddress}&dirflg=d`;

    const canOpen = await Linking.canOpenURL(url);
    if (canOpen) {
      await Linking.openURL(url);
    } else {
      const mapApp = Platform.OS === "android" ? "Google Maps" : "Apple Maps";
      Alert.alert("Error", `Cannot open ${mapApp}`);
    }
  } catch (error) {
    const mapApp = Platform.OS === "android" ? "Google Maps" : "Apple Maps";
    Alert.alert("Error", `Failed to open ${mapApp}`);
  }
};
