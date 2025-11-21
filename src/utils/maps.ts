import { DeliveryAddress } from "../types/delivery";
import * as Linking from "expo-linking";
import { Alert, Platform } from "react-native";
import { getStoreAddress, isStoreAddressSet } from "../state/settings-store";

/**
 * Build Google Maps URL for multiple delivery addresses (Android)
 * De-duplicates and filters empty/invalid addresses
 * Automatically appends Domino's store as hidden final stop (not shown in UI)
 * Format: google.navigation:q=STOP1&waypoints=STOP2|STOP3|DOMINOES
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
    return `google.navigation:q=${encodedAddress}`;
  }

  // Multiple destinations - last stop (Domino's store) is destination, earlier stops are waypoints
  const destination = encodeURIComponent(addressList[addressList.length - 1]);
  const waypoints = addressList.slice(0, -1)
    .map((addr) => encodeURIComponent(addr))
    .join("|");

  return `google.navigation:q=${destination}&waypoints=${waypoints}`;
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
    const url = Platform.OS === "android" 
      ? buildGoogleMapsUrl(stops)
      : buildAppleMapsUrl(stops);
    
    if (!url) {
      return {
        success: false,
        usedInApp: false,
        error: "No valid addresses found",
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
export const openSingleAddressInMaps = async (
  address: string
): Promise<void> => {
  try {
    const encodedAddress = encodeURIComponent(address);
    const url = Platform.OS === "android"
      ? `google.navigation:q=${encodedAddress}`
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
