import { DeliveryAddress, RouteHistory, Route } from "../types/delivery";
import { TipHistoryEntry } from "../state/tip-history-store";
import { VaultEntry } from "../state/vault-store";
import { normalizeAddress, normalizeUnit } from "../state/tip-history-store";
import { generateAppleMapsUrl } from "../utils/maps";
import * as Location from "expo-location";
import { getStoreAddress } from "../state/settings-store";
import { geocodeAddress } from "../utils/geocoding-service";
import { getStartOfDay } from "./stats-analytics";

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

// Helper to round to exactly 2 decimal places (for tip amounts)
// Ensures the value always has exactly 2 decimal places when converted to string
const roundToTwoDecimals = (value: number): number => {
  return parseFloat((Math.round(value * 100) / 100).toFixed(2));
};

// Helper to generate a dummy phone number (non-existent but valid format)
const generateDummyPhoneNumber = (): string => {
  // Use 555-XXXX format (commonly used for fake/non-existent numbers)
  const areaCode = randomInt(200, 999); // Valid area code range
  const exchange = 555; // 555 is reserved for fictional numbers
  const number = randomInt(1000, 9999);
  return `${areaCode}-${exchange}-${number}`;
};

// Helper to generate notes for order cards (includes low chance for "call" instructions)
const generateOrderNotes = (): string => {
  // 7.5% chance for call instructions (reduced by half from 15%)
  // Using randomFloat for precise percentage: 0-100, check if <= 7.5
  if (randomFloat(0, 100) <= 7.5) {
    return randomElement([
      "call on arrival",
      "call customer",
      "call when here",
      "call before delivery",
    ]);
  }
  
  // 92.5% chance for regular instructions
  return randomElement([
    "meet at door",
    "leave at door",
    "ring bell",
    "don't ring",
  ]);
};

// Helper to check if notes contain call instructions
const isCallInstruction = (notes: string): boolean => {
  const notesLower = notes.toLowerCase();
  return notesLower.includes("call on arrival") ||
         notesLower.includes("call customer") ||
         notesLower.includes("call when here") ||
         notesLower.includes("call before delivery");
};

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
export const generateDummyRoutes = (count: number = 12): RouteHistory[] => {
  const routes: RouteHistory[] = [];
  const now = Date.now();
  
  for (let i = 0; i < count; i++) {
    // Spread routes over time, with more recent routes
    const daysAgo = i < 3 ? Math.floor(i / 2) : i * 2; // First 3 routes are today/yesterday, then spread out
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
      
      const isCashOrder = randomInt(1, 100) <= 18; // 18% chance for cash orders (low chance)
      const orderNotes = generateOrderNotes();
      const hasCallInstruction = isCallInstruction(orderNotes);
      addresses.push({
        id: `dummy-${i}-${j}`,
        address: addr.street,
        apartmentNumber: aptUnit || undefined,
        notes: orderNotes,
        phone: hasCallInstruction ? generateDummyPhoneNumber() : undefined, // Add phone number for call orders
        gateCode: randomInt(1, 10) > 7 ? `#${randomInt(1000, 9999)}` : undefined,
        orderNumber: orderNum,
        customerName: randomElement(["John", "Sarah", "Mike", "Emily", "David", "Lisa", "Chris", "Amy"]),
        tipAmount: roundToTwoDecimals(randomFloat(2, 15)),
        isCash: isCashOrder,
        total: isCashOrder ? roundToTwoDecimals(randomFloat(15, 45)) : undefined, // Cash orders need total for "DUE" display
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
      
      const isCashOrder = randomInt(1, 100) <= 18; // 18% chance for cash orders (low chance)
      const orderNotes = generateOrderNotes();
      const hasCallInstruction = isCallInstruction(orderNotes);
      addresses.push({
        id: `dummy-ocr-${Date.now()}-${j}`,
        address: addr.street,
        apartmentNumber: aptUnit || undefined,
        notes: orderNotes,
        phone: hasCallInstruction ? generateDummyPhoneNumber() : undefined, // Add phone number for call orders
        gateCode: randomInt(1, 10) > 7 ? `#${randomInt(1000, 9999)}` : undefined,
        orderNumber: orderNum,
        customerName: randomElement(["John", "Sarah", "Mike", "Emily", "David", "Lisa", "Chris", "Amy"]),
        tipAmount: roundToTwoDecimals(randomFloat(2, 15)),
        isCash: isCashOrder,
        total: isCashOrder ? roundToTwoDecimals(randomFloat(15, 45)) : undefined, // Cash orders need total for "DUE" display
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
    let coord: { latitude: number; longitude: number } = firstCoord; // Initialize with firstCoord as fallback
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
    
    const isCashOrder = randomInt(1, 100) <= 18; // 18% chance for cash orders (low chance)
    const orderNotes = generateOrderNotes();
    const hasCallInstruction = isCallInstruction(orderNotes);
    addresses.push({
      id: `dummy-ocr-${Date.now()}-${j}`,
      address,
      latitude: coord.latitude,
      longitude: coord.longitude,
      apartmentNumber: aptUnit || undefined,
      notes: orderNotes,
      phone: hasCallInstruction ? generateDummyPhoneNumber() : undefined, // Add phone number for call orders
      gateCode: randomInt(1, 10) > 7 ? `#${randomInt(1000, 9999)}` : undefined,
      orderNumber: orderNum,
      customerName: randomElement(["John", "Sarah", "Mike", "Emily", "David", "Lisa", "Chris", "Amy"]),
      tipAmount: randomFloat(2, 15),
      isCash: isCashOrder,
      total: isCashOrder ? randomFloat(15, 45) : undefined, // Cash orders need total for "DUE" display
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
// Monday-Tuesday: zero tips
// Wednesday-Sunday: tips with 30% variation between days
export const generateDummyTips = (count: number = 50): TipHistoryEntry[] => {
  const tips: TipHistoryEntry[] = [];
  const now = new Date();
  const today = new Date();
  
  // Monday (1) and Tuesday (2) have zero tips
  // Wednesday (3), Thursday (4), Friday (5), Saturday (6), Sunday (0) have tips
  const workDays = [3, 4, 5, 6, 0]; // Wed, Thu, Fri, Sat, Sun
  
  // Base tip amount per day (target ~$100-120 total for a day)
  // With ~10 tips per day at $4-8 each, average is ~$6 per tip
  const centerBaseTipAmount = 6.0;
  const dayVariation = 0.30; // 30% variation between days
  const tipVariation = 0.35; // 35% variation within a day
  
  // Get start of "today" using 3am cutoff (same logic as getTodayTipsTotal)
  const startOfToday = new Date(now);
  startOfToday.setHours(3, 0, 0, 0);
  // If current time is before 3am, use yesterday's 3am
  if (now.getHours() < 3) {
    startOfToday.setDate(startOfToday.getDate() - 1);
  }
  const startOfTodayTime = startOfToday.getTime();
  
  // Generate tips for the last 7 days (days 0-6) - primary data
  // Exception: Always generate tips for today (daysAgo === 0) regardless of day of week
  for (let daysAgo = 0; daysAgo < 7; daysAgo++) {
    const targetDate = new Date(today);
    targetDate.setDate(targetDate.getDate() - daysAgo);
    
    const dayOfWeek = targetDate.getDay();
    
    // Skip Monday (1) and Tuesday (2) - they have zero tips
    // BUT: Always generate tips for today (daysAgo === 0) so "Today's Tips" shows up
    if (daysAgo > 0 && (dayOfWeek === 1 || dayOfWeek === 2)) {
      continue;
    }
    
    // Only generate tips for Wed-Sun (or today if it's Mon/Tue)
    if (daysAgo > 0 && !workDays.includes(dayOfWeek)) {
      continue;
    }
    
    // Today (daysAgo === 0) always gets the highest base amount (+30% from center)
    // Other days get lower amounts to ensure today is always highest
    let dayBaseVariation: number;
    if (daysAgo === 0) {
      // Today: use maximum variation (+30%) to ensure it's always highest
      dayBaseVariation = dayVariation;
    } else {
      // Other days: use random variation between -30% and +20% (always less than today's +30%)
      dayBaseVariation = randomFloat(-dayVariation, dayVariation * 0.67); // Max +20% instead of +30%
    }
    const dayBaseTip = centerBaseTipAmount * (1 + dayBaseVariation);
    
    // Generate tips for this day (~10 tips per day across 5 days, or 10 for today if Mon/Tue)
    const tipsPerDay = daysAgo === 0 && (dayOfWeek === 1 || dayOfWeek === 2)
      ? 10 // Generate 10 tips for today if it's Mon/Tue
      : Math.floor(count / 5); // Distribute tips across 5 work days
    for (let i = 0; i < tipsPerDay; i++) {
      let timestamp: number;
      
      if (daysAgo === 0) {
        // For today, ensure timestamp is within "today" window (after startOfToday)
        // Generate random time between startOfToday and now
        const timeRange = Math.max(1000, now.getTime() - startOfTodayTime); // Ensure at least 1 second range
        const randomOffset = Math.random() * timeRange;
        timestamp = startOfTodayTime + randomOffset;
      } else {
        // For other days, spread throughout the day (3am to 3am next day)
        const dayStart = new Date(targetDate);
        dayStart.setHours(3, 0, 0, 0);
        const dayEnd = new Date(dayStart);
        dayEnd.setDate(dayEnd.getDate() + 1);
        const dayRange = dayEnd.getTime() - dayStart.getTime();
        const randomOffset = Math.random() * dayRange;
        timestamp = dayStart.getTime() + randomOffset;
      }
      
      // Tip amount varies by max 35% from the day's base
      const tipVariationAmount = randomFloat(-tipVariation, tipVariation);
      const tip = dayBaseTip * (1 + tipVariationAmount);
      
      const addr = randomElement(MCKINNEY_ADDRESSES);
      const address = addr.street;
      const addrCore = normalizeAddress(address);
      const aptUnit = generateAptUnit();
      const unitKey = normalizeUnit(aptUnit || null);
      const orderKey = `dummy-tip-${daysAgo}-${i}`;
      const paymentType = randomInt(1, 10) > 7 ? "cash" : "card";
      
      // Ensure tip is a valid positive number with exactly 2 decimal places
      const validTip = parseFloat(Math.max(0, Math.round(tip * 100) / 100).toFixed(2));
      
      tips.push({
        addrCore,
        unitKey,
        orderKey,
        tip: validTip,
        timestamp,
        paymentType,
      });
    }
  }
  
  // Generate tips for days 8-60 ago to cover:
  // - Days 8-14: previous 7 days (for Last 7 Days percentage comparison)
  // - Days 15-49: weeks 2-7 (for Recent Weeks Tips chart)
  // - Days 50-60: previous 30 days (for Last 30 Days percentage comparison)
  const remainingCount = count - tips.length;
  const tipsToGenerate = Math.max(remainingCount, 300); // Ensure at least 300 tips for good coverage
  
  // Generate tips for all work days in the range 8-60 days ago
  // This ensures coverage across all weeks for Recent Weeks Tips chart
  let tipsGenerated = 0;
  for (let daysAgo = 8; daysAgo <= 60 && tipsGenerated < tipsToGenerate; daysAgo++) {
    const targetDate = new Date(today);
    targetDate.setDate(targetDate.getDate() - daysAgo);
    
    const dayOfWeek = targetDate.getDay();
    
    // Skip Monday and Tuesday
    if (dayOfWeek === 1 || dayOfWeek === 2) {
      continue;
    }
    
    // Only generate tips for Wed-Sun
    if (!workDays.includes(dayOfWeek)) {
      continue;
    }
    
    // Determine how many tips to generate for this day
    // More tips for days 8-14 (previous 7 days comparison) and days 50-60 (previous 30 days comparison)
    let tipsPerDay: number;
    if (daysAgo >= 8 && daysAgo <= 14) {
      // Previous 7 days: generate more tips for better comparison
      tipsPerDay = Math.floor((count * 0.8) / 5);
    } else if (daysAgo >= 50 && daysAgo <= 60) {
      // Previous 30 days: generate more tips for better comparison
      tipsPerDay = Math.floor((count * 0.6) / 5);
    } else {
      // Weeks 2-7: generate fewer tips but ensure coverage
      tipsPerDay = Math.floor((count * 0.4) / 5);
    }
    
    // Ensure at least 1 tip per work day for coverage
    tipsPerDay = Math.max(1, tipsPerDay);
    
    // Each day gets a different base amount (varies by ±30% from center)
    const dayBaseVariation = randomFloat(-dayVariation, dayVariation);
    const dayBaseTip = centerBaseTipAmount * (1 + dayBaseVariation);
    
    // Generate tips for this day
    for (let i = 0; i < tipsPerDay && tipsGenerated < tipsToGenerate; i++) {
      // Tip amount varies by max 35% from the day's base
      const tipVariationAmount = randomFloat(-tipVariation, tipVariation);
      const tip = dayBaseTip * (1 + tipVariationAmount);
      
      // Spread throughout the day (3am to 3am next day)
      const dayStart = new Date(targetDate);
      dayStart.setHours(3, 0, 0, 0);
      const dayEnd = new Date(dayStart);
      dayEnd.setDate(dayEnd.getDate() + 1);
      const dayRange = dayEnd.getTime() - dayStart.getTime();
      const randomOffset = Math.random() * dayRange;
      const timestamp = dayStart.getTime() + randomOffset;
      
      const addr = randomElement(MCKINNEY_ADDRESSES);
      const address = addr.street;
      const addrCore = normalizeAddress(address);
      const aptUnit = generateAptUnit();
      const unitKey = normalizeUnit(aptUnit || null);
      const orderKey = `dummy-tip-older-${daysAgo}-${i}`;
      const paymentType = randomInt(1, 10) > 7 ? "cash" : "card";
      
      // Ensure tip is a valid positive number with exactly 2 decimal places
      const validTip = parseFloat(Math.max(0, Math.round(tip * 100) / 100).toFixed(2));
      
      tips.push({
        addrCore,
        unitKey,
        orderKey,
        tip: validTip,
        timestamp,
        paymentType,
      });
      
      tipsGenerated++;
    }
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
 * Get week start timestamp (Monday 3am cutoff)
 */
const getWeekStart = (timestamp: number): number => {
  const date = new Date(timestamp);
  const monday = new Date(date);
  const dayOfWeek = date.getDay();
  const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1; // Monday is day 1
  monday.setDate(monday.getDate() - daysToMonday);
  monday.setHours(3, 0, 0, 0);

  // If current time is before 3am, use previous Monday
  if (date.getHours() < 3) {
    monday.setDate(monday.getDate() - 7);
  }

  return monday.getTime();
};

// Generate dummy mileage data
// Only 4 days of the week have mileage (work days), with similar amounts (max 35% variation)
export const generateDummyMileage = (): {
  dailyTotals: Record<string, number>;
  weeklyTotals: Record<string, number>;
  routeMilesById: Record<string, number>;
} => {
  const dailyTotals: Record<string, number> = {};
  const weeklyTotals: Record<string, number> = {};
  const routeMilesById: Record<string, number> = {};
  const today = new Date();
  
  // Choose 4 work days (Monday=1, Tuesday=2, Wednesday=3, Thursday=4)
  const workDays = [1, 2, 3, 4]; // Mon, Tue, Wed, Thu
  
  // Base mileage per day (realistic delivery mileage: ~40-60 miles per work day)
  const baseMileage = 50.0;
  const maxVariation = 0.35; // 35% maximum variation
  
  // Generate mileage for the last 7 days, but only on the 4 work days
  for (let daysAgo = 0; daysAgo < 7; daysAgo++) {
    const targetDate = new Date(today);
    targetDate.setDate(targetDate.getDate() - daysAgo);
    targetDate.setHours(12, 0, 0, 0); // Set to noon for consistent date calculation
    
    const dayOfWeek = targetDate.getDay();
    
    // Only generate mileage for work days
    if (!workDays.includes(dayOfWeek)) {
      continue; // Skip non-work days (Friday, Saturday, Sunday)
    }
    
    // Calculate mileage for this day (base ± 35% max variation)
    const variation = randomFloat(-maxVariation, maxVariation);
    const dayMileage = baseMileage * (1 + variation);
    
    // Get date string and week start
    const dateString = getDateString(targetDate.getTime());
    const weekStart = getWeekStart(targetDate.getTime());
    const weekStartStr = String(weekStart);
    
    // Add to daily totals
    dailyTotals[dateString] = Math.round(dayMileage * 100) / 100;
    
    // Add to weekly totals
    weeklyTotals[weekStartStr] = (weeklyTotals[weekStartStr] || 0) + Math.round(dayMileage * 100) / 100;
  }
  
  // Generate mileage for older work days (8-14 days ago)
  for (let daysAgo = 8; daysAgo <= 14; daysAgo++) {
    const targetDate = new Date(today);
    targetDate.setDate(targetDate.getDate() - daysAgo);
    targetDate.setHours(12, 0, 0, 0);
    
    const dayOfWeek = targetDate.getDay();
    
    // Only generate mileage for work days
    if (!workDays.includes(dayOfWeek)) {
      continue; // Skip non-work days
    }
    
    // Use similar mileage amounts (base ± 35%)
    const variation = randomFloat(-maxVariation, maxVariation);
    const dayMileage = baseMileage * (1 + variation);
    
    // Get date string and week start
    const dateString = getDateString(targetDate.getTime());
    const weekStart = getWeekStart(targetDate.getTime());
    const weekStartStr = String(weekStart);
    
    // Add to daily totals
    dailyTotals[dateString] = Math.round(dayMileage * 100) / 100;
    
    // Add to weekly totals
    weeklyTotals[weekStartStr] = (weeklyTotals[weekStartStr] || 0) + Math.round(dayMileage * 100) / 100;
  }
  
  // Optionally add route-specific mileage for dummy routes
  // This will be handled separately when routes are added
  
  return {
    dailyTotals,
    weeklyTotals,
    routeMilesById,
  };
};

