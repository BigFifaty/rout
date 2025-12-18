/**
 * Delivery instruction parser and normalizer
 * Extracts delivery instructions from notes/specialInstructions text
 */

export interface DeliveryInstructions {
  aptOrUnit: string | null;
  leaveAtDoor: boolean;
  ringBell: boolean;
  dontKnockOrRing: boolean;
  meetAtDoor: boolean;
  callOnArrival: boolean;
  phone: string | null;
  isText?: boolean; // Flag to distinguish text from call
}

/**
 * Blacklisted phrases that should be removed from notes
 */
const BLACKLIST_PHRASES = [
  "& NOTIFY, unless noted",
  "and notify unless noted",
  "notify unless noted",
];

/**
 * Extract apartment/unit number from text
 * Matches patterns like: Apt E313, Ste 204, Unit #7, #B12, Apt. 5B
 */
const extractAptOrUnit = (text: string): string | null => {
  const patterns = [
    /(?:apt|apartment|ste|suite|unit)\.?\s*#?\s*([a-z0-9]+)/i,
    /#\s*([a-z0-9]+)/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      return match[1].toUpperCase();
    }
  }

  return null;
};

/**
 * Extract phone number from text
 * Matches patterns like: 123-456-7890, (123) 456-7890, 1234567890
 */
const extractPhone = (text: string): string | null => {
  const patterns = [
    /(\d{3}[-.\s]?\d{3}[-.\s]?\d{4})/,
    /\((\d{3})\)\s*(\d{3})[-.\s]?(\d{4})/,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      // Normalize to ###-###-####
      const digits = match[0].replace(/\D/g, "");
      if (digits.length === 10) {
        return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
      }
    }
  }

  return null;
};

/**
 * Remove blacklisted phrases from text (case-insensitive)
 */
const removeBlacklistedPhrases = (text: string): string => {
  let cleaned = text;
  BLACKLIST_PHRASES.forEach((phrase) => {
    const regex = new RegExp(phrase, "gi");
    cleaned = cleaned.replace(regex, "");
  });
  return cleaned.trim();
};

/**
 * Check if text contains any form of "leave at door" instruction
 * This is the canonical detection function used throughout the app
 * to ensure mutual exclusivity between leave and meet instructions
 */
export const hasLeaveInstruction = (
  notes?: string,
  specialInstructions?: string
): boolean => {
  const combinedText = `${notes || ''} ${specialInstructions || ''}`.toLowerCase();
  
  // Check specialInstructions first (user selection takes priority)
  if (specialInstructions) {
    const specialInstructionsLower = specialInstructions.toLowerCase();
    if (
      specialInstructionsLower.includes("leave at door") ||
      specialInstructionsLower.includes("leave at the door")
    ) {
      return true;
    }
  }
  
  // Check notes for all leave variants
  const notesLower = (notes || "").toLowerCase();
  return (
    notesLower.includes("leave at door") ||
    notesLower.includes("leave at the door") ||
    notesLower.includes("leave at my door") ||
    notesLower.includes("leave at doorstep") ||
    notesLower.includes("leave on doorstep") ||
    notesLower.includes("leave at porch") ||
    notesLower.includes("leave on porch") ||
    notesLower.includes("leave on the porch") ||
    notesLower.includes("leave outside") ||
    notesLower.includes("leave by door") ||
    notesLower.includes("leave at front door") ||
    notesLower.includes("leave outside door") ||
    notesLower.includes("leave package") ||
    notesLower.includes("just leave it") ||
    notesLower.includes("contactless") ||
    combinedText.includes("leave at door and notify")
  );
};

/**
 * Parse delivery instructions from notes and special instructions
 */
export const parseDeliveryInstructions = (
  notes?: string,
  specialInstructions?: string,
  originalInstructions?: string
): DeliveryInstructions => {
  // Prioritize specialInstructions (user-selected value) over notes
  const specialInstructionsLower = (specialInstructions || "").toLowerCase();
  const notesSource = notes ?? originalInstructions ?? "";
  const notesLower = notesSource.toLowerCase();
  const combinedText = `${notesSource} ${specialInstructions || ""}`;
  const cleanedText = removeBlacklistedPhrases(combinedText).toLowerCase();

  // Extract apt/unit and phone
  const aptOrUnit = extractAptOrUnit(combinedText);
  const phone = extractPhone(combinedText);

  // Parse boolean flags - prioritize specialInstructions
  // Check specialInstructions first for user-selected values
  let leaveAtDoor = false;
  let meetAtDoor = false;
  let callOnArrival = false;
  let isText = false;

  // Check specialInstructions first (user selection takes priority)
  // Use centralized detection for consistency
  if (hasLeaveInstruction(undefined, specialInstructions)) {
    leaveAtDoor = true;
    meetAtDoor = false; // Mutually exclusive
  } else if (specialInstructionsLower.includes("meet at door") || specialInstructionsLower.includes("meet")) {
    meetAtDoor = true;
    leaveAtDoor = false; // Mutually exclusive
  } else if (specialInstructionsLower.includes("text on arrival") || specialInstructionsLower.includes("text")) {
    isText = true;
    callOnArrival = true; // Text is a form of call
    meetAtDoor = false;
    leaveAtDoor = false;
  } else if (specialInstructionsLower.includes("call on arrival") || specialInstructionsLower.includes("call")) {
    callOnArrival = true;
    meetAtDoor = true; // Call means meet (hand to customer)
    leaveAtDoor = false;
  }

  // If no specialInstructions override, parse from notes
  // Use centralized detection function for consistency
  if (!specialInstructions || specialInstructions.trim() === "") {
    leaveAtDoor = hasLeaveInstruction(notes, undefined);

    if (!leaveAtDoor) {
      // Only check for meet if not leave at door (mutually exclusive)
      const hasExplicitMeet =
        notesLower.includes("hand to me") ||
        notesLower.includes("hand to customer") ||
        notesLower.includes("meet at door") ||
        notesLower.includes("meet me") ||
        notesLower.includes("meet customer");
      
      if (hasExplicitMeet) {
        meetAtDoor = true;
      }
    }

    // Check for call/text in notes (only if not already set)
    if (!callOnArrival) {
      callOnArrival =
        notesLower.includes("call") ||
        notesLower.includes("text") ||
        notesLower.includes("phone");
      
      if (notesLower.includes("text")) {
        isText = true;
      }
    }
  }

  const ringBell =
    (cleanedText.includes("ring") && cleanedText.includes("bell")) ||
    (cleanedText.includes("ring") && cleanedText.includes("doorbell"));

  const dontKnockOrRing =
    cleanedText.includes("don't ring") ||
    cleanedText.includes("do not ring") ||
    cleanedText.includes("no bell") ||
    cleanedText.includes("don't knock") ||
    cleanedText.includes("do not knock") ||
    cleanedText.includes("no knock") ||
    cleanedText.includes("baby sleeping") ||
    cleanedText.includes("sleeping baby");

  return {
    aptOrUnit,
    leaveAtDoor,
    ringBell,
    dontKnockOrRing,
    meetAtDoor,
    callOnArrival,
    phone,
    // Add isText flag for formatting
    ...(isText ? { isText: true } : {}),
  };
};

/**
 * Get single emoji for a stop (one emoji per stop)
 * Priority: 🔇 > 📦 > 🔔 > 📲/📱 > 🗣️
 * Returns exactly one emoji representing the primary instruction
 */
export const getInstructionEmoji = (instructions: DeliveryInstructions): string => {
  // Priority 1: Don't knock or ring
  if (instructions.dontKnockOrRing) {
    return "🔇";
  }

  // Priority 2: Leave at door (mutually exclusive with Meet)
  if (instructions.leaveAtDoor) {
    return "📦";
  }

  // Priority 3: Ring bell (only if no "don't knock")
  if (instructions.ringBell) {
    return "🔔";
  }

  // Priority 4: Call/Text on arrival
  if (instructions.callOnArrival || instructions.phone) {
    // If call means meet (hand to customer), show talking head emoji
    if (instructions.meetAtDoor && !instructions.isText) {
      return "🗣️";
    }
    // If text, show text emoji
    if (instructions.isText) {
      return "📱";
    }
    // Otherwise show phone emoji for call
    return "📲";
  }

  // Priority 5: Meet at door (if not already handled by call)
  if (instructions.meetAtDoor) {
    return "🗣️";
  }

  // Default: Meet at door
  return "🗣️";
};

/**
 * Get emoji badges for instructions (kept for backward compatibility)
 * Now returns single emoji in array for consistency
 */
export const getInstructionEmojis = (instructions: DeliveryInstructions): string[] => {
  return [getInstructionEmoji(instructions)];
};

/**
 * Format instruction subtitle for display
 * Returns dot-separated string: "Apt E313 • Leave at door • Do not knock"
 */
export const formatInstructionSubtitle = (instructions: DeliveryInstructions): string => {
  const parts: string[] = [];

  if (instructions.aptOrUnit) {
    parts.push(`Apt ${instructions.aptOrUnit}`);
  }

  // Mutually exclusive: Leave at door OR Meet (never both)
  if (instructions.leaveAtDoor) {
    parts.push("Leave at door");
  } else if (instructions.meetAtDoor) {
    parts.push("Meet");
    // Don't show "Call on arrival" if meetAtDoor is true (Call means Meet)
    // Only show "Text on arrival" if it's text
    if (instructions.callOnArrival && instructions.isText) {
      parts.push("Text on arrival");
    }
  } else {
    // Only show call/text if not meet
    if (instructions.callOnArrival) {
      if (instructions.isText) {
        parts.push("Text on arrival");
      } else {
        parts.push("Call on arrival");
      }
    }
  }

  if (instructions.ringBell && !instructions.dontKnockOrRing) {
    parts.push("Ring bell");
  }

  if (instructions.dontKnockOrRing) {
    parts.push("Do not knock or ring");
  }

  return parts.join(" • ");
};
