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
  knockOnDoor?: boolean; // Flag for knock on door action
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
 * Check if a contact phrase is conditional (e.g., "call if needed") vs imperative (e.g., "call on arrival")
 * Conditional phrases should NOT override the default delivery action
 */
const isConditionalContactPhrase = (text: string): boolean => {
  const lowerText = text.toLowerCase();
  
  // Patterns that indicate conditional contact (optional, not required on arrival)
  const conditionalPatterns = [
    /call.*if|if.*call/i,
    /text.*if|if.*text/i,
    /call or text.*if|if.*call or text/i,
    /call if (?:gate|door|needed|problem|issue|no answer|there is)/i,
    /text if (?:needed|gate|door|problem|issue)/i,
    /call if there is/i,
    /call if no answer/i,
    /text if needed/i,
  ];
  
  return conditionalPatterns.some(pattern => pattern.test(lowerText));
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
  
  // Helper function to check for "place" patterns with word boundaries
  const hasPlacePattern = (text: string): boolean => {
    const lowerText = text.toLowerCase();
    // Use word boundaries to avoid false positives like "replace" or "displace"
    return (
      /\bplace\s+on\b/.test(lowerText) ||
      /\bplace\s+in\b/.test(lowerText) ||
      /\bplace\s+at\b/.test(lowerText) ||
      /\bplace\s+by\b/.test(lowerText) ||
      /\bplace\b/.test(lowerText)
    );
  };
  
  // Check specialInstructions first (user selection takes priority)
  if (specialInstructions) {
    const specialInstructionsLower = specialInstructions.toLowerCase();
    if (
      specialInstructionsLower.includes("leave at door") ||
      specialInstructionsLower.includes("leave at the door") ||
      hasPlacePattern(specialInstructions)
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
    combinedText.includes("leave at door and notify") ||
    hasPlacePattern(notes || "")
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

  // CRITICAL: Check for leave instructions (including "place" patterns) first
  // This ensures "place" patterns override meet-at-door logic if both appear
  // Check both notes and specialInstructions together for "place" patterns
  if (hasLeaveInstruction(notes, specialInstructions)) {
    leaveAtDoor = true;
    meetAtDoor = false; // Mutually exclusive - leave/place overrides meet
  } else {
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
    }
  }

  // Check for call/text in notes (only if not already set)
  // IMPORTANT: Only set callOnArrival for imperative phrases, not conditional ones
  if (!callOnArrival) {
    // Check if there are any call/text phrases
    const hasCallTextPhrase = 
      notesLower.includes("call") ||
      notesLower.includes("text") ||
      notesLower.includes("phone");
    
    if (hasCallTextPhrase) {
      // Check if it's conditional - if so, don't override delivery action
      if (!isConditionalContactPhrase(notesSource)) {
        // Imperative phrases like "call on arrival", "text me", "call me"
        callOnArrival = true;
        
        if (notesLower.includes("text")) {
          isText = true;
        }
      }
      // If conditional, we still extract phone number but don't set callOnArrival
      // This allows the call button to appear without overriding the delivery action
    }
  }

  // CRITICAL: Check for negation FIRST before inferring positive actions
  // Negation phrases must suppress knock/ring inference
  // Normalize text (lowercase + strip punctuation/apostrophes) for robust matching
  const normalizedText = cleanedText
    .toLowerCase()
    .replace(/[''`]/g, "") // Remove apostrophes and similar characters
    .replace(/[.,!?;:]/g, " "); // Replace punctuation with spaces
  
  // Check for negation patterns in normalized text
  // Treat "dont", "don't", "do not" as equivalent
  const hasNegation = 
    normalizedText.includes("dont ring") ||
    normalizedText.includes("do not ring") ||
    normalizedText.includes("dont knock") ||
    normalizedText.includes("do not knock") ||
    normalizedText.includes("no bell") ||
    normalizedText.includes("no knock") ||
    normalizedText.includes("baby sleeping") ||
    normalizedText.includes("sleeping baby") ||
    normalizedText.includes("dont ring the doorbell") ||
    normalizedText.includes("do not ring the doorbell");
  
  const dontKnockOrRing = hasNegation;

  // Only infer ring bell if NOT negated
  const ringBell = !dontKnockOrRing && (
    (cleanedText.includes("ring") && cleanedText.includes("bell")) ||
    (cleanedText.includes("ring") && cleanedText.includes("doorbell"))
  );

  // Detect knock on door (imperative only, not conditional)
  // Pattern: "knock on door", "please knock", "knock" (but NOT "don't knock" or "knock if")
  // CRITICAL: Only set if NOT negated
  let knockOnDoor = false;
  if (!dontKnockOrRing) {
    // Check for imperative knock phrases (not conditional)
    const hasKnockPhrase = 
      cleanedText.includes("knock on door") ||
      cleanedText.includes("please knock") ||
      (cleanedText.includes("knock") && !cleanedText.includes("knock if"));
    
    // Make sure it's not conditional (e.g., "knock if no answer")
    if (hasKnockPhrase && !cleanedText.includes("knock if")) {
      knockOnDoor = true;
    }
  }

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
    // Add knockOnDoor flag
    ...(knockOnDoor ? { knockOnDoor: true } : {}),
  };
};

/**
 * Get single emoji for a stop (one emoji per stop)
 * Priority: 🔇 > 📦 > 🚪 > 🔔 > 📲/📱 > 🗣️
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

  // Priority 3: Knock on door (between leave and ring bell)
  if (instructions.knockOnDoor) {
    return "🚪";
  }

  // Priority 4: Ring bell (only if no "don't knock")
  if (instructions.ringBell) {
    return "🔔";
  }

  // Priority 5: Call/Text on arrival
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

  // Priority 6: Meet at door (if not already handled by call)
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
 * Returns dot-separated string: "Apt E313 • Leave at door • Knock on door • Do not knock or ring"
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
    parts.push("Meet at door");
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

  // Knock on door (independent action, can stack with leave/meet)
  if (instructions.knockOnDoor) {
    parts.push("Knock on door");
  }

  if (instructions.ringBell && !instructions.dontKnockOrRing) {
    parts.push("Ring bell");
  }

  // Quiet constraint stacks with primary actions
  if (instructions.dontKnockOrRing) {
    parts.push("Do not knock or ring");
  }

  return parts.join(" • ");
};
