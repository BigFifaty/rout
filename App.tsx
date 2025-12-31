import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { NavigationContainer, useNavigationContainerRef, DarkTheme } from "@react-navigation/native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { RootNavigator } from "./src/navigation/RootNavigator";
import { ErrorBoundary } from "./src/utils/ErrorBoundary";
import StartupGuard from "./src/components/StartupGuard";
import SplashScreen from "./src/screens/SplashScreen";
import FirstLaunchSplash from "./src/screens/FirstLaunchSplash";
import OnboardingFlow from "./src/components/onboarding/OnboardingFlow";
import { SHOW_ONBOARDING_ALWAYS, ONBOARDING_COMPLETED_KEY } from "./src/components/onboarding/onboarding-config";
import { useState, useEffect, useLayoutEffect } from "react";
import { restoreGeofencingOnColdStart, checkLocationPermissions } from "./src/services/geofence-service";
import { initializeStatsNotifications, onAppActive } from "./src/services/stats-notifications";
import { initializeScheduleNotifications } from "./src/services/schedule-notifications";
import { handleDeepLink, getInitialDeepLink } from "./src/utils/deep-link-handler";
import { useShiftStore } from "./src/state/shift-store";
import * as Linking from "expo-linking";
import * as Notifications from "expo-notifications";
import { AppState, Platform, LogBox, useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import "./src/utils/consoleBridge"; // Initialize console bridge immediately
import { getSharedImagesFromIntent, clearShareIntent } from "./src/modules/ShareIntentModule";
import { setPendingSharedImages } from "./src/utils/share-handler";
import { initializeIOSShareHandler } from "./src/modules/IOSShareHandler";
import Purchases from 'react-native-purchases';
import { useSettingsStore } from "./src/state/settings-store";

LogBox.ignoreLogs(["Text strings must be rendered within a <Text>"]);

/*
IMPORTANT NOTICE: DO NOT REMOVE
There are already environment keys in the project.
Before telling the user to add them, check if you already have access to the required keys through bash.
Directly access them with process.env.${key}

Correct usage:
process.env.EXPO_PUBLIC_VIBECODE_{key}
//directly access the key

Incorrect usage:
import { OPENAI_API_KEY } from '@env';
//don't use @env, its depreicated

Incorrect usage:
import Constants from 'expo-constants';
const openai_api_key = Constants.expoConfig.extra.apikey;
//don't use expo-constants, its depreicated

*/

export default function App() {
  useEffect(() => {
    const setupRC = async () => {
      try {
        const apiKey =
          Platform.OS === "ios"
            ? "appl_lhYYPKuOeMbTImCzjRhXLPubtGe"
            : "goog_TcocMQsScaxJEuPJyamoChQXoBe";

        await Purchases.configure({
          apiKey,
          appUserID: null,
        });

        console.log("[RC] Initialized");
      } catch (e) {
        // Silently ignore RevenueCat init errors in DevClient
        // These are common due to SDK config mismatch and don't affect functionality
        if (__DEV__) {
          // No-op: silently ignore in dev
          return;
        }
        console.error("[RC] Init error", e);
      }
    };

    setupRC();

    // Register RevenueCat listener to update Pro status based on entitlements
    const listener = Purchases.addCustomerInfoUpdateListener((info) => {
      try {
        const hasPro = Boolean(
          info?.entitlements?.active?.["Rout Pro"]
        );
        useSettingsStore.getState().setProUser(hasPro);
      } catch (e) {
        // Silently ignore RevenueCat listener errors in DevClient
        // These are common due to SDK config mismatch and don't affect functionality
        if (__DEV__) {
          // No-op: silently ignore in dev
          return;
        }
        console.error("[RC] Listener error", e);
      }
    });
    
    // Note: RevenueCat listener persists for app lifetime, cleanup handled by SDK
    return () => {
      // Listener cleanup is handled automatically by RevenueCat SDK
    };
  }, []);

  const colorScheme = useColorScheme();
  const [appReady, setAppReady] = useState(false);
  const [splashFinished, setSplashFinished] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState<boolean | null>(null); // null = checking
  const navigationRef = useNavigationContainerRef();

  // Mark app ready on first paint (non-blocking)
  useLayoutEffect(() => {
    setAppReady(true);
  }, []);

  // Hide splash after 1.0 seconds on cold start
  useEffect(() => {
    const timer = setTimeout(() => {
      setShowSplash(false);
    }, 1000);

    return () => {
      clearTimeout(timer);
    };
  }, []); // Empty dependency array - only run once on mount

  // Check if this is the first launch (for future use, but don't block splash)
  useEffect(() => {
    const checkFirstLaunch = async () => {
      try {
        const hasLaunched = await AsyncStorage.getItem("rout-has-launched");
        if (hasLaunched === null) {
          // First launch - mark as launched
          await AsyncStorage.setItem("rout-has-launched", "true");
        }
      } catch (error) {
        console.error("Error checking first launch:", error);
      }
    };
    checkFirstLaunch();
  }, []);

  // Check if onboarding should be shown
  useEffect(() => {
    let timeoutId: NodeJS.Timeout | null = null;
    let isCancelled = false;

    const checkOnboardingStatus = async () => {
      try {
        // Set timeout to prevent getting stuck in checking state
        timeoutId = setTimeout(() => {
          if (!isCancelled) {
            console.warn("Onboarding check timed out, defaulting to not showing onboarding");
            setShowOnboarding(false);
          }
        }, 2000); // 2 second timeout

        if (SHOW_ONBOARDING_ALWAYS) {
          // Always show onboarding when flag is true
          if (!isCancelled) {
            if (timeoutId) clearTimeout(timeoutId);
            setShowOnboarding(true);
          }
        } else {
          // Check AsyncStorage for completion status
          const hasCompleted = await AsyncStorage.getItem(ONBOARDING_COMPLETED_KEY);
          if (!isCancelled) {
            if (timeoutId) clearTimeout(timeoutId);
            setShowOnboarding(hasCompleted !== "true");
          }
        }
      } catch (error) {
        console.error("Error checking onboarding status:", error);
        // Default to not showing onboarding on error (assume already completed)
        if (!isCancelled) {
          if (timeoutId) clearTimeout(timeoutId);
          setShowOnboarding(false);
        }
      }
    };

    checkOnboardingStatus();

    return () => {
      isCancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, []);

  // Handle onboarding completion
  const handleOnboardingComplete = async () => {
    try {
      await AsyncStorage.setItem(ONBOARDING_COMPLETED_KEY, "true");
      setShowOnboarding(false);
    } catch (error) {
      console.error("Error saving onboarding completion:", error);
      // Still hide onboarding even if save fails
      setShowOnboarding(false);
    }
  };

  // Any async startup work (fonts, assets, permissions) should go here
  // with timeout protection and error handling
  useEffect(() => {
    const initializeApp = async () => {
      try {
        // Wrap any startup calls with timeout protection
        await Promise.race([
          (async () => {
            // Restore geofencing on cold start (if previously active)
            await restoreGeofencingOnColdStart();

            // Check for initial deep link (cold start)
            const initialUrl = await getInitialDeepLink();
            if (initialUrl) {
              console.log("[DeepLink] Cold start with URL:", initialUrl);
              await handleDeepLink(initialUrl);
            }

            // Check for shared images from Share Sheet
            if (Platform.OS === "android") {
              try {
                const sharedImages = await getSharedImagesFromIntent();
                if (sharedImages && sharedImages.length > 0) {
                  console.log("[Share] Received shared images:", sharedImages.length);
                  setPendingSharedImages(sharedImages);
                  // Clear the intent after processing
                  clearShareIntent();
                }
              } catch (error) {
                console.error("[Share] Error handling shared images:", error);
              }
            } else if (Platform.OS === "ios") {
              // Check for shared images from iOS Share Extension
              await initializeIOSShareHandler();
            }

            // Check initial permission state
            await checkLocationPermissions();

            // Initialize shift system (retroactive grouping + active shift timer)
            const shiftStore = useShiftStore.getState();
            shiftStore.initializeShiftSystem();

            // Initialize stats notifications
            await initializeStatsNotifications();

            // Initialize schedule notifications
            await initializeScheduleNotifications();

            console.log("App initialization complete");
          })(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Init timeout")), 2500)
          ),
        ]);
      } catch (error) {
        // Log error but don't block the UI
        console.error("App initialization error (non-blocking):", error);
      }
    };

    initializeApp();

    // Set up notification response handler (when user taps notification)
    const notificationSubscription = Notifications.addNotificationResponseReceivedListener((response) => {
      console.log("[Proximity] Notification tapped:", response.notification.request.content.data);
      const data = response.notification.request.content.data;

      if (data.type === "proximity-alert" && data.route) {
        // Navigate to the route specified in notification data
        console.log("[Proximity] Opening route from notification");
        // The navigation will be handled by deep link handler
        handleDeepLink(`rout://${data.route}`);
      } else if (data.type === "stats-notification" && data.identifier === "weekly-wrap") {
        // Navigate to VaultTab and open stats modal
        console.log("[StatsNotifications] Opening stats from weekly wrap notification");
        if (navigationRef.isReady()) {
          (navigationRef as any).navigate("VaultTab", { openStats: true });
        }
      }
    });

    // Listen for deep links when app is already running
    const linkSubscription = Linking.addEventListener("url", async (event) => {
      console.log("[DeepLink] App resumed with URL:", event.url);
      const handled = await handleDeepLink(event.url);
      
      // If it's a share deep link, also check for shared images (iOS)
      if (event.url === "rout://share" && Platform.OS === "ios") {
        await initializeIOSShareHandler();
      }
    });

    // Listen for app state changes to recheck permissions on resume
    const appStateSubscription = AppState.addEventListener("change", async (nextAppState) => {
      if (nextAppState === "active") {
        console.log("[Proximity] App resumed - rechecking permissions");
        await checkLocationPermissions();
        // Check for best-hours reminder
        await onAppActive();
      }
    });

    return () => {
      notificationSubscription.remove();
      linkSubscription.remove();
      appStateSubscription.remove();
    };
  }, []);

  // Skip splash screen - go straight to app
  // if (!splashFinished) {
  //   return <SplashScreen onFinish={() => setSplashFinished(true)} />;
  // }

  // Show onboarding if needed (wait for check to complete)
  if (showOnboarding === true) {
    return (
      <ErrorBoundary>
        <GestureHandlerRootView style={{ flex: 1, backgroundColor: "#0B0F14" }}>
          <SafeAreaProvider>
            <OnboardingFlow onComplete={handleOnboardingComplete} />
          </SafeAreaProvider>
        </GestureHandlerRootView>
      </ErrorBoundary>
    );
  }

  // Show loading state while checking onboarding status
  // Render navigation container even while checking to prevent blank screen
  if (showOnboarding === null) {
    return (
      <ErrorBoundary>
        <GestureHandlerRootView style={{ flex: 1, backgroundColor: "#0B0F14" }}>
          <BottomSheetModalProvider>
            <SafeAreaProvider>
              <StartupGuard ready={appReady}>
                <NavigationContainer
                  ref={navigationRef}
                  theme={{
                    ...DarkTheme,
                    colors: {
                      ...DarkTheme.colors,
                      primary: "#6B9BD4",
                      background: "#0B0F14",
                      card: "#0B0F14",
                      border: "#0B0F14",
                      notification: "#6B9BD4",
                    },
                  }}
                >
                  <RootNavigator />
                  <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
                </NavigationContainer>
                {/* Show splash overlay while checking */}
                {showSplash && <FirstLaunchSplash />}
              </StartupGuard>
            </SafeAreaProvider>
          </BottomSheetModalProvider>
        </GestureHandlerRootView>
      </ErrorBoundary>
    );
  }

  // Normal app navigation (onboarding not shown)
  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: "#0B0F14" }}>
        <BottomSheetModalProvider>
          <SafeAreaProvider>
            <StartupGuard ready={appReady}>
              <NavigationContainer
                ref={navigationRef}
                theme={{
                  ...DarkTheme,
                  colors: {
                    ...DarkTheme.colors,
                    primary: "#6B9BD4",
                    background: "#0B0F14",
                    card: "#0B0F14",
                    border: "#0B0F14",
                    notification: "#6B9BD4",
                  },
                }}
              >
                <RootNavigator />
                <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
              </NavigationContainer>
            </StartupGuard>
          </SafeAreaProvider>
        </BottomSheetModalProvider>
        {/* First launch splash overlay - shows on top of everything for 0.5s */}
        {showSplash && <FirstLaunchSplash />}
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}
