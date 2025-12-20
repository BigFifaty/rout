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

  // Body: instruction subtitle (matches order card display) + gate code on separate line if present
  const instructions = parseDeliveryInstructions(
    stop.notes ?? (stop as DeliveryAddress).originalInstructions,
    stop.specialInstructions,
    (stop as DeliveryAddress).originalInstructions
  );
  
  const instructionSubtitle = formatInstructionSubtitle(instructions);
  
  const bodyLines: string[] = [];
  if (instructionSubtitle) {
    bodyLines.push(instructionSubtitle);
  }
  
  if (stop.gateCode) {
    bodyLines.push(`🔑 Gate code: ${stop.gateCode}`);
  }

  const body = bodyLines.join("\n");

  return { title, body };
};
