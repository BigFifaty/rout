import { DeliveryAddress, RouteHistory, Route } from "../types/delivery";
import { TipHistoryEntry } from "../state/tip-history-store";
import { VaultEntry } from "../state/vault-store";
import { normalizeAddress, normalizeUnit } from "../state/tip-history-store";
import { generateAppleMapsUrl } from "../utils/maps";
import * as Location from "expo-location";
import { getStoreAddress } from "../state/settings-store";
import { geocodeAddress } from "../utils/geocoding-service";

// McKinney, Texas addresses (realistic addresses near McKinney)
const MCKINNEY_ADDRESSES = [
  { street: "1200 N Central Expy", name: "The Heights Apartments" },
  { street: "1500 W University Dr", name: "University Place" },
  { street: "2000 S Custer Rd", name: "Custer Ridge" },
  { street: "2500 N Lake Forest Dr", name: "Lake Forest Estates" },
  { street: "3000 W Eldorado Pkwy", name: "Eldorado Commons" },
  { street: "3500 S Stonebridge Dr", name: "Stonebridge Village" },
  { street: "4000 N Hardin Blvd", name: "Hardin Park Apartments" },
  { street: "4500 W Virginia St", name: "Virginia Square" },
  { street: "5000 S Ridge Rd", name: "Ridge View" },
  { street: "5500 N McKinney Ranch Pkwy", name: "McKinney Ranch" },
  { street: "6000 W Louisiana St", name: "Louisiana Place" },
  { street: "6500 S Independence Pkwy", name: "Independence Square" },
  { street: "7000 N Lake Forest Dr", name: "Lake Forest Heights" },
  { street: "7500 W Eldorado Pkwy", name: "Eldorado Heights" },
  { street: "8000 S Custer Rd", name: "Custer Park" },
];

// Helper to generate apartment/unit number (90% numbers, 10% letters+numbers)
const generateAptUnit = (): string | null => {
  // 30% chance of no apt/unit
  if (randomInt(1, 10) <= 3) {
    return null;
  }
  
  // 90% of the time (when apt exists), use just numbers
  if (randomInt(1, 10) <= 9) {
    // Numbers only: 1-3 digits, sometimes with leading zeros
    const num = randomInt(1, 999);
    return num.toString();
  } else {
    // 10% of the time: numbers + letters (like "12A", "5B", "204C")
    const num = randomInt(1, 999);
    const letter = randomElement(["A", "B", "C", "D", "E", "F"]);
    return `${num}${letter}`;
  }
};

// Helper to get random element from array
const randomElement = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

// Helper to get random number in range
const randomInt = (min: number, max: number): number => Math.floor(Math.random() * (max - min + 1)) + min;

// Helper to get random float in range
const randomFloat = (min: number, max: number): number => Math.random() * (max - min) + min;

// Calculate Haversine distance between two coordinates in miles
const calculateDistanceMiles = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number => {
  const R = 3959; // Earth's radius in miles
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

// Generate a random coordinate within a radius (in miles) of a center point
const generateNearbyCoordinate = (
  centerLat: number,
  centerLon: number,
  maxRadiusMiles: number
): { latitude: number; longitude: number } => {
  // Convert miles to approximate degrees (rough approximation)
  // 1 degree latitude ≈ 69 miles
  // 1 degree longitude ≈ 69 * cos(latitude) miles
  const latRadius = maxRadiusMiles / 69;
  const lonRadius = maxRadiusMiles / (69 * Math.cos((centerLat * Math.PI) / 180));
  
  // Generate random angle and distance
  const angle = Math.random() * 2 * Math.PI;
  const distance = Math.random() * maxRadiusMiles;
  
  // Convert to lat/lon offset
  const latOffset = (distance / 69) * Math.cos(angle);
  const lonOffset = (distance / (69 * Math.cos((centerLat * Math.PI) / 180))) * Math.sin(angle);
  
  return {
    latitude: centerLat + latOffset,
    longitude: centerLon + lonOffset,
  };
};

// Generate dummy route history entries
export const generateDummyRoutes = (count: number = 5): RouteHistory[] => {
  const routes: RouteHistory[] = [];
  const now = Date.now();
  
  for (let i = 0; i < count; i++) {
    const daysAgo = i * 2; // Spread routes over time
    const createdAt = now - (daysAgo * 24 * 60 * 60 * 1000);
    const completedAt = createdAt + (randomInt(30, 120) * 60 * 1000); // 30-120 minutes later
    
    const addressCount = randomInt(2, 4); // 2-4 orders per card (no 5 or more)
    const addresses: DeliveryAddress[] = [];
    const orderNumbers: number[] = [];
    
    for (let j = 0; j < addressCount; j++) {
      const addr = randomElement(MCKINNEY_ADDRESSES);
      const orderNum = randomInt(10, 999); // 2-3 digits only
      orderNumbers.push(orderNum);
      
      // Generate apt/unit (90% numbers, 10% numbers+letters, 30% chance of no apt)
      const aptUnit = generateAptUnit();
      
      addresses.push({
        id: `dummy-${i}-${j}`,
        address: addr.street,
        apartmentNumber: aptUnit || undefined,
        notes: randomElement([
          "meet at door",
          "leave at door",
          "ring bell",
          "don't ring",
        ]),
        gateCode: randomInt(1, 10) > 7 ? `#${randomInt(1000, 9999)}` : undefined,
        orderNumber: orderNum,
        customerName: randomElement(["John", "Sarah", "Mike", "Emily", "David", "Lisa", "Chris", "Amy"]),
        tipAmount: randomFloat(2, 15),
        isCash: randomInt(1, 10) > 7,
        isCompleted: true,
      });
    }
    
    routes.push({
      id: `dummy-route-${i}`,
      name: `Orders: ${orderNumbers.slice(0, 3).join(" • ")}${orderNumbers.length > 3 ? ` +${orderNumbers.length - 3} more` : ""}`,
      addresses,
      addressCount,
      createdAt,
      completedAt,
      duration: completedAt - createdAt,
      estimatedDuration: randomInt(45, 90) * 60 * 1000,
      mapUrl: "",
      orderNumbers,
      emojiBadges: randomElement([["📦"], ["👋"], ["🔔"], ["📦", "👋"]]),
    });
  }
  
  return routes;
};

// Generate a single dummy route for OCR testing (returns Route, not RouteHistory)
// All stops will be within 1-5 miles of store location and within 1-2 miles of each other
export const generateDummyRoute = async (): Promise<Route> => {
  // Get store location from settings
  let storeLocation: { latitude: number; longitude: number } | null = null;
  try {
    const storeAddress = getStoreAddress();
    storeLocation = await geocodeAddress(storeAddress);
  } catch (error) {
    console.warn("[DummyRoute] Could not geocode store address:", error);
  }

  // If we can't get store location, fall back to McKinney addresses
  if (!storeLocation) {
    console.warn("[DummyRoute] No store location, using McKinney addresses as fallback");
    const addressCount = randomInt(2, 4);
    const addresses: DeliveryAddress[] = [];
    const orderNumbers: number[] = [];
    
    for (let j = 0; j < addressCount; j++) {
      const addr = randomElement(MCKINNEY_ADDRESSES);
      const orderNum = randomInt(10, 999);
      orderNumbers.push(orderNum);
      const aptUnit = generateAptUnit();
      
      addresses.push({
        id: `dummy-ocr-${Date.now()}-${j}`,
        address: addr.street,
        apartmentNumber: aptUnit || undefined,
        notes: randomElement(["meet at door", "leave at door", "ring bell", "don't ring"]),
        gateCode: randomInt(1, 10) > 7 ? `#${randomInt(1000, 9999)}` : undefined,
        orderNumber: orderNum,
        customerName: randomElement(["John", "Sarah", "Mike", "Emily", "David", "Lisa", "Chris", "Amy"]),
        tipAmount: randomFloat(2, 15),
        isCash: randomInt(1, 10) > 7,
        isCompleted: false,
      });
    }
    
    const routeName = `Orders: ${orderNumbers.slice(0, 3).join(" • ")}${orderNumbers.length > 3 ? ` +${orderNumbers.length - 3} more` : ""}`;
    
    return {
      id: `route-${Date.now()}`,
      name: routeName,
      addresses,
      createdAt: Date.now(),
      mapUrl: generateAppleMapsUrl(addresses),
      orderNumbers,
      plannedDurationMinutes: randomInt(45, 90),
    };
  }

  // Generate addresses near store location
  const addressCount = randomInt(2, 4); // 2-4 orders per card
  const addresses: DeliveryAddress[] = [];
  const orderNumbers: number[] = [];
  const coordinates: Array<{ latitude: number; longitude: number }> = [];
  
  // Generate first coordinate within 1-5 miles of store
  const firstRadius = randomFloat(1, 5);
  let firstCoord = generateNearbyCoordinate(storeLocation.latitude, storeLocation.longitude, firstRadius);
  coordinates.push(firstCoord);
  
  // Generate remaining coordinates within 1-2 miles of each other
  for (let i = 1; i < addressCount; i++) {
    let coord: { latitude: number; longitude: number };
    let valid = false;
    let attempts = 0;
    
    while (!valid && attempts < 50) {
      // Generate within 1-2 miles of the first coordinate (cluster approach)
      const radius = randomFloat(1, 2);
      coord = generateNearbyCoordinate(firstCoord.latitude, firstCoord.longitude, radius);
      
      // Check if it's within 1-5 miles of store
      const distanceFromStore = calculateDistanceMiles(
        storeLocation.latitude,
        storeLocation.longitude,
        coord.latitude,
        coord.longitude
      );
      
      if (distanceFromStore > 5 || distanceFromStore < 1) {
        attempts++;
        continue;
      }
      
      // Check if it's within 2 miles of all existing coordinates
      let allWithinRange = true;
      for (const existingCoord of coordinates) {
        const distance = calculateDistanceMiles(
          existingCoord.latitude,
          existingCoord.longitude,
          coord.latitude,
          coord.longitude
        );
        if (distance > 2) {
          allWithinRange = false;
          break;
        }
      }
      
      if (allWithinRange) {
        valid = true;
      } else {
        attempts++;
      }
    }
    
    // If we couldn't find a valid coordinate after many attempts, use one close to first
    if (!valid) {
      const radius = randomFloat(0.5, 1.5);
      coord = generateNearbyCoordinate(firstCoord.latitude, firstCoord.longitude, radius);
    }
    
    coordinates.push(coord);
  }
  
  // Reverse geocode coordinates to get addresses
  for (let j = 0; j < coordinates.length; j++) {
    const coord = coordinates[j];
    const orderNum = randomInt(10, 999); // 2-3 digits only
    orderNumbers.push(orderNum);
    
    // Try to reverse geocode the coordinate
    let address = "";
    try {
      const results = await Location.reverseGeocodeAsync({
        latitude: coord.latitude,
        longitude: coord.longitude,
      });
      
      if (results && results.length > 0) {
        const result = results[0];
        // Build address from reverse geocode result
        const streetParts = [
          result.streetNumber,
          result.street,
        ].filter(Boolean);
        address = streetParts.join(" ") || `Near ${coord.latitude.toFixed(4)}, ${coord.longitude.toFixed(4)}`;
      } else {
        address = `Near ${coord.latitude.toFixed(4)}, ${coord.longitude.toFixed(4)}`;
      }
    } catch (error) {
      console.warn("[DummyRoute] Reverse geocoding failed:", error);
      address = `Near ${coord.latitude.toFixed(4)}, ${coord.longitude.toFixed(4)}`;
    }
    
    // Generate apt/unit (90% numbers, 10% numbers+letters, 30% chance of no apt)
    const aptUnit = generateAptUnit();
    
    addresses.push({
      id: `dummy-ocr-${Date.now()}-${j}`,
      address,
      latitude: coord.latitude,
      longitude: coord.longitude,
      apartmentNumber: aptUnit || undefined,
      notes: randomElement([
        "meet at door",
        "leave at door",
        "ring bell",
        "don't ring",
      ]),
      gateCode: randomInt(1, 10) > 7 ? `#${randomInt(1000, 9999)}` : undefined,
      orderNumber: orderNum,
      customerName: randomElement(["John", "Sarah", "Mike", "Emily", "David", "Lisa", "Chris", "Amy"]),
      tipAmount: randomFloat(2, 15),
      isCash: randomInt(1, 10) > 7,
      isCompleted: false, // Not completed yet for new route
    });
  }
  
  const routeName = `Orders: ${orderNumbers.slice(0, 3).join(" • ")}${orderNumbers.length > 3 ? ` +${orderNumbers.length - 3} more` : ""}`;
  
  return {
    id: `route-${Date.now()}`,
    name: routeName,
    addresses,
    createdAt: Date.now(),
    mapUrl: generateAppleMapsUrl(addresses),
    orderNumbers,
    plannedDurationMinutes: randomInt(45, 90), // Random planned duration
  };
};

// Generate dummy tip history entries
export const generateDummyTips = (count: number = 30): TipHistoryEntry[] => {
  const tips: TipHistoryEntry[] = [];
  const now = Date.now();
  
  for (let i = 0; i < count; i++) {
    const daysAgo = randomInt(0, 14);
    const timestamp = now - (daysAgo * 24 * 60 * 60 * 1000);
    
    const addr = randomElement(MCKINNEY_ADDRESSES);
    const address = addr.street;
    const addrCore = normalizeAddress(address);
    // Generate apt/unit for tips too (90% numbers, 10% numbers+letters, 30% chance of no apt)
    const aptUnit = generateAptUnit();
    const unitKey = normalizeUnit(aptUnit || null);
    const orderKey = `dummy-tip-${i}`;
    const tip = randomFloat(0, 20);
    const paymentType = randomInt(1, 10) > 7 ? "cash" : "card";
    
    tips.push({
      addrCore,
      unitKey,
      orderKey,
      tip: Math.round(tip * 100) / 100,
      timestamp,
      paymentType,
    });
  }
  
  return tips;
};

// Generate dummy vault entries
export const generateDummyVaultEntries = (count: number = 8): VaultEntry[] => {
  const entries: VaultEntry[] = [];
  const now = Date.now();
  
  const usedAddresses = new Set<string>();
  
  for (let i = 0; i < count; i++) {
    let addr = randomElement(MCKINNEY_ADDRESSES);
    // Generate apt/unit for vault entries (90% numbers, 10% numbers+letters, 30% chance of no apt)
    let aptUnit = generateAptUnit();
    let addressKey = `${addr.street}-${aptUnit || ""}`;
    
    // Avoid duplicates
    let attempts = 0;
    while (usedAddresses.has(addressKey) && attempts < 20) {
      addr = randomElement(MCKINNEY_ADDRESSES);
      aptUnit = generateAptUnit();
      addressKey = `${addr.street}-${aptUnit || ""}`;
      attempts++;
    }
    usedAddresses.add(addressKey);
    
    const address = addr.street;
    const category = randomElement<"apartment" | "hotel" | "business" | "other">([
      "apartment",
      "apartment",
      "apartment",
      "hotel",
      "business",
      "other",
    ]);
    
    entries.push({
      id: `dummy-vault-${i}`,
      name: addr.name,
      address,
      gateCodes: randomInt(1, 10) > 6 ? [`#${randomInt(1000, 9999)}`] : [],
      notes: randomElement([
        "Second floor",
        "Building A",
        "Ring doorbell",
        "Leave at front desk",
        "Call on arrival",
        "",
      ]),
      category,
      createdAt: now - randomInt(0, 30) * 24 * 60 * 60 * 1000,
      updatedAt: now - randomInt(0, 30) * 24 * 60 * 60 * 1000,
    });
  }
  
  return entries;
};

