// FLAG: Set to false to make onboarding first-launch-only
// When false, will check AsyncStorage for "rout-onboarding-completed"
export const SHOW_ONBOARDING_ALWAYS = false;

// AsyncStorage key for tracking onboarding completion
export const ONBOARDING_COMPLETED_KEY = "rout-onboarding-completed";

// Screen configuration data
export interface OnboardingScreenData {
  id: string;
  headline: string;
  headlineParts?: Array<{ text: string; animated?: boolean }>; // Optional animated headline parts
  description: string;
  descriptionParts?: Array<{ text: string; bold?: boolean }>; // Optional rich text parts
  imagePlaceholder?: string; // Optional asset path or placeholder identifier
}

export const ONBOARDING_SCREENS: OnboardingScreenData[] = [
  {
    id: "welcome",
    headline: "Built for delivery drivers",
    headlineParts: [
      { text: "Built for delivery " },
      { text: "drivers", animated: true },
    ],
    description: "Turn receipts and screenshots into optimized delivery routes in seconds.",
    descriptionParts: [
      { text: "Turn " },
      { text: "receipts", bold: true },
      { text: " and " },
      { text: "screenshots", bold: true },
      { text: " into optimized delivery routes in seconds." },
    ],
  },
  {
    id: "hero-button",
    headline: "One shot your entire route",
    headlineParts: [
      { text: "One shot", animated: true },
      { text: " your entire route" },
    ],
    description: "Tap the large center button to scan a receipt or screenshot and instantly build your delivery route.",
    descriptionParts: [
      { text: "Tap the large center button to scan a receipt or screenshot and " },
      { text: "instantly build", bold: true },
      { text: " your delivery route." },
    ],
  },
  {
    id: "route-creation",
    headline: "Build routes your way",
    headlineParts: [
      { text: "Build routes " },
      { text: "your way", animated: true },
    ],
    description: "Create a custom route by manually adding stops or easily import receipts with your camera.",
    descriptionParts: [
      { text: "Create a " },
      { text: "custom route", bold: true },
      { text: " by manually adding stops or easily " },
      { text: "import receipts", bold: true },
      { text: " with your camera." },
    ],
  },
  {
    id: "orders",
    headline: "All your orders in one place",
    headlineParts: [
      { text: "All your orders in " },
      { text: "one place", animated: true },
    ],
    description: "View completed routes, past deliveries, and order details anytime on the orders page.",
    descriptionParts: [
      { text: "View completed " },
      { text: "routes", bold: true },
      { text: ", past " },
      { text: "deliveries", bold: true },
      { text: ", and order " },
      { text: "details", bold: true },
      { text: " anytime on the orders page." },
    ],
  },
  {
    id: "vault",
    headline: "Never forget important details",
    headlineParts: [
      { text: "Never forget", animated: true },
      { text: " important details" },
    ],
    description: "Save gate codes, apartment info, and delivery notes for quick access.",
    descriptionParts: [
      { text: "Save gate " },
      { text: "codes", bold: true },
      { text: ", apartment " },
      { text: "info", bold: true },
      { text: ", and delivery " },
      { text: "notes", bold: true },
      { text: " for quick access." },
    ],
  },
];
