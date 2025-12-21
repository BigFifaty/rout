export interface DeliveryInstructions {
  aptOrUnit: string | null;
  leaveAtDoor: boolean;
  ringBell: boolean;
  dontKnockOrRing: boolean;
  meetAtDoor: boolean;
  callOnArrival: boolean;
  phone: string | null;
  knockOnDoor?: boolean;
}

export interface DeliveryAddress {
  id: string;
  address: string;
  /**
   * Immutable raw customer instructions from OCR.
   * Preserve full text; do not overwrite or normalize.
   */
  originalInstructions?: string;
  notes?: string;
  gateCode?: string;
  apartmentNumber?: string;
  specialInstructions?: string;
  latitude?: number;
  longitude?: number;
  isCompleted?: boolean;
  orderNumber?: number; // Order number for this specific stop
  instructions?: DeliveryInstructions; // Parsed delivery instructions
  customerName?: string; // Customer name for this delivery
  isCash?: boolean; // Whether this is a cash order (Due/COD)
  tipAmount?: number; // Tip amount in dollars
  total?: number; // Total order amount in dollars
  deliveryNotes?: string; // Additional delivery notes
  phone?: string; // Customer phone number
}

export interface Route {
  id: string;
  name: string;
  addresses: DeliveryAddress[];
  createdAt: number;
  completedAt?: number;
  mapUrl?: string;
  orderNumbers?: number[]; // All order numbers in this route
  imageUri?: string; // URI of the uploaded photo
  photoSource?: 'screenshot' | 'camera'; // Source of the photo
  photoAssetIdentifier?: string; // PHAsset.localIdentifier for screenshots from Photos library
  plannedDurationMinutes?: number; // Planned route duration in minutes (store → stops → store)
}

export interface SavedLocation {
  address: string;
  gateCode?: string;
  notes?: string;
  apartmentNumber?: string;
  specialInstructions?: string;
  visitCount: number;
  lastVisited: number;
}

export interface RouteHistory {
  id: string;
  name: string;
  addresses?: DeliveryAddress[]; // Optional for backward compatibility
  addressCount: number;
  createdAt: number;
  completedAt?: number;
  duration?: number;
  estimatedDuration?: number; // Estimated trip time from ETA calculator
  mapUrl: string;
  emojiBadges?: string[]; // Optional for backward compatibility
  orderNumbers?: number[]; // Order numbers as integers
  imageUri?: string; // URI of the uploaded photo
  photoSource?: 'screenshot' | 'camera'; // Source of the photo
  photoAssetIdentifier?: string; // PHAsset.localIdentifier for screenshots from Photos library
}
