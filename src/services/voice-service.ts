import * as Speech from "expo-speech";
import { GeofenceStop } from "./geofence-service";

/**
 * Speak delivery notes using system TTS
 */
export const speakDeliveryNotes = async (stop: GeofenceStop, enabled: boolean): Promise<void> => {
  if (!enabled) return;

  try {
    // Stop any ongoing speech
    await Speech.stop();

    // Build the message
    const parts: string[] = [];

    // Address
    parts.push(`Arriving at ${stop.address.split(",")[0]}`);

    // Gate code
    if (stop.gateCode) {
      parts.push(`Gate code ${stop.gateCode.split("").join(" ")}`);
    }

    // Special instructions
    if (stop.specialInstructions) {
      parts.push(stop.specialInstructions);
    }

    // Apartment number
    if (stop.apartmentNumber) {
      parts.push(stop.apartmentNumber);
    }

    // Notes
    if (stop.notes) {
      parts.push(stop.notes);
    }

    const message = parts.join(". ");

    // Speak
    await Speech.speak(message, {
      language: "en-US",
      pitch: 1.0,
      rate: 0.9, // Slightly slower for clarity
    });
  } catch (error) {
    console.error("Error speaking notes:", error);
  }
};

/**
 * Stop speaking
 */
export const stopSpeaking = async (): Promise<void> => {
  try {
    await Speech.stop();
  } catch (error) {
    console.error("Error stopping speech:", error);
  }
};

/**
 * Check if speech is available
 */
export const isSpeechAvailable = async (): Promise<boolean> => {
  try {
    return await Speech.isSpeakingAsync();
  } catch (error) {
    return false;
  }
};
