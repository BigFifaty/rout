import { getOpenAIClient } from "./openai";
import { normalizePickedImageForUpload } from "../utils/image-upload-helper";
import { ImagePickerAsset } from "expo-image-picker";
import { useDebugStore } from "../state/debug-store";
import { getImageOCREndpoint } from "../utils/api-config";
import { Alert } from "react-native";

export interface ExtractedDelivery {
  address: string;
  orderNumber?: number;
  notes?: string;
  gateCode?: string;
  apartmentNumber?: string;
  specialInstructions?: string;
  customerName?: string;
  isCash?: boolean;
  phone?: string; // Customer phone number from receipt
  tip?: number; // Tip amount from receipt
  total?: number; // Total order amount from receipt
}

export interface OCRResult {
  deliveries: ExtractedDelivery[];
  orderNumbers: number[];
  rawText: string;
}

/**
 * Extract order numbers from text using various patterns
 * Supports formats like: Order 79, #121, ORD 458, or numbers in "Order" column
 * Returns numbers as integers (2-4 digits)
 */
export const extractOrderNumbers = (text: string): number[] => {
  const orderNumbers: number[] = [];

  // Pattern 1: "Order 79", "order #121", "ORD 458"
  const orderPattern = /(?:order|ord|#)\s*#?(\d{2,4})/gi;
  let match;
  while ((match = orderPattern.exec(text)) !== null) {
    const num = parseInt(match[1], 10);
    if (num >= 10 && num <= 9999) {
      orderNumbers.push(num);
    }
  }

  // Pattern 2: Lines with "Order:" or "Order Number:"
  const lines = text.split("\n");
  for (const line of lines) {
    if (line.toLowerCase().includes("order") && /\d{2,4}/.test(line)) {
      const nums = line.match(/\d{2,4}/g);
      if (nums) {
        nums.forEach((numStr) => {
          const num = parseInt(numStr, 10);
          if (num >= 10 && num <= 9999) {
            orderNumbers.push(num);
          }
        });
      }
    }
  }

  // Remove duplicates and maintain order
  const uniqueOrders = Array.from(new Set(orderNumbers));
  return uniqueOrders;
};

/**
 * Extract delivery addresses and notes from an image using OpenAI Vision API
 * @param asset - The image asset from ImagePicker
 * @returns Array of extracted delivery information
 */
export const extractDeliveriesFromImage = async (
  asset: ImagePickerAsset
): Promise<ExtractedDelivery[]> => {
  const result = await extractFullOCRData(asset);
  return result.deliveries;
};

/**
 * Extract full OCR data including deliveries and order numbers
 * @param asset - The image asset from ImagePicker
 * @returns Full OCR result with deliveries, order numbers, and raw text
 */
export const extractFullOCRData = async (
  asset: ImagePickerAsset
): Promise<OCRResult> => {
  try {
    const client = getOpenAIClient();

    if (!client) {
      throw new Error("OpenAI client not initialized. Please check your API key configuration.");
    }

    // Normalize the image for upload (handles iOS ph:// URIs and downscaling)
    const { base64DataUrl } = await normalizePickedImageForUpload(asset);

    const prompt = `You are a delivery route extraction assistant. Analyze this image and extract ALL delivery addresses with their associated information.

**IMPORTANT: If this is a Domino's delivery screenshot, look for ORDER NUMBERS in the blue square tiles at the top of each delivery card. These are typically 2-4 digit white numbers inside blue boxes.**

For each delivery, extract:
1. **Street address (white title line)** - ONLY the street number and street name (e.g., "1090 W Exchange Pkwy"). Do NOT include "Building", "Bldg", "Apt", "Unit", "Gate", "#", or any apartment/unit information in this field. Stop at the end of the street name.
2. **Order number** - Look for 2-4 digit numbers in blue tiles/boxes near each stop (Domino's screenshots)
3. **Customer name** - Look for the gray text line DIRECTLY BELOW the white address line (often next to a small pizza icon). Extract only the name (e.g., "Guilherme B.", "Sarahi A."). Exclude emojis, payment status ("Paid", "Due"), amounts, item counts, phone numbers, and gate codes. Preserve capitalization and trailing periods/initials.
4. **Phone number** - Look for phone numbers near the customer name or address. Extract in format like "123-456-7890" or "(123) 456-7890". Include if visible on the receipt.
5. **Tip amount** - Look for tip amounts near the bottom of each delivery card or in payment sections. Look for fields like "Tip", "Delivery Tip", "Gratuity", or similar labels. Extract as a numeric value (e.g., 5.00, 3.50, 0). If no tip is found or the field shows $0.00, set to 0 or omit the field.
6. **Total amount** - Look for the total order amount for each delivery. This is usually the largest amount shown for each order, often labeled as "Total", "Order Total", "Amount", or displayed prominently near the order price. Extract as a numeric value (e.g., 25.99, 18.50). If no total is found, omit the field.
7. **Cash order detection (isCash)** - Set to true if ANY of these are present:
   - A "Due" status chip/label near the order price (case-insensitive)
   - Words like "cash", "due on delivery", "COD", "collect on delivery"
   - Payment status showing unpaid/outstanding
   Set to false or omit if order is "Paid" or prepaid
8. Any special instructions (e.g., "Ring Bell", "Leave at Door", "Hand to Customer", "Do Not Ring")
9. **Apartment/unit** - Look for patterns like "Apt 204", "Unit 3B", "7304", "Room 101" in the address line OR in the instructions text. 
   - Extract ONLY the numbers/unit identifier (e.g., "204", "3B", "7304", "101")
   - Remove any "#", spaces, or hashtags/pound signs from the apt/unit value
   - Ignore typos/misspellings like "apts", "aptmnt", "apartmnt" - treat them as "apt"
   - Do NOT include building numbers from instructions (e.g., if instructions say "Building 7", ignore "7" for apt/unit)
   - The apt/unit field should contain only numbers and letters, no symbols
10. **Gate codes** - Look for patterns like "gate code: 75013#", "gate 44334", "gatecode 1234" in the instructions text. Extract the code including any hashtags/pound signs (e.g., "75013#", "44334", "1234").

Return the results as a JSON array with this exact structure:
[
  {
    "address": "123 Main St, City, State 12345",
    "orderNumber": 207,
    "customerName": "Guilherme B.",
    "phone": "123-456-7890",
    "tip": 5.00,
    "total": 25.99,
    "isCash": true,
    "notes": "Ring Bell",
    "gateCode": "1234",
    "apartmentNumber": "Apt 5B",
    "specialInstructions": "Leave at door"
  }
]

Rules:
- **CRITICAL: Street address must ONLY contain street number + street name. Remove any "Building", "Bldg", "Apt", "Unit", "#", "Gate" patterns from the street address field.**
- **Apartment/Unit extraction:**
  - First, check the address line for patterns like "Apt 204", "Unit 3B", "7304", "Room 101"
  - If not found in address line, check the instructions/notes text for the same patterns
  - Extract ONLY the numbers/unit identifier (e.g., "204", "3B", "7304", "101")
  - Remove any "#", spaces, or hashtags/pound signs from the value
  - Ignore typos/misspellings like "apts", "aptmnt", "apartmnt" - treat them as "apt"
  - Do NOT include building numbers from instructions (e.g., if instructions say "Building 7", ignore "7" for apt/unit)
  - The apt/unit field must be numbers and letters only, no symbols
- **Gate code extraction:**
  - Look in the instructions/notes text for patterns like "gate code: 75013#", "gate 44334", "gatecode 1234"
  - Extract the code including any hashtags/pound signs (e.g., "75013#", "44334", "1234")
  - Keep hashtags/pound signs in gate codes (unlike apt/unit which must not have them)
- If address is incomplete, include what you can see in street address
- **CRITICAL: For Domino's screenshots, extract the order number from the blue tile/box associated with each stop**
- Order numbers should be 2-4 digit integers (e.g., 207, 121, 458)
- **Customer name: Extract from gray text below address, trim spaces, exclude emojis/glyphs/payment info/amounts**
- If no valid customer name found, omit the customerName field
- **Tip: Extract numeric tip amount from receipt (look for "Tip", "Delivery Tip", "Gratuity" fields). If no tip or $0.00, set to 0 or omit. Handle missing/unreadable tips gracefully.**
- **Total: Extract numeric total order amount from receipt (look for "Total", "Order Total", "Amount" fields or the largest amount for each order). If no total found, omit the field.**
- **isCash: Set to true if "Due" status or cash payment indicators present, false or omit if "Paid"**
- Combine all special instructions into notes field
- If no apt/unit or gate code found, omit those fields
- Return ONLY the JSON array, no other text`;

    const response = await client.chat.completions.create({
      model: "gpt-4o",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            {
              type: "image_url",
              image_url: {
                url: base64DataUrl,
              },
            },
          ],
        },
      ],
      max_tokens: 2000,
      temperature: 0.2,
    });

    const content = response.choices[0]?.message?.content;
    
    // Ensure content is a string
    if (!content || typeof content !== "string") {
      throw new Error("Invalid response from API: missing or invalid content");
    }

    // Extract JSON from the response
    const jsonMatch = content.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      throw new Error("Failed to extract JSON from response");
    }

    let deliveries: ExtractedDelivery[];
    try {
      deliveries = JSON.parse(jsonMatch[0]);
    } catch (parseError) {
      throw new Error(`Failed to parse JSON response: ${parseError instanceof Error ? parseError.message : "Unknown parse error"}`);
    }

    // Extract order numbers from the raw text
    const orderNumbers = extractOrderNumbers(content);

    return {
      deliveries,
      orderNumbers,
      rawText: content,
    };
  } catch (error) {
    console.error("Error extracting deliveries from image:", error);

    // Capture detailed error information for debug
    const debugStore = useDebugStore.getState();
    const bytesBase64 = debugStore.lastUploadBytes || 0;
    const imageMeta = `${asset.width}x${asset.height}`;
    const endpoint = getImageOCREndpoint();

    let status = 500;
    let message = "Unknown error";

    if (error instanceof Error) {
      message = String(error.message || "Unknown error");

      // Try to extract HTTP status from error
      const errorObj = error as any;
      if (errorObj.status) {
        status = Number(errorObj.status) || 500;
      } else if (errorObj.response?.status) {
        status = Number(errorObj.response.status) || 500;
      } else if (message.includes("413")) {
        status = 413;
      } else if (message.includes("401")) {
        status = 401;
      } else if (message.includes("429")) {
        status = 429;
      }

      // Try to get more detailed error message - ensure it's always a string
      if (errorObj.response?.data?.error?.message) {
        message = String(errorObj.response.data.error.message || message);
      } else if (errorObj.error?.message) {
        message = String(errorObj.error.message || message);
      }
    } else {
      // Ensure message is always a string even if error is not an Error instance
      message = String(error || "Unknown error");
    }

    // Save to debug store
    debugStore.setLastError(status, message, endpoint, bytesBase64, imageMeta);

    // Show detailed error if debug is enabled
    if (debugStore.debugEnabled || debugStore.forceDebug) {
      const detailedError = `Upload failed

Status: ${status}
Endpoint: ${endpoint}
Bytes: ${bytesBase64.toLocaleString()}
Image: ${imageMeta}

Message: ${message.substring(0, 200)}`;

      Alert.alert("Upload Error (Debug)", detailedError);
    }

    throw error;
  }
};

/**
 * Extract schedule entries (day of week and start time) from a schedule image
 * @param asset - The image asset from ImagePicker
 * @returns Array of schedule entries with dayOfWeek (0-6) and startTime (HH:MM format)
 */
export const extractScheduleFromImage = async (
  asset: ImagePickerAsset
): Promise<{ dayOfWeek: number; startTime: string }[]> => {
  try {
    const client = getOpenAIClient();

    if (!client) {
      throw new Error("OpenAI client not initialized. Please check your API key configuration.");
    }

    // Normalize the image for upload (handles iOS ph:// URIs and downscaling)
    const { base64DataUrl } = await normalizePickedImageForUpload(asset);

    const prompt = `You are a work schedule extraction assistant. Analyze this image and extract work schedule information.

Extract the following information:
1. **Day of week** - Extract day names (Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, Sunday) or abbreviations (Mon, Tue, Wed, Thu, Fri, Sat, Sun)
2. **Start time** - Extract the start time for each shift (ignore end times). Handle various formats:
   - 12-hour format: "5:00 PM", "5PM", "5:00pm"
   - 24-hour format: "17:00", "17:00:00"
   - Any other time format you can identify

The schedule may be in various formats:
- Table format (rows with days and times)
- List format (bullet points or numbered lists)
- Calendar view (grid layout)
- Text format (paragraphs describing schedule)

Return the results as a JSON array with this exact structure:
[
  {
    "dayOfWeek": 1,
    "startTime": "17:00"
  },
  {
    "dayOfWeek": 3,
    "startTime": "17:00"
  }
]

Rules:
- **dayOfWeek must be a number**: 0 = Sunday, 1 = Monday, 2 = Tuesday, 3 = Wednesday, 4 = Thursday, 5 = Friday, 6 = Saturday
- **startTime must be in 24-hour format (HH:MM)**: Convert all times to 24-hour format (e.g., "5:00 PM" becomes "17:00", "9:00 AM" becomes "09:00")
- Only extract start times, ignore end times
- If multiple shifts on the same day, create separate entries for each
- If no schedule is found or the image doesn't contain schedule information, return an empty array []
- Handle various day name formats (full names, abbreviations, case variations)
- If time format is ambiguous, use your best judgment but always convert to 24-hour HH:MM format
- Return ONLY the JSON array, no other text`;

    const response = await client.chat.completions.create({
      model: "gpt-4o",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            {
              type: "image_url",
              image_url: {
                url: base64DataUrl,
              },
            },
          ],
        },
      ],
      max_tokens: 1000,
      temperature: 0.2,
    });

    const content = response.choices[0]?.message?.content;

    // Ensure content is a string
    if (!content || typeof content !== "string") {
      console.warn("[ScheduleOCR] Invalid response from API: missing or invalid content");
      return [];
    }

    // Extract JSON from the response
    const jsonMatch = content.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      console.warn("[ScheduleOCR] Failed to extract JSON from response");
      return [];
    }

    let scheduleEntries: { dayOfWeek: number; startTime: string }[];
    try {
      scheduleEntries = JSON.parse(jsonMatch[0]);
    } catch (parseError) {
      console.error("[ScheduleOCR] Failed to parse JSON response:", parseError);
      return [];
    }

    // Validate entries
    const validEntries = scheduleEntries.filter((entry) => {
      // Validate dayOfWeek (0-6)
      if (typeof entry.dayOfWeek !== "number" || entry.dayOfWeek < 0 || entry.dayOfWeek > 6) {
        return false;
      }

      // Validate startTime format (HH:MM)
      if (typeof entry.startTime !== "string") {
        return false;
      }
      const timePattern = /^([0-1][0-9]|2[0-3]):[0-5][0-9]$/;
      if (!timePattern.test(entry.startTime)) {
        return false;
      }

      return true;
    });

    return validEntries;
  } catch (error) {
    console.error("[ScheduleOCR] Error extracting schedule from image:", error);
    // Return empty array on error (low confidence or no schedule found)
    return [];
  }
};
