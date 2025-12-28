/**
 * Shared notification formatter for all delivery-related notifications
 * Ensures consistent formatting across proximity, gate code, and priority notifications
 */

import { DeliveryAddress } from "../types/delivery";
import { GeofenceStop } from "../services/geofence-service";
import { parseDeliveryInstructions, formatInstructionSubtitle } from "./instruction-parser";
import { VaultEntry } from "../state/vault-store";

/**
 * Determine if a stop is an apartment based on unit/apt/suite number or address
 */
const isApartment = (stop: DeliveryAddress | GeofenceStop): boolean => {
  // Check if apartmentNumber exists and is not empty
  if (stop.apartmentNumber && stop.apartmentNumber.trim().length > 0) {
    return true;
  }
  
  // Check address string for apartment-related keywords
  const addressLower = stop.address.toLowerCase();
  const apartmentKeywords = ["apt", "apartment", "unit", "suite", "bldg", "building", "room"];
  return apartmentKeywords.some(keyword => addressLower.includes(keyword));
};

/**
 * Format customer name as "FirstName L." or just the name if single word
 * Matches the format used in order cards
 */
const formatCustomerName = (name: string | undefined): string | null => {
  if (!name || !name.trim()) return null;
  
  const trimmed = name.trim();
  const parts = trimmed.split(/\s+/).filter(p => p.length > 0);
  
  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0];
  
  // Multiple words: "FirstName L."
  const firstName = parts[0];
  const lastName = parts[parts.length - 1];
  const lastInitial = lastName.charAt(0).toUpperCase();
  
  return `${firstName} ${lastInitial}.`;
};

/**
 * Validate gate code - only show if it contains numbers or valid symbols (#, *)
 * Filters out invalid OCR results like "is", "the", etc.
 */
const isValidGateCode = (gateCode: string | undefined): boolean => {
  if (!gateCode || !gateCode.trim()) return false;
  
  const trimmed = gateCode.trim();
  
  // Must contain at least one number or valid symbol
  const hasNumber = /\d/.test(trimmed);
  const hasValidSymbol = /[#*]/.test(trimmed);
  
  // Invalid if it's a common word without numbers/symbols
  const commonWords = ["is", "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for", "of", "with"];
  const isCommonWord = commonWords.includes(trimmed.toLowerCase());
  
  return (hasNumber || hasValidSymbol) && !isCommonWord;
};

/**
 * Robustly normalize an address for matching
 * - Trim whitespace
 * - Convert to lowercase
 * - Remove punctuation
 * - Normalize street suffixes (St/Street, Rd/Road, etc.)
 * - Normalize apartment/unit tokens
 */
const normalizeAddressForMatching = (address: string): string => {
  if (!address) return "";
  
  let normalized = address.toLowerCase().trim();
  
  // Remove punctuation
  normalized = normalized.replace(/[.,;:!?'"()]/g, "");
  
  // Normalize street suffixes
  normalized = normalized.replace(/\bstreet\b/g, "st");
  normalized = normalized.replace(/\broad\b/g, "rd");
  normalized = normalized.replace(/\bavenue\b/g, "ave");
  normalized = normalized.replace(/\bdrive\b/g, "dr");
  normalized = normalized.replace(/\blane\b/g, "ln");
  normalized = normalized.replace(/\bboulevard\b/g, "blvd");
  normalized = normalized.replace(/\bcourt\b/g, "ct");
  normalized = normalized.replace(/\bcircle\b/g, "cir");
  normalized = normalized.replace(/\bplace\b/g, "pl");
  
  // Normalize apartment/unit tokens
  normalized = normalized.replace(/\bapartment\b/g, "apt");
  normalized = normalized.replace(/\bunit\b/g, "apt");
  normalized = normalized.replace(/\bsuite\b/g, "apt");
  normalized = normalized.replace(/\broom\b/g, "apt");
  normalized = normalized.replace(/\bbuilding\b/g, "bldg");
  
  // Remove extra whitespace
  normalized = normalized.replace(/\s+/g, " ").trim();
  
  return normalized;
};

/**
 * Extract street number and name from an address
 * Returns { streetNumber: string | null, streetName: string }
 */
const extractStreetParts = (address: string): { streetNumber: string | null; streetName: string } => {
  const normalized = normalizeAddressForMatching(address);
  
  // Try to extract street number (digits at the start)
  const streetNumberMatch = normalized.match(/^(\d+)/);
  const streetNumber = streetNumberMatch ? streetNumberMatch[1] : null;
  
  // Extract street name (everything after the number, before comma or apt/unit info)
  let streetName = normalized;
  if (streetNumber) {
    streetName = normalized.substring(streetNumber.length).trim();
  }
  
  // Remove apartment/unit info for matching
  streetName = streetName.split(/\b(apt|unit|suite|room|bldg|#)\b/i)[0].trim();
  
  // Remove everything after comma (city/state/zip)
  streetName = streetName.split(",")[0].trim();
  
  return { streetNumber, streetName };
};

/**
 * Calculate similarity score between two addresses (0-1)
 * Higher score = better match
 */
const calculateAddressSimilarity = (addr1: string, addr2: string): number => {
  const norm1 = normalizeAddressForMatching(addr1);
  const norm2 = normalizeAddressForMatching(addr2);
  
  // Exact match
  if (norm1 === norm2) return 1.0;
  
  // Extract street parts
  const parts1 = extractStreetParts(addr1);
  const parts2 = extractStreetParts(addr2);
  
  // Exact street number + street name match
  if (parts1.streetNumber && parts2.streetNumber && 
      parts1.streetNumber === parts2.streetNumber &&
      parts1.streetName === parts2.streetName) {
    return 0.95;
  }
  
  // Street name match (without number)
  if (parts1.streetName === parts2.streetName) {
    return 0.8;
  }
  
  // One contains the other
  if (norm1.includes(norm2) || norm2.includes(norm1)) {
    return 0.6;
  }
  
  // Word overlap
  const words1 = new Set(norm1.split(/\s+/).filter(w => w.length > 2));
  const words2 = new Set(norm2.split(/\s+/).filter(w => w.length > 2));
  const intersection = new Set([...words1].filter(w => words2.has(w)));
  const union = new Set([...words1, ...words2]);
  
  if (union.size === 0) return 0;
  return intersection.size / union.size;
};

/**
 * Find the best matching Vault entry for an address
 * Returns the entry with the highest similarity score, or null if no good match
 */
const findBestVaultMatch = (address: string, vaultEntries: VaultEntry[]): VaultEntry | null => {
  if (!address || vaultEntries.length === 0) return null;
  
  let bestMatch: VaultEntry | null = null;
  let bestScore = 0;
  
  for (const entry of vaultEntries) {
    // Check all addresses in the entry
    const entryAddresses = entry.addresses || (entry.address ? [entry.address] : []);
    
    for (const entryAddress of entryAddresses) {
      const score = calculateAddressSimilarity(address, entryAddress);
      
      if (score > bestScore) {
        bestScore = score;
        bestMatch = entry;
      }
    }
  }
  
  // Only return if similarity is reasonable (at least 0.5)
  return bestScore >= 0.5 ? bestMatch : null;
};

/**
 * Format notification for a delivery stop
 * Returns title and body that match what appears on order cards
 * 
 * For pre-gate proximity notifications (gate code + vault match with name):
 * - Title: vault entry name (if available) or street address
 * - Body: gate code only
 * 
 * For regular notifications:
 * - Title: emoji + street address
 * - Body: customer name + instructions + gate code
 */
export const formatNotificationForStop = (
  stop: DeliveryAddress | GeofenceStop,
  vaultEntries?: VaultEntry[]
): { title: string; body: string } => {
  // Look up gate code and vault match early to determine if this is a pre-gate notification
  let gateCodeToShow: string | null = null;
  let vaultMatch: VaultEntry | null = null;
  
  // First, check if stop already has a valid gate code
  if (stop.gateCode && isValidGateCode(stop.gateCode)) {
    gateCodeToShow = stop.gateCode;
  }
  
  // Try to find vault match and gate code from Vault
  if (vaultEntries && vaultEntries.length > 0) {
    vaultMatch = findBestVaultMatch(stop.address, vaultEntries);
    
    // If no gate code on stop, try to find one from Vault
    if (!gateCodeToShow && vaultMatch && vaultMatch.gateCodes && vaultMatch.gateCodes.length > 0) {
      // Use the first valid gate code from Vault
      const vaultGateCode = vaultMatch.gateCodes.find(gc => isValidGateCode(gc));
      if (vaultGateCode) {
        gateCodeToShow = vaultGateCode;
      }
    }
  }
  
  // Check if this is a pre-gate proximity notification
  // Criteria: valid gate code exists AND vault match found with a name
  const isPreGateNotification = gateCodeToShow !== null && 
                                 vaultMatch !== null && 
                                 vaultMatch.name && 
                                 vaultMatch.name.trim().length > 0;
  
  // Pre-gate notification: simplified format (vault name + gate code only)
  if (isPreGateNotification) {
    const vaultName = vaultMatch!.name.trim();
    const title = vaultName;
    const body = `Gate: ${gateCodeToShow}`;
    return { title, body };
  }
  
  // Regular notification: full format with all details
  // Title: delivery-type emoji + street address (single clean line)
  const isApt = isApartment(stop);
  const locationEmoji = isApt ? "🏢" : "🏠";
  const streetAddress = stop.address.split(",")[0].trim();
  const title = `${locationEmoji} ${streetAddress}`;

  // Body: customer name (if present) + instruction subtitle + gate code on separate line if valid
  const instructions = parseDeliveryInstructions(
    stop.notes ?? (stop as DeliveryAddress).originalInstructions,
    stop.specialInstructions,
    (stop as DeliveryAddress).originalInstructions
  );
  
  const instructionSubtitle = formatInstructionSubtitle(instructions);
  const customerName = formatCustomerName((stop as DeliveryAddress).customerName);
  const deliveryAddress = stop as DeliveryAddress;
  
  // Check if this is a cash order with a due amount
  const isCashOrder = deliveryAddress.isCash === true;
  const hasDueAmount = deliveryAddress.total !== undefined && 
                       deliveryAddress.total !== null && 
                       deliveryAddress.total > 0;
  const showDueReminder = isCashOrder && hasDueAmount;
  
  // Format due amount reminder
  const dueReminder = showDueReminder 
    ? ` • Due $${deliveryAddress.total!.toFixed(2)}`
    : "";
  
  const bodyLines: string[] = [];
  
  // Add customer name as first line (ALWAYS include for all stop types if present)
  if (customerName) {
    bodyLines.push(customerName);
  }
  
  // Add instruction subtitle with due amount reminder appended if cash order
  // Append reminder to instruction line using compact format "• Due $XX.XX"
  if (instructionSubtitle) {
    bodyLines.push(instructionSubtitle + dueReminder);
  } else if (showDueReminder) {
    // If no instruction subtitle but there's a due amount, show it on its own line
    bodyLines.push(`Due $${deliveryAddress.total!.toFixed(2)}`);
  }
  
  // Add gate code if we found one
  if (gateCodeToShow) {
    bodyLines.push(`Gate: ${gateCodeToShow}`);
  }

  const body = bodyLines.join("\n");

  return { title, body };
};
