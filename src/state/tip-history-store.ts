import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";

export interface TipHistoryEntry {
  // Legacy field for backward compatibility (will be migrated)
  addressId?: string;
  // New fields: split address core and unit
  addrCore: string; // normalized address WITHOUT unit text
  unitKey: string | null; // normalized unit (e.g., "B1211") or null for building-level
  orderKey?: string; // unique key for this order (e.g., routeId:stopId) - optional for backward compatibility
  tip: number;
  timestamp: number;
  paymentType?: "cash" | "card"; // payment method - optional for backward compatibility
}

export interface LeaderboardEntry {
  addrCore: string;
  unitKey: string | null;
  avgTip: number;
  visits: number;
  displayLabel: string; // Formatted address for display
}

export interface TodayStats {
  avgTip: number;
  count: number;
}

export interface CashCardStats {
  cash: {
    percentage: number;
    avgTip: number;
    visits: number;
  };
  card: {
    percentage: number;
    avgTip: number;
    visits: number;
  };
}

export interface TrendDeltas {
  todayAvg: number;
  sevenDayAvg: number;
  delta: number; // today - sevenDay
  deltaPercent: number;
}

interface TipHistoryState {
  entries: TipHistoryEntry[];

  // Actions
  upsertTip: (address: string, apartmentNumber: string | undefined, orderKey: string, tip: number, paymentType?: "cash" | "card") => void;
  getTipsForAddress: (addressId: string) => TipHistoryEntry[]; // Legacy support
  clearTipsForAddress: (address: string, apartmentNumber?: string) => void;
  clearTipsForRoute: (routeId: string) => void;
  clearTodayTips: () => void;
  getTipStats: (address: string, apartmentNumber?: string) => {
    lastTip: number | null;
    avgTip: number | null;
    visits: number;
    isBuildingFallback: boolean; // true if using building-level stats (no unit match)
  } | null;
  
  // Stats selectors
  getTodayStats: () => TodayStats | null;
  getCashCardStats: () => CashCardStats | null;
  getUnitLeaderboard: (limit: number) => LeaderboardEntry[];
  getBuildingLeaderboard: (limit: number) => LeaderboardEntry[];
  getTrendDeltas: () => TrendDeltas | null;
  getLastFiveAvg: () => number | null;
  getMedianTip: () => number | null;
  getNonZeroTipRate: () => number; // percentage
  getTipsByDay: () => { day: string; avgTip: number; count: number }[];
  getTipsByHour: () => { hour: string; avgTip: number; count: number }[];
  getTopRepeatCustomers: (limit: number) => LeaderboardEntry[];
  getTodayTipsTotal: () => number; // Total tips added today (after 3am)
  getYesterdayTipsTotal: () => number; // Total tips added yesterday (after 3am)
  getThisWeekTipsByDay: () => { day: string; total: number; count: number }[]; // Tips by day for current week (Monday 3am to Sunday)
  getRecentWeeksTips: () => { week: string; total: number; count: number }[]; // Tips total for last 7 weeks
}

// Normalize unit: uppercase, trim, remove spaces, map aliases, keep letters/numbers
export const normalizeUnit = (unit: string | null | undefined): string | null => {
  if (!unit) return null;
  
  let normalized = unit.trim();
  if (!normalized) return null;
  
  // Map aliases to empty string (remove them)
  const aliases = ["apt", "unit", "ste", "suite", "#"];
  for (const alias of aliases) {
    // Case-insensitive replacement with word boundaries
    const regex = new RegExp(`\\b${alias}\\b`, "gi");
    normalized = normalized.replace(regex, "");
  }
  
  // Remove all spaces and hyphens, keep only letters and numbers
  normalized = normalized.replace(/[\s\-]/g, "");
  
  // Uppercase
  normalized = normalized.toUpperCase();
  
  // Keep only letters and numbers
  normalized = normalized.replace(/[^A-Z0-9]/g, "");
  
  return normalized || null;
};

// Normalize address: remove unit text, lowercase, trim
export const normalizeAddress = (address: string): string => {
  let normalized = address.trim();
  if (!normalized) return "";
  
  // Remove common unit patterns from address
  // Patterns: "Apt X", "Unit X", "Ste X", "Suite X", "#X", "Apt. X", etc.
  const unitPatterns = [
    /\b(apt|apartment|unit|ste|suite|#)\s*\.?\s*[a-z0-9\-]+\b/gi,
    /\b(apt|apartment|unit|ste|suite|#)\s*\.?\s*$/gi,
  ];
  
  for (const pattern of unitPatterns) {
    normalized = normalized.replace(pattern, "").trim();
  }
  
  // Clean up multiple spaces and trailing commas
  normalized = normalized.replace(/\s+/g, " ").replace(/,\s*,/g, ",").replace(/,\s*$/, "").trim();
  
  return normalized.toLowerCase();
};

// Extract unit from address string (for migration)
const extractUnitFromAddress = (address: string): string | null => {
  // Try to find unit patterns in address
  const unitPatterns = [
    /\b(apt|apartment|unit|ste|suite|#)\s*\.?\s*([a-z0-9\-]+)\b/gi,
  ];
  
  for (const pattern of unitPatterns) {
    const match = address.match(pattern);
    if (match && match[0]) {
      // Extract the unit part (everything after the alias)
      const parts = match[0].split(/\s+/);
      if (parts.length > 1) {
        return parts.slice(1).join(" ");
      }
      // If no space, try to extract after alias
      const aliasMatch = match[0].match(/(?:apt|apartment|unit|ste|suite|#)\s*\.?\s*(.+)/i);
      if (aliasMatch && aliasMatch[1]) {
        return aliasMatch[1];
      }
    }
  }
  
  return null;
};

// Legacy: Normalize address ID for backward compatibility
export const normalizeAddressId = (address: string, apartmentNumber?: string): string => {
  const normalizedAddress = address.trim().toLowerCase();
  const apt = apartmentNumber?.trim();
  return apt ? `${normalizedAddress}|${apt.toLowerCase()}` : normalizedAddress;
};

export const useTipHistoryStore = create<TipHistoryState>()(
  persist(
    (set, get) => {
      // Migration: Convert legacy entries to new format
      const migrateEntries = (entries: TipHistoryEntry[]): TipHistoryEntry[] => {
        return entries.map((entry) => {
          // If already migrated (has addrCore), return as-is
          if (entry.addrCore) {
            return entry;
          }
          
          // Legacy entry: try to extract addrCore and unitKey from addressId
          if (entry.addressId) {
            // Legacy format: "address|apt" or just "address"
            const parts = entry.addressId.split("|");
            const address = parts[0];
            const aptFromId = parts[1];
            
            // Try to extract unit from address string
            const extractedUnit = extractUnitFromAddress(address);
            const unit = aptFromId || extractedUnit || null;
            const unitKey = normalizeUnit(unit);
            const addrCore = normalizeAddress(address);
            
            return {
              ...entry,
              addrCore,
              unitKey,
              // Keep addressId for backward compatibility during migration
            };
          }
          
          // Fallback: create entry with empty addrCore (shouldn't happen)
          return {
            ...entry,
            addrCore: "",
            unitKey: null,
          };
        });
      };

      return {
        entries: [],

        upsertTip: (address, apartmentNumber, orderKey, tip, paymentType) => {
          set((state) => {
            // Migrate entries if needed
            const migratedEntries = migrateEntries(state.entries);
            
            const now = Date.now();
            const addrCore = normalizeAddress(address);
            const unitKey = normalizeUnit(apartmentNumber);
            
            // If orderKey is provided, check if entry exists for this orderKey
            // Find by orderKey first (orderKey is unique per order, so we can update even if address changed)
            if (orderKey) {
              const existingIndex = migratedEntries.findIndex(
                (entry) => entry.orderKey === orderKey
              );
              
              if (existingIndex !== -1) {
                // Update existing entry in place
                // Preserve original timestamp to prevent past tips from affecting today's total
                const updated = [...migratedEntries];
                updated[existingIndex] = {
                  ...updated[existingIndex],
                  tip,
                  addrCore, // Update address if it changed
                  unitKey, // Update unit if it changed
                  // Keep original timestamp - don't update to now when editing past tips
                  paymentType, // Update payment type if provided
                };
                return { entries: updated };
              }
            }
            
            // Insert new entry (either no orderKey provided, or no existing entry found)
            const newEntry: TipHistoryEntry = {
              addrCore,
              unitKey,
              orderKey,
              tip,
              timestamp: now,
              paymentType,
            };
            return { entries: [newEntry, ...migratedEntries] };
          });
        },

        getTipsForAddress: (addressId) => {
          // Legacy support: try to match by addressId
          const entries = migrateEntries(get().entries);
          return entries
            .filter((entry) => {
              // Check new format
              if (entry.addrCore && entry.unitKey) {
                const legacyId = `${entry.addrCore}|${entry.unitKey.toLowerCase()}`;
                return legacyId === addressId || entry.addrCore === addressId;
              }
              // Check legacy format
              return entry.addressId === addressId;
            })
            .sort((a, b) => b.timestamp - a.timestamp); // Most recent first
        },

        clearTipsForAddress: (address, apartmentNumber) => {
          set((state) => {
            const migratedEntries = migrateEntries(state.entries);
            const addrCore = normalizeAddress(address);
            const unitKey = normalizeUnit(apartmentNumber);
            
            // Remove entries matching both addrCore and unitKey
            return {
              entries: migratedEntries.filter(
                (entry) => !(entry.addrCore === addrCore && entry.unitKey === unitKey)
              ),
            };
          });
        },

        clearTipsForRoute: (routeId) => {
          set((state) => {
            const migratedEntries = migrateEntries(state.entries);
            // Remove all entries with orderKey starting with routeId:
            return {
              entries: migratedEntries.filter(
                (entry) => !entry.orderKey || !entry.orderKey.startsWith(`${routeId}:`)
              ),
            };
          });
        },

        clearTodayTips: () => {
          set((state) => {
            const migratedEntries = migrateEntries(state.entries);
            const now = new Date();
            // Get start of today at 3am
            const startOfToday = new Date(now);
            startOfToday.setHours(3, 0, 0, 0);
            // If current time is before 3am, use yesterday's 3am
            if (now.getHours() < 3) {
              startOfToday.setDate(startOfToday.getDate() - 1);
            }
            
            // Remove all entries from today onwards
            return {
              entries: migratedEntries.filter(
                (entry) => entry.timestamp < startOfToday.getTime()
              ),
            };
          });
        },

        getTipStats: (address, apartmentNumber) => {
          const entries = migrateEntries(get().entries);
          const addrCore = normalizeAddress(address);
          const unitKey = normalizeUnit(apartmentNumber);
          
          // Step 1: If unitKey present, try to find unit-specific entries
          let matchingEntries: TipHistoryEntry[] = [];
          let isBuildingFallback = false;
          
          if (unitKey) {
            matchingEntries = entries.filter(
              (entry) => entry.addrCore === addrCore && entry.unitKey === unitKey
            );
            
            // If no unit-specific entries found, fallback to building-level
            if (matchingEntries.length === 0) {
              isBuildingFallback = true;
              matchingEntries = entries.filter(
                (entry) => entry.addrCore === addrCore
              );
            }
          } else {
            // No unit provided, use building-level stats (not a fallback, just normal)
            matchingEntries = entries.filter(
              (entry) => entry.addrCore === addrCore
            );
          }
          
          if (matchingEntries.length === 0) return null;

          // Group by orderKey and take the latest entry per key
          // Handle old entries without orderKey by using timestamp as fallback key
          const groupedByOrderKey = new Map<string, TipHistoryEntry>();
          for (const entry of matchingEntries) {
            // Use orderKey if available, otherwise use timestamp as fallback for old entries
            const key = entry.orderKey || `legacy-${entry.timestamp}`;
            const existing = groupedByOrderKey.get(key);
            if (!existing || entry.timestamp > existing.timestamp) {
              groupedByOrderKey.set(key, entry);
            }
          }

          // Get unique visits (one per orderKey), sorted by timestamp (most recent first)
          const uniqueVisits = Array.from(groupedByOrderKey.values())
            .sort((a, b) => b.timestamp - a.timestamp);

          if (uniqueVisits.length === 0) return null;

          // Get last 5 unique visits
          const lastFive = uniqueVisits.slice(0, 5);
          
          // Include $0 tips - treat 0 as valid
          const lastTip = lastFive[0]?.tip !== undefined && lastFive[0]?.tip !== null ? lastFive[0].tip : null;
          const sum = lastFive.reduce((acc, entry) => acc + entry.tip, 0);
          const avgTip = lastFive.length > 0 ? sum / lastFive.length : null;
          const visits = uniqueVisits.length; // Count unique visits, not total entries

          return {
            // Omit Prev if not unit-specific (building-level stats, whether fallback or not)
            lastTip: unitKey && !isBuildingFallback ? lastTip : null,
            avgTip: avgTip !== null ? Math.round(avgTip * 100) / 100 : null,
            visits,
            isBuildingFallback, // Only true when unitKey provided but fell back to building-level
          };
        },

        getTodayStats: () => {
          const entries = migrateEntries(get().entries);
          const now = Date.now();
          const startOfToday = new Date().setHours(0, 0, 0, 0);
          
          const todayEntries = entries.filter((entry) => entry.timestamp >= startOfToday);
          if (todayEntries.length === 0) return null;
          
          // Group by orderKey to get unique visits
          const groupedByOrderKey = new Map<string, TipHistoryEntry>();
          for (const entry of todayEntries) {
            const key = entry.orderKey || `legacy-${entry.timestamp}`;
            const existing = groupedByOrderKey.get(key);
            if (!existing || entry.timestamp > existing.timestamp) {
              groupedByOrderKey.set(key, entry);
            }
          }
          
          const uniqueVisits = Array.from(groupedByOrderKey.values());
          const sum = uniqueVisits.reduce((acc, entry) => acc + entry.tip, 0);
          const avgTip = uniqueVisits.length > 0 ? sum / uniqueVisits.length : 0;
          
          return {
            avgTip: Math.round(avgTip * 100) / 100,
            count: uniqueVisits.length,
          };
        },

        getCashCardStats: () => {
          const entries = migrateEntries(get().entries);
          
          // Group by orderKey to get unique visits
          const groupedByOrderKey = new Map<string, TipHistoryEntry>();
          for (const entry of entries) {
            const key = entry.orderKey || `legacy-${entry.timestamp}`;
            const existing = groupedByOrderKey.get(key);
            if (!existing || entry.timestamp > existing.timestamp) {
              groupedByOrderKey.set(key, entry);
            }
          }
          
          const uniqueVisits = Array.from(groupedByOrderKey.values());
          
          // Treat entries without paymentType as card (false)
          const cashEntries = uniqueVisits.filter((e) => e.paymentType === "cash");
          const cardEntries = uniqueVisits.filter((e) => e.paymentType !== "cash"); // includes undefined/null
          
          const cashSum = cashEntries.reduce((acc, e) => acc + e.tip, 0);
          const cardSum = cardEntries.reduce((acc, e) => acc + e.tip, 0);
          
          const cashAvg = cashEntries.length > 0 ? cashSum / cashEntries.length : 0;
          const cardAvg = cardEntries.length > 0 ? cardSum / cardEntries.length : 0;
          
          const total = uniqueVisits.length;
          
          return {
            cash: {
              percentage: total > 0 ? Math.round((cashEntries.length / total) * 100) : 0,
              avgTip: Math.round(cashAvg * 100) / 100,
              visits: cashEntries.length,
            },
            card: {
              percentage: total > 0 ? Math.round((cardEntries.length / total) * 100) : 0,
              avgTip: Math.round(cardAvg * 100) / 100,
              visits: cardEntries.length,
            },
          };
        },

        getUnitLeaderboard: (limit) => {
          const entries = migrateEntries(get().entries);
          
          // Group by orderKey to get unique visits
          const groupedByOrderKey = new Map<string, TipHistoryEntry>();
          for (const entry of entries) {
            const key = entry.orderKey || `legacy-${entry.timestamp}`;
            const existing = groupedByOrderKey.get(key);
            if (!existing || entry.timestamp > existing.timestamp) {
              groupedByOrderKey.set(key, entry);
            }
          }
          
          const uniqueVisits = Array.from(groupedByOrderKey.values());
          
          // Group by addrCore + unitKey (only entries with unitKey)
          const byUnit = new Map<string, { entries: TipHistoryEntry[]; addrCore: string; unitKey: string }>();
          
          for (const entry of uniqueVisits) {
            if (entry.unitKey) {
              const key = `${entry.addrCore}|${entry.unitKey}`;
              if (!byUnit.has(key)) {
                byUnit.set(key, { entries: [], addrCore: entry.addrCore, unitKey: entry.unitKey });
              }
              byUnit.get(key)!.entries.push(entry);
            }
          }
          
          // Calculate averages and create leaderboard entries
          const leaderboard: LeaderboardEntry[] = [];
          
          for (const [key, data] of byUnit.entries()) {
            const sum = data.entries.reduce((acc, e) => acc + e.tip, 0);
            const avg = data.entries.length > 0 ? sum / data.entries.length : 0;
            
            // Create display label - capitalize words for better readability
            const addrDisplay = data.addrCore
              .split(" ")
              .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
              .join(" ");
            const displayLabel = `${addrDisplay} ${data.unitKey}`;
            
            leaderboard.push({
              addrCore: data.addrCore,
              unitKey: data.unitKey,
              avgTip: Math.round(avg * 100) / 100,
              visits: data.entries.length,
              displayLabel,
            });
          }
          
          // Sort by avgTip descending, limit
          return leaderboard
            .sort((a, b) => b.avgTip - a.avgTip)
            .slice(0, limit);
        },

        getBuildingLeaderboard: (limit) => {
          const entries = migrateEntries(get().entries);
          
          // Group by orderKey to get unique visits
          const groupedByOrderKey = new Map<string, TipHistoryEntry>();
          for (const entry of entries) {
            const key = entry.orderKey || `legacy-${entry.timestamp}`;
            const existing = groupedByOrderKey.get(key);
            if (!existing || entry.timestamp > existing.timestamp) {
              groupedByOrderKey.set(key, entry);
            }
          }
          
          const uniqueVisits = Array.from(groupedByOrderKey.values());
          
          // Group by addrCore (building-level, all entries for same addrCore)
          const byBuilding = new Map<string, TipHistoryEntry[]>();
          
          for (const entry of uniqueVisits) {
            if (!byBuilding.has(entry.addrCore)) {
              byBuilding.set(entry.addrCore, []);
            }
            byBuilding.get(entry.addrCore)!.push(entry);
          }
          
          // Calculate averages and create leaderboard entries
          const leaderboard: LeaderboardEntry[] = [];
          
          for (const [addrCore, buildingEntries] of byBuilding.entries()) {
            const sum = buildingEntries.reduce((acc, e) => acc + e.tip, 0);
            const avg = buildingEntries.length > 0 ? sum / buildingEntries.length : 0;
            
            // Capitalize words for better readability
            const addrDisplay = addrCore
              .split(" ")
              .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
              .join(" ");
            
            leaderboard.push({
              addrCore,
              unitKey: null,
              avgTip: Math.round(avg * 100) / 100,
              visits: buildingEntries.length,
              displayLabel: addrDisplay,
            });
          }
          
          // Sort by avgTip descending, limit
          return leaderboard
            .sort((a, b) => b.avgTip - a.avgTip)
            .slice(0, limit);
        },

        getTrendDeltas: () => {
          const entries = migrateEntries(get().entries);
          // Start of today at 3am
          const nowDate = new Date();
          const startOfTodayDate = new Date(nowDate);
          startOfTodayDate.setHours(3, 0, 0, 0);
          if (nowDate.getHours() < 3) {
            startOfTodayDate.setDate(startOfTodayDate.getDate() - 1);
          }
          const startOfToday = startOfTodayDate.getTime();
          // Last seven full days = 7 * 24h window starting from today's 3am
          const sevenDaysAgo = startOfToday - 7 * 24 * 60 * 60 * 1000;
          
          // Group by orderKey to get unique visits
          const groupedByOrderKey = new Map<string, TipHistoryEntry>();
          for (const entry of entries) {
            const key = entry.orderKey || `legacy-${entry.timestamp}`;
            const existing = groupedByOrderKey.get(key);
            if (!existing || entry.timestamp > existing.timestamp) {
              groupedByOrderKey.set(key, entry);
            }
          }
          
          const uniqueVisits = Array.from(groupedByOrderKey.values());
          
          const todayEntries = uniqueVisits.filter((e) => e.timestamp >= startOfToday);
          const sevenDayEntries = uniqueVisits.filter((e) => e.timestamp >= sevenDaysAgo);
          
          if (todayEntries.length === 0 || sevenDayEntries.length === 0) return null;
          
          const todaySum = todayEntries.reduce((acc, e) => acc + e.tip, 0);
          const sevenDaySum = sevenDayEntries.reduce((acc, e) => acc + e.tip, 0);
          
          const todayAvg = todayEntries.length > 0 ? todaySum / todayEntries.length : 0;
          const sevenDayAvg = sevenDayEntries.length > 0 ? sevenDaySum / sevenDayEntries.length : 0;
          
          const delta = todayAvg - sevenDayAvg;
          const deltaPercent = sevenDayAvg > 0 ? (delta / sevenDayAvg) * 100 : 0;
          
          return {
            todayAvg: Math.round(todayAvg * 100) / 100,
            sevenDayAvg: Math.round(sevenDayAvg * 100) / 100,
            delta: Math.round(delta * 100) / 100,
            deltaPercent: Math.round(deltaPercent * 10) / 10,
          };
        },

        getLastFiveAvg: () => {
          const entries = migrateEntries(get().entries);
          
          // Group by orderKey to get unique visits
          const groupedByOrderKey = new Map<string, TipHistoryEntry>();
          for (const entry of entries) {
            const key = entry.orderKey || `legacy-${entry.timestamp}`;
            const existing = groupedByOrderKey.get(key);
            if (!existing || entry.timestamp > existing.timestamp) {
              groupedByOrderKey.set(key, entry);
            }
          }
          
          const uniqueVisits = Array.from(groupedByOrderKey.values())
            .sort((a, b) => b.timestamp - a.timestamp)
            .slice(0, 5);
          
          if (uniqueVisits.length === 0) return null;
          
          const sum = uniqueVisits.reduce((acc, entry) => acc + entry.tip, 0);
          return Math.round((sum / uniqueVisits.length) * 100) / 100;
        },

        getMedianTip: () => {
          const entries = migrateEntries(get().entries);
          
          // Group by orderKey to get unique visits
          const groupedByOrderKey = new Map<string, TipHistoryEntry>();
          for (const entry of entries) {
            const key = entry.orderKey || `legacy-${entry.timestamp}`;
            const existing = groupedByOrderKey.get(key);
            if (!existing || entry.timestamp > existing.timestamp) {
              groupedByOrderKey.set(key, entry);
            }
          }
          
          const uniqueVisits = Array.from(groupedByOrderKey.values());
          if (uniqueVisits.length === 0) return null;
          
          const tips = uniqueVisits.map((e) => e.tip).sort((a, b) => a - b);
          const mid = Math.floor(tips.length / 2);
          
          if (tips.length % 2 === 0) {
            return Math.round(((tips[mid - 1] + tips[mid]) / 2) * 100) / 100;
          } else {
            return Math.round(tips[mid] * 100) / 100;
          }
        },

        getNonZeroTipRate: () => {
          const entries = migrateEntries(get().entries);
          
          // Group by orderKey to get unique visits
          const groupedByOrderKey = new Map<string, TipHistoryEntry>();
          for (const entry of entries) {
            const key = entry.orderKey || `legacy-${entry.timestamp}`;
            const existing = groupedByOrderKey.get(key);
            if (!existing || entry.timestamp > existing.timestamp) {
              groupedByOrderKey.set(key, entry);
            }
          }
          
          const uniqueVisits = Array.from(groupedByOrderKey.values());
          if (uniqueVisits.length === 0) return 0;
          
          const nonZero = uniqueVisits.filter((e) => e.tip > 0).length;
          return Math.round((nonZero / uniqueVisits.length) * 100);
        },

        getTipsByDay: () => {
          const entries = migrateEntries(get().entries);
          
          // Group by orderKey to get unique visits
          const groupedByOrderKey = new Map<string, TipHistoryEntry>();
          for (const entry of entries) {
            const key = entry.orderKey || `legacy-${entry.timestamp}`;
            const existing = groupedByOrderKey.get(key);
            if (!existing || entry.timestamp > existing.timestamp) {
              groupedByOrderKey.set(key, entry);
            }
          }
          
          const uniqueVisits = Array.from(groupedByOrderKey.values());
          
          // Group by weekday (0=Sunday, 1=Monday, ..., 6=Saturday)
          const byDay = new Map<number, TipHistoryEntry[]>();
          const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
          
          for (const entry of uniqueVisits) {
            const date = new Date(entry.timestamp);
            const dayOfWeek = date.getDay(); // 0-6
            if (!byDay.has(dayOfWeek)) {
              byDay.set(dayOfWeek, []);
            }
            byDay.get(dayOfWeek)!.push(entry);
          }
          
          // Create array for Mon-Sun (1-6, 0)
          const result: { day: string; avgTip: number; count: number }[] = [];
          const dayOrder = [1, 2, 3, 4, 5, 6, 0]; // Mon-Sun
          
          for (const dayIndex of dayOrder) {
            const dayEntries = byDay.get(dayIndex) || [];
            const sum = dayEntries.reduce((acc, e) => acc + e.tip, 0);
            const avg = dayEntries.length > 0 ? sum / dayEntries.length : 0;
            
            result.push({
              day: dayNames[dayIndex],
              avgTip: Math.round(avg * 100) / 100,
              count: dayEntries.length,
            });
          }
          
          return result;
        },

        getTipsByHour: () => {
          const entries = migrateEntries(get().entries);
          
          // Group by orderKey to get unique visits
          const groupedByOrderKey = new Map<string, TipHistoryEntry>();
          for (const entry of entries) {
            const key = entry.orderKey || `legacy-${entry.timestamp}`;
            const existing = groupedByOrderKey.get(key);
            if (!existing || entry.timestamp > existing.timestamp) {
              groupedByOrderKey.set(key, entry);
            }
          }
          
          const uniqueVisits = Array.from(groupedByOrderKey.values());
          
          // Group by hour (10:30am-1:00am, wrapping past midnight)
          const byHour = new Map<number, TipHistoryEntry[]>();
          
          for (const entry of uniqueVisits) {
            const date = new Date(entry.timestamp);
            let hour = date.getHours();
            const minutes = date.getMinutes();
            
            // Round to nearest hour bucket: 10:00-10:29 → 10, 10:30-11:29 → 11, etc.
            // We want to display 10:00am-1:00am, but collect data for 10:30am-1:00am
            // So: 10:00-10:29 → 10 (include), 10:30-11:29 → 11 (include), ..., 0:30-1:29 → 1 (include, but only up to 1:00am)
            let roundedHour = hour;
            if (minutes >= 30) {
              roundedHour = (hour + 1) % 24;
            }
            
            // Check if time is in range 10:00am-1:00am
            // Include: 10 (only if minutes < 30, i.e., 10:00-10:29), 11-23, 0, and 1 (only if from 0:30-1:00)
            const isInRange = 
              (hour === 10 && minutes < 30) || // 10:00-10:29
              roundedHour >= 11 || 
              roundedHour === 0 || 
              (roundedHour === 1 && hour === 0); // Only 0:30-0:59 rounded to 1
            
            if (isInRange) {
              if (!byHour.has(roundedHour)) {
                byHour.set(roundedHour, []);
              }
              byHour.get(roundedHour)!.push(entry);
            }
          }
          
          // Create array for hours 10:00am-1:00am
          const result: { hour: string; avgTip: number; count: number }[] = [];
          const hourOrder = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1];
          
          for (const hour of hourOrder) {
            const hourEntries = byHour.get(hour) || [];
            const sum = hourEntries.reduce((acc, e) => acc + e.tip, 0);
            const avg = hourEntries.length > 0 ? sum / hourEntries.length : 0;
            
            // Format hour label with am/pm (without :00)
            let hourLabel: string;
            if (hour === 0) {
              hourLabel = "12am";
            } else if (hour === 1) {
              hourLabel = "1am";
            } else if (hour === 10) {
              hourLabel = "10am";
            } else if (hour === 11) {
              hourLabel = "11am";
            } else if (hour === 12) {
              hourLabel = "12pm";
            } else if (hour < 12) {
              hourLabel = `${hour}am`;
            } else {
              hourLabel = `${hour - 12}pm`;
            }
            
            result.push({
              hour: hourLabel,
              avgTip: Math.round(avg * 100) / 100,
              count: hourEntries.length,
            });
          }
          
          return result;
        },

        getTopRepeatCustomers: (limit) => {
          const entries = migrateEntries(get().entries);
          
          // Group by orderKey to get unique visits
          const groupedByOrderKey = new Map<string, TipHistoryEntry>();
          for (const entry of entries) {
            const key = entry.orderKey || `legacy-${entry.timestamp}`;
            const existing = groupedByOrderKey.get(key);
            if (!existing || entry.timestamp > existing.timestamp) {
              groupedByOrderKey.set(key, entry);
            }
          }
          
          const uniqueVisits = Array.from(groupedByOrderKey.values());
          
          // Group by addrCore + unitKey (only entries with unitKey)
          const byUnit = new Map<string, { entries: TipHistoryEntry[]; addrCore: string; unitKey: string }>();
          
          for (const entry of uniqueVisits) {
            if (entry.unitKey) {
              const key = `${entry.addrCore}|${entry.unitKey}`;
              if (!byUnit.has(key)) {
                byUnit.set(key, { entries: [], addrCore: entry.addrCore, unitKey: entry.unitKey });
              }
              byUnit.get(key)!.entries.push(entry);
            }
          }
          
          // Filter to units with ≥2 visits, calculate averages, and create leaderboard entries
          const leaderboard: LeaderboardEntry[] = [];
          
          for (const [key, data] of byUnit.entries()) {
            if (data.entries.length >= 2) {
              const sum = data.entries.reduce((acc, e) => acc + e.tip, 0);
              const avg = data.entries.length > 0 ? sum / data.entries.length : 0;
              
              // Create display label - capitalize words for better readability
              const addrDisplay = data.addrCore
                .split(" ")
                .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
                .join(" ");
              const displayLabel = `${addrDisplay} ${data.unitKey}`;
              
              leaderboard.push({
                addrCore: data.addrCore,
                unitKey: data.unitKey,
                avgTip: Math.round(avg * 100) / 100,
                visits: data.entries.length,
                displayLabel,
              });
            }
          }
          
          // Sort by visit count descending, then by avgTip descending, limit
          return leaderboard
            .sort((a, b) => {
              if (b.visits !== a.visits) {
                return b.visits - a.visits;
              }
              return b.avgTip - a.avgTip;
            })
            .slice(0, limit);
        },

        getTodayTipsTotal: () => {
          const entries = migrateEntries(get().entries);
          const now = new Date();

          // Define start of today at 3am
          const startOfToday = new Date(now);
          startOfToday.setHours(3, 0, 0, 0);
          if (now.getHours() < 3) {
            startOfToday.setDate(startOfToday.getDate() - 1);
          }

          // Define end of today (next day at 3am)
          const endOfToday = new Date(startOfToday);
          endOfToday.setDate(endOfToday.getDate() + 1);

          // Only include timestamps strictly inside this 24‑hour 3am‑to‑3am window
          const todayEntries = entries.filter(
            (entry) =>
              entry.timestamp >= startOfToday.getTime() &&
              entry.timestamp < endOfToday.getTime()
          );

          // Group by orderKey to keep only the latest entry for each order
          const groupedByOrderKey = new Map<string, TipHistoryEntry>();
          for (const entry of todayEntries) {
            const key = entry.orderKey || `legacy-${entry.timestamp}`;
            const existing = groupedByOrderKey.get(key);
            if (!existing || entry.timestamp > existing.timestamp) {
              groupedByOrderKey.set(key, entry);
            }
          }

          const uniqueVisits = Array.from(groupedByOrderKey.values());
          return uniqueVisits.reduce((acc, entry) => acc + entry.tip, 0);
        },

        getYesterdayTipsTotal: () => {
          const entries = migrateEntries(get().entries);
          const now = new Date();
          // Get start of today at 3am
          const startOfToday = new Date(now);
          startOfToday.setHours(3, 0, 0, 0);
          // If current time is before 3am, use yesterday's 3am
          if (now.getHours() < 3) {
            startOfToday.setDate(startOfToday.getDate() - 1);
          }
          
          // Get start of yesterday (24 hours before start of today)
          const startOfYesterday = new Date(startOfToday);
          startOfYesterday.setDate(startOfYesterday.getDate() - 1);
          
          const yesterdayEntries = entries.filter(
            (entry) => entry.timestamp >= startOfYesterday.getTime() && entry.timestamp < startOfToday.getTime()
          );
          
          // Group by orderKey to get unique visits
          const groupedByOrderKey = new Map<string, TipHistoryEntry>();
          for (const entry of yesterdayEntries) {
            const key = entry.orderKey || `legacy-${entry.timestamp}`;
            const existing = groupedByOrderKey.get(key);
            if (!existing || entry.timestamp > existing.timestamp) {
              groupedByOrderKey.set(key, entry);
            }
          }
          
          const uniqueVisits = Array.from(groupedByOrderKey.values());
          return uniqueVisits.reduce((acc, entry) => acc + entry.tip, 0);
        },

        getThisWeekTipsByDay: () => {
          const entries = migrateEntries(get().entries);
          const now = new Date();
          
          // Get current Monday at 3am
          const currentMonday = new Date(now);
          const dayOfWeek = currentMonday.getDay(); // 0 = Sunday, 1 = Monday, etc.
          const daysFromMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1; // Convert to Monday = 0
          currentMonday.setDate(currentMonday.getDate() - daysFromMonday);
          currentMonday.setHours(3, 0, 0, 0);
          
          // If current time is before 3am, use previous Monday
          if (now.getHours() < 3 && dayOfWeek === 1) {
            currentMonday.setDate(currentMonday.getDate() - 7);
          }
          
          const weekStart = currentMonday.getTime();
          const weekEnd = weekStart + 7 * 24 * 60 * 60 * 1000; // 7 days later
          
          const weekEntries = entries.filter(
            (entry) => entry.timestamp >= weekStart && entry.timestamp < weekEnd
          );
          
          // Group by orderKey to get unique visits
          const groupedByOrderKey = new Map<string, TipHistoryEntry>();
          for (const entry of weekEntries) {
            const key = entry.orderKey || `legacy-${entry.timestamp}`;
            const existing = groupedByOrderKey.get(key);
            if (!existing || entry.timestamp > existing.timestamp) {
              groupedByOrderKey.set(key, entry);
            }
          }
          
          const uniqueVisits = Array.from(groupedByOrderKey.values());
          
          // Group by day
          const byDay = new Map<string, TipHistoryEntry[]>();
          for (const entry of uniqueVisits) {
            const date = new Date(entry.timestamp);
            const dayKey = date.toLocaleDateString('en-US', { weekday: 'short' }); // Mon, Tue, etc.
            if (!byDay.has(dayKey)) {
              byDay.set(dayKey, []);
            }
            byDay.get(dayKey)!.push(entry);
          }
          
          // Create array for all 7 days
          const dayOrder = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
          return dayOrder.map((day) => {
            const dayEntries = byDay.get(day) || [];
            const total = dayEntries.reduce((acc, e) => acc + e.tip, 0);
            return {
              day,
              total: Math.round(total * 100) / 100,
              count: dayEntries.length,
            };
          });
        },

        getRecentWeeksTips: () => {
          const entries = migrateEntries(get().entries);
          const now = new Date();
          const nowTs = now.getTime();
          
          // Get current Monday at 3am
          const currentMonday = new Date(now);
          const dayOfWeek = currentMonday.getDay();
          const daysFromMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
          currentMonday.setDate(currentMonday.getDate() - daysFromMonday);
          currentMonday.setHours(3, 0, 0, 0);
          
          // If current time is before 3am, use previous Monday
          if (now.getHours() < 3 && dayOfWeek === 1) {
            currentMonday.setDate(currentMonday.getDate() - 7);
          }
          
          const result: { week: string; total: number; count: number }[] = [];
          
          // Get last 7 weeks (including current week)
          for (let weekOffset = 0; weekOffset < 7; weekOffset++) {
            const weekStart = new Date(currentMonday);
            weekStart.setDate(weekStart.getDate() - (weekOffset * 7));
            const weekStartTs = weekStart.getTime();
            
            // Always include the full 7‑day window for every week.
            // This prevents the current‑week bar from being artificially smaller.
            const weekEndTs = weekStartTs + (7 * 24 * 60 * 60 * 1000);
            
            // Include entries from weekStart (Monday 3am) up to but not including weekEnd
            // This ensures Monday 3am is included in the week
            const weekEntries = entries.filter(
              (entry) => entry.timestamp >= weekStartTs && entry.timestamp < weekEndTs
            );
            
            // Group by orderKey to get unique visits
            const groupedByOrderKey = new Map<string, TipHistoryEntry>();
            for (const entry of weekEntries) {
              const key = entry.orderKey || `legacy-${entry.timestamp}`;
              const existing = groupedByOrderKey.get(key);
              if (!existing || entry.timestamp > existing.timestamp) {
                groupedByOrderKey.set(key, entry);
              }
            }
            
            const uniqueVisits = Array.from(groupedByOrderKey.values());
            const total = uniqueVisits.reduce((acc, e) => acc + e.tip, 0);
            
            // Format week label as MM/DD (Monday of the week)
            const month = weekStart.getMonth() + 1; // getMonth() returns 0-11
            const day = weekStart.getDate();
            const weekLabel = `${month}/${day}`;
            
            result.push({
              week: weekLabel,
              total: Math.round(total * 100) / 100,
              count: uniqueVisits.length,
            });
          }
          
          return result.reverse(); // Show oldest to newest
        },
        generateDummyData: () => {
          try {
            const generator = require("../utils/dummy-data-generator");
        
            if (generator && typeof generator.generateDummyTips === "function") {
              // Generate volatile dummy tips (7-day window)
              const newEntries = generator.generateDummyTips(50);
              set({ entries: newEntries });
            } else {
              console.log("generateDummyTips() not found in dummy-data-generator");
            }
          } catch (e) {
            console.log("Error running generateDummyData():", e);
          }
        },
      };
    },
    {
      name: "tip-history-storage",
      storage: createJSONStorage(() => AsyncStorage),
      // Migrate on load
      onRehydrateStorage: () => (state) => {
        if (state) {
          // Migrate entries on rehydration
          const migratedEntries = state.entries.map((entry) => {
            if (entry.addrCore) {
              return entry;
            }
            
            if (entry.addressId) {
              const parts = entry.addressId.split("|");
              const address = parts[0];
              const aptFromId = parts[1];
              
              const extractedUnit = extractUnitFromAddress(address);
              const unit = aptFromId || extractedUnit || null;
              const unitKey = normalizeUnit(unit);
              const addrCore = normalizeAddress(address);
              
              return {
                ...entry,
                addrCore,
                unitKey,
              };
            }
            
            return {
              ...entry,
              addrCore: "",
              unitKey: null,
            };
          });
          
          state.entries = migratedEntries;
        }
      },
    }
  )
);

