import { DeliveryAddress, RouteHistory } from "../types/delivery";
import { TipHistoryEntry } from "../state/tip-history-store";
import { VaultEntry } from "../state/vault-store";
import { normalizeAddress, normalizeUnit } from "../state/tip-history-store";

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

