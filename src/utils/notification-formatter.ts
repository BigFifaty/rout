/**
 * Shared notification formatter for all delivery-related notifications
 * Ensures consistent formatting across proximity, gate code, and priority notifications
 */

import { DeliveryAddress } from "../types/delivery";
import { GeofenceStop } from "../services/geofence-service";
import { parseDeliveryInstructions, formatInstructionSubtitle } from "./instruction-parser";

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
 * Format notification for a delivery stop
 * Returns title and body that match what appears on order cards
 */
export const formatNotificationForStop = (
  stop: DeliveryAddress | GeofenceStop
): { title: string; body: string } => {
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
  
  // Add customer name as first line (matches order card format)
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
  
  // Add gate code only if valid (contains numbers or valid symbols)
  if (stop.gateCode && isValidGateCode(stop.gateCode)) {
    bodyLines.push(`🔑 Gate code: ${stop.gateCode}`);
  }

  const body = bodyLines.join("\n");

  return { title, body };
};
