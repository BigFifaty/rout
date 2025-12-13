import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { NavigationContainer, useNavigationContainerRef } from "@react-navigation/native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { RootNavigator } from "./src/navigation/RootNavigator";
import { ErrorBoundary } from "./src/utils/ErrorBoundary";
import StartupGuard from "./src/components/StartupGuard";
import SplashScreen from "./src/screens/SplashScreen";
import FirstLaunchSplash from "./src/screens/FirstLaunchSplash";
import { useState, useEffect, useLayoutEffect } from "react";
import { restoreGeofencingOnColdStart, checkLocationPermissions } from "./src/services/geofence-service";
import { initializeStatsNotifications, onAppActive } from "./src/services/stats-notifications";
import { handleDeepLink, getInitialDeepLink } from "./src/utils/deep-link-handler";
import * as Linking from "expo-linking";
import * as Notifications from "expo-notifications";
import { AppState, Platform, LogBox, useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import "./src/utils/consoleBridge"; // Initialize console bridge immediately
import { getSharedImagesFromIntent, clearShareIntent } from "./src/modules/ShareIntentModule";
import { setPendingSharedImages } from "./src/utils/share-handler";
import { initializeIOSShareHandler } from "./src/modules/IOSShareHandler";
import Purchases from 'react-native-purchases';
import { useSettingsStore, FORCE_PRO_MODE_TESTFLIGHT, FORCE_PRO_MODE_ANDROID } from "./src/state/settings-store";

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
            : "goog_live_todo_add_android_key";

        await Purchases.configure({
          apiKey,
          appUserID: null,
          useStoreKit2: true,
        });

        console.log("[RC] Initialized");
      } catch (e) {
        console.error("[RC] Init error", e);
      }
    };

    setupRC();

    // TESTFLIGHT OVERRIDE: Skip RevenueCat listener when override is active
    // This prevents RevenueCat from overwriting the forced Pro status
    let cleanup: (() => void) | undefined;
    
    if (FORCE_PRO_MODE_TESTFLIGHT) {
      // Override is active: don't register listener
      cleanup = () => {
        // No-op: override is active, no listener to clean up
      };
    } else if (FORCE_PRO_MODE_ANDROID && Platform.OS === "android") {
      // ANDROID OVERRIDE: Skip RevenueCat listener when override is active on Android
      // This prevents RevenueCat from overwriting the forced Pro status on Android
      cleanup = () => {
        // No-op: override is active on Android, no listener to clean up
      };
    } else {
      // Normal flow: register RevenueCat listener
      const listener = Purchases.addCustomerInfoUpdateListener((info) => {
        const hasPro = Boolean(
          info?.entitlements?.active?.["Rout Pro"]
        );
        useSettingsStore.getState().setProUser(hasPro);
      });
      
      cleanup = () => {
        Purchases.removeCustomerInfoUpdateListener(listener);
      };
    }

    return cleanup;
  }, []);

  const colorScheme = useColorScheme();
  const [appReady, setAppReady] = useState(false);
  const [splashFinished, setSplashFinished] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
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

            // Initialize stats notifications
            await initializeStatsNotifications();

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

  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <BottomSheetModalProvider>
          <SafeAreaProvider>
            <StartupGuard ready={appReady}>
              <NavigationContainer ref={navigationRef}>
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
