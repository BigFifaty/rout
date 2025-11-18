import Constants from "expo-constants";

/**
 * Centralized API configuration
 */

// API base URL - can be overridden via environment variable
export const API_URL =
  process.env.EXPO_PUBLIC_API_URL || "https://api.openai.com/v1";

/**
 * Get the API URL from environment or config
 * For this app, we use OpenAI API directly (no custom backend server)
 */
export function getApiUrl(): string {
  const apiUrl =
    process.env.EXPO_PUBLIC_API_URL ?? Constants.expoConfig?.extra?.apiUrl;

  // For this app, we don't have a custom backend server
  // We use OpenAI API directly, so this is primarily for future extensibility
  if (!apiUrl) {
    return ""; // No custom backend
  }

  return apiUrl;
}

/**
 * Get the current upload endpoint for OpenAI Vision API
 */
export const getImageOCREndpoint = () => {
  // For OpenAI Vision API, we use the chat completions endpoint
  return `${API_URL}/chat/completions`;
};

/**
 * Validates API URL is not pointing to localhost in production
 * @param url - The API URL to validate
 * @throws Error if URL is localhost in production
 */
export function validateApiUrl(url: string): void {
  if (!url) {
    return; // No URL to validate (we use OpenAI directly)
  }

  const isLocalhost =
    url.includes("localhost") ||
    url.includes("127.0.0.1") ||
    url.includes("0.0.0.0");

  if (isLocalhost && !__DEV__) {
    throw new Error(
      "API URL is pointing to localhost in production build. Please update EXPO_PUBLIC_API_URL environment variable."
    );
  }
}

/**
 * Check if the app is in debug mode
 */
export function isDebugMode(): boolean {
  return __DEV__;
}
