/*
IMPORTANT NOTICE: DO NOT REMOVE
This is a custom client for the OpenAI API. You may update this service, but you should not need to.

valid model names:
gpt-4.1-2025-04-14
o4-mini-2025-04-16
gpt-4o-2024-11-20
*/
import OpenAI from "openai";

// Lazy-initialized client to avoid blocking app startup
let cachedClient: OpenAI | null = null;
let clientInitAttempted = false;

/**
 * Get the OpenAI client instance.
 * Lazy-initializes only when first called.
 * Returns null if API key is missing - never throws.
 */
export const getOpenAIClient = (): OpenAI | null => {
  // Return cached client if already initialized
  if (clientInitAttempted) {
    return cachedClient;
  }

  clientInitAttempted = true;

  try {
    // Use OPENAI_API_KEY from environment (Vibecode-provided secret)
    // Falls back to EXPO_PUBLIC_VIBECODE_OPENAI_API_KEY for backwards compatibility
    const apiKey =
      process.env.EXPO_PUBLIC_OPENAI_API_KEY ||
      process.env.OPENAI_API_KEY ||
      process.env.EXPO_PUBLIC_VIBECODE_OPENAI_API_KEY;

    if (!apiKey) {
      console.warn(
        "OpenAI API key not found in environment variables. Client will not be initialized."
      );
      return null;
    }

    cachedClient = new OpenAI({
      apiKey: apiKey,
    });

    console.log("OpenAI client initialized successfully");
    return cachedClient;
  } catch (error) {
    console.error("Failed to initialize OpenAI client:", error);
    return null;
  }
};
