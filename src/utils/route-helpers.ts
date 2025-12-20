import { DeliveryAddress, Route } from "../types/delivery";
import { VaultEntry } from "../state/vault-store";
import { RouteHistory } from "../types/delivery";
import { format } from "date-fns";
import { generateAppleMapsUrl } from "./maps";
import { calculateRouteETAMinutes } from "./route-eta";
import { geocodeAddress } from "./geocoding-service";
import { getStoreAddress, isStoreAddressSet } from "../state/settings-store";

/**
 * Get address autocomplete suggestions from Vault and recent addresses
 * Sorted by match quality (exact match > starts with > contains)
 */
export const getAddressAutocompleteSuggestions = (
  query: string,
  vaultEntries: VaultEntry[],
  routeHistory: RouteHistory[]
): Array<{ address: string; source: "vault" | "recent"; apartmentNumber?: string; gateCode?: string }> => {
  const lowerQuery = query.toLowerCase().trim();
  const allSuggestions: Array<{ address: string; source: "vault" | "recent"; apartmentNumber?: string; gateCode?: string; score: number }> = [];

  if (!lowerQuery) {
    // If no query, return recent addresses (last 20 unique)
    const recentAddresses = new Set<string>();
    for (const route of routeHistory) {
      if (route.addresses) {
        for (const addr of route.addresses) {
          if (!recentAddresses.has(addr.address.toLowerCase().trim()) && recentAddresses.size < 20) {
            recentAddresses.add(addr.address.toLowerCase().trim());
            allSuggestions.push({
              address: addr.address,
              source: "recent",
              apartmentNumber: addr.apartmentNumber,
              gateCode: addr.gateCode,
              score: 0,
            });
          }
        }
      }
    }
    return allSuggestions.map(({ score, ...rest }) => rest);
  }

  // Helper function to calculate match score
  const getMatchScore = (address: string, searchText: string): number => {
    const addrLower = address.toLowerCase().trim();
    const searchLower = searchText.toLowerCase();
    
    // Exact match gets highest score
    if (addrLower === searchLower) {
      return 1000;
    }
    // Starts with query gets high score
    if (addrLower.startsWith(searchLower)) {
      return 500 + (100 - Math.min(100, addrLower.length - searchLower.length));
    }
    // Contains query gets lower score
    if (addrLower.includes(searchLower)) {
      return 100 + (100 - Math.min(100, addrLower.length - searchLower.length));
    }
    return 0;
  };

  // Collect all vault entries that match
  const seenAddresses = new Set<string>();
  for (const entry of vaultEntries) {
    // Get all addresses (migrate legacy address field if needed)
    const entryAddresses = entry.addresses && entry.addresses.length > 0 
      ? entry.addresses 
      : (entry.address ? [entry.address] : []);
    
    // Use first address as primary for search text
    const primaryAddress = entryAddresses[0] || "";
    const allAddressesText = entryAddresses.join(" ");
    const searchText = `${entry.name} ${allAddressesText} ${entry.notes}`.toLowerCase();
    
    if (searchText.includes(lowerQuery)) {
      // Add all addresses from this entry that match
      for (const addr of entryAddresses) {
        const addrLower = addr.toLowerCase().trim();
        if (!seenAddresses.has(addrLower)) {
          seenAddresses.add(addrLower);
          const score = getMatchScore(addr, lowerQuery);
          allSuggestions.push({
            address: addr,
            source: "vault",
            apartmentNumber: entry.notes?.match(/apt|unit|room/i)?.[0] || undefined,
            gateCode: entry.gateCodes?.[0],
            score,
          });
        }
      }
    }
  }

  // Collect all recent addresses that match
  for (const route of routeHistory) {
    if (route.addresses) {
      for (const addr of route.addresses) {
        const addrLower = addr.address.toLowerCase().trim();
        if (addrLower.includes(lowerQuery) && !seenAddresses.has(addrLower)) {
          seenAddresses.add(addrLower);
          const score = getMatchScore(addr.address, lowerQuery);
          allSuggestions.push({
            address: addr.address,
            source: "recent",
            apartmentNumber: addr.apartmentNumber,
            gateCode: addr.gateCode,
            score,
          });
        }
      }
    }
  }

  // Sort by score (highest first), then limit to 20
  allSuggestions.sort((a, b) => b.score - a.score);
  
  return allSuggestions.slice(0, 20).map(({ score, ...rest }) => rest);
};

/**
 * Geocode an address string to get coordinates (uses geocoding service with caching/throttling)
 */
export const geocodeAddressForRoute = async (
  address: string
): Promise<{ latitude: number; longitude: number } | null> => {
  return geocodeAddress(address);
};

/**
 * Create a DeliveryAddress from manual input form data
 */
export const createDeliveryAddressFromManualInput = async (
  formData: {
    address: string;
    apartmentNumber?: string;
    specialInstructions?: string;
    tipAmount?: number;
    orderNumber?: number;
  }
): Promise<DeliveryAddress> => {
  // Geocode the address
  const coords = await geocodeAddressForRoute(formData.address);
  if (!coords) {
    console.warn(`[RouteHelpers] Could not geocode address: ${formData.address}`);
    // Still create the address without coordinates - geocoding can happen later
  }

  return {
    id: `manual-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    address: formData.address,
    apartmentNumber: formData.apartmentNumber,
    specialInstructions: formData.specialInstructions,
    tipAmount: formData.tipAmount,
    orderNumber: formData.orderNumber,
    latitude: coords?.latitude,
    longitude: coords?.longitude,
    isCompleted: false,
  };
};

import { autoAssignOrderNumbers } from "./order-number-assignment";

/**
 * Create a new route with manual stops
 */
export const createRouteWithManualStops = async (
  addresses: DeliveryAddress[]
): Promise<Route> => {
  // Auto-assign order numbers for addresses that don't have one
  autoAssignOrderNumbers(addresses);

  const routeId = `route-${Date.now()}`;
  const routeName = `Manual Route - ${format(new Date(), "MMM d, yyyy")}`;
  // Only include order numbers that are actually set (not undefined)
  // Filter out auto-assigned numbers (negative) for the orderNumbers array
  const orderNumbers = addresses
    .map((addr) => addr.orderNumber)
    .filter((n) => n !== undefined && n !== null && n > 0) as number[];

  // Generate map URL (buildAppleMapsUrl automatically adds return-to-store)
  const mapUrl = generateAppleMapsUrl(addresses);

  // Calculate route ETA (store → stops → store)
  const plannedDurationMinutes = await calculateRouteETAMinutes(addresses);

  return {
    id: routeId,
    name: routeName,
    addresses,
    createdAt: Date.now(),
    mapUrl,
    orderNumbers: orderNumbers.length > 0 ? orderNumbers : undefined,
    plannedDurationMinutes: plannedDurationMinutes || undefined, // Set ETA if calculated
    // No imageUri for manual routes
  };
};

/**
 * Append stops to an existing route (before return-to-store if present)
 */
export const appendStopsToRoute = async (
  currentRoute: Route,
  newAddresses: DeliveryAddress[]
): Promise<Route> => {
  // Only handle return-to-store if store address is actually set
  let updatedAddresses: DeliveryAddress[];
  
  if (isStoreAddressSet()) {
    // Get store address from settings
    const storeAddress = getStoreAddress();
    const storeAddressLower = storeAddress.toLowerCase();
    
    // Check if return-to-store address is already in the route
    const hasReturnToStore = currentRoute.addresses.some(
      (addr) => {
        const addrLower = addr.address.toLowerCase();
        return addrLower.includes(storeAddressLower) ||
               addrLower.includes("dominoes") ||
               addrLower.includes("domino's");
      }
    );

    if (hasReturnToStore) {
      // Insert new addresses before the return-to-store stop
      const customerStops = currentRoute.addresses.filter(
        (addr) => {
          const addrLower = addr.address.toLowerCase();
          return !addrLower.includes(storeAddressLower) &&
                 !addrLower.includes("dominoes") &&
                 !addrLower.includes("domino's");
        }
      );
      const returnStop = currentRoute.addresses.find(
        (addr) => {
          const addrLower = addr.address.toLowerCase();
          return addrLower.includes(storeAddressLower) ||
                 addrLower.includes("dominoes") ||
                 addrLower.includes("domino's");
        }
      );
      updatedAddresses = [...customerStops, ...newAddresses];
      if (returnStop) {
        updatedAddresses.push(returnStop);
      }
    } else {
      // No return-to-store yet, just append
      updatedAddresses = [...currentRoute.addresses, ...newAddresses];
    }
  } else {
    // No store address set, just append new addresses
    updatedAddresses = [...currentRoute.addresses, ...newAddresses];
  }

  // Update order numbers (only include defined order numbers)
  const existingOrderNumbers = currentRoute.orderNumbers || [];
  const newOrderNumbers = newAddresses.map((addr) => addr.orderNumber).filter((n) => n !== undefined && n > 0) as number[];
  const allOrderNumbers = [...existingOrderNumbers, ...newOrderNumbers].filter((n) => n > 0);

  // Regenerate map URL with updated addresses
  const mapUrl = generateAppleMapsUrl(updatedAddresses);

  // Recalculate route ETA with updated addresses
  const plannedDurationMinutes = await calculateRouteETAMinutes(updatedAddresses);

  return {
    ...currentRoute,
    addresses: updatedAddresses,
    orderNumbers: allOrderNumbers.length > 0 ? allOrderNumbers : undefined,
    mapUrl,
    plannedDurationMinutes: plannedDurationMinutes || undefined, // Set ETA if calculated
  };
};

