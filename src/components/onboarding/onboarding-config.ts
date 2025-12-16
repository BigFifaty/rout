// FLAG: Set to false to make onboarding first-launch-only
// When false, will check AsyncStorage for "rout-onboarding-completed"
export const SHOW_ONBOARDING_ALWAYS = false;

// AsyncStorage key for tracking onboarding completion
export const ONBOARDING_COMPLETED_KEY = "rout-onboarding-completed";

// Screen configuration data
export interface OnboardingScreenData {
  id: string;
  headline: string;
  description: string;
  imagePlaceholder?: string; // Optional asset path or placeholder identifier
}

export const ONBOARDING_SCREENS: OnboardingScreenData[] = [
  {
    id: "welcome",
    headline: "Built for delivery drivers",
    description: "Turn receipts and screenshots into optimized delivery routes in seconds.",
  },
  {
    id: "hero-button",
    headline: "Your main action starts here",
    description: "Tap the large center button to scan a receipt or screenshot and instantly build your delivery route.",
  },
  {
    id: "route-creation",
    headline: "Build routes your way",
    description: "Scan delivery lists with your camera or manually add stops to create a custom route.",
  },
  {
    id: "orders",
    headline: "All your deliveries in one place",
    description: "View completed routes, past deliveries, and order details anytime.",
  },
  {
    id: "vault",
    headline: "Never forget important details",
    description: "Save gate codes, apartment info, and delivery notes for quick access.",
  },
];
