/**
 * Strip default Domino's boilerplate phrases from delivery notes
 * These are generic instructions that don't provide useful location-specific information
 */
export const stripDominosBoilerplate = (notes: string): string => {
  if (!notes) return "";

  let cleaned = notes;

  // Array of regex patterns for common Domino's boilerplate phrases (case-insensitive)
  const boilerplatePatterns = [
    /\s*&?\s*notify,?\s*unless\s*noted\.?/gi,
    /leave\s*at\s*door\s*(and)?\s*notify\s*unless\s*noted\.?/gi,
    /notify\s*unless\s*noted\.?/gi,
  ];

  // Remove each boilerplate pattern
  for (const pattern of boilerplatePatterns) {
    cleaned = cleaned.replace(pattern, "");
  }

  // Collapse multiple spaces and trim
  cleaned = cleaned.replace(/\s+/g, " ").trim();

  return cleaned;
};

/**
 * Clean notes from delivery parsing before saving to Vault
 * Strips boilerplate, normalizes whitespace, and returns empty string if no useful content remains
 */
export const cleanDeliveryNotes = (notes: string | undefined): string => {
  if (!notes) return "";

  const cleaned = stripDominosBoilerplate(notes);

  // If result is empty after stripping, return empty string
  return cleaned.length > 0 ? cleaned : "";
};
