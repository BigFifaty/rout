// @ts-nocheck - react-native-maps has React 19 compatibility issues in node_modules
import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  TouchableWithoutFeedback,
  Animated,
  LayoutAnimation,
  UIManager,
  Linking,
  Dimensions,
  Modal,
  useColorScheme,
  ActivityIndicator,
  Image,
} from "react-native";
import MapView, { Marker, Polyline, PROVIDER_DEFAULT } from "react-native-maps";
import * as Location from "expo-location";

// Enable LayoutAnimation for Android
if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useDeliveryStore } from "../state/delivery-store";
import { useVaultStore } from "../state/vault-store";
import { useTipHistoryStore } from "../state/tip-history-store";
import { useMileageStore } from "../state/mileage-store";
import { startNavigation, openSingleAddressInMaps } from "../utils/maps";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import { DeliveryAddress } from "../types/delivery";
import { useSettingsStore, getStoreAddress, isStoreAddressSet, isProActive, HERO_THEMES } from "../state/settings-store";
import * as Haptics from "expo-haptics";
import { startRouteLiveActivity, updateRouteLiveActivity, endRouteLiveActivity } from "../utils/liveActivity";
import { canAddVaultEntry } from "../utils/pro-gating";
import ProPaywallModal from "../components/ProPaywallModal";
import Svg, { Circle } from "react-native-svg";
import { stripDominosBoilerplate } from "../utils/notes-cleaner";
import { calculateRouteETA, formatEstimatedDuration } from "../utils/eta-calculator";
import {
  requestGeofencePermissions,
  startProximityTracking,
  stopGeofencing,
  isGeofencingActive,
  markStopCompleted,
  getPendingStops,
} from "../services/geofence-service";
import { checkAndTriggerPreAlert, clearPreAlertState } from "../services/gate-code-pre-alert";
import GateCodePreAlertBanner from "../components/GateCodePreAlertBanner";
import { onFirstOrderOfShift } from "../services/stats-notifications";
import { requestNotificationPermissions } from "../services/notification-service";
import { useSafeAreaInsets, SafeAreaView } from "react-native-safe-area-context";
import { parseDeliveryInstructions, getInstructionEmojis, getInstructionEmoji, formatInstructionSubtitle, hasLeaveInstruction } from "../utils/instruction-parser";
import { BlurView } from "expo-blur";

// Format money helper - returns string like "$5.00"
const formatMoney = (n: number | null | undefined): string => {
  if (n === null || n === undefined) return 'N/A';
  return `$${Number(n).toFixed(2)}`;
};

// Helper function to normalize address for matching
const normalizeAddress = (address: string): string => {
  return address.toLowerCase().trim();
};

// Helper function to check if an address matches any address in a VaultEntry
const addressMatchesEntry = (address: string, entry: any): boolean => {
  const normalizedAddress = normalizeAddress(address);
  // Check if entry has addresses array (new format) or address string (legacy)
  const entryAddresses = entry.addresses || (entry.address ? [entry.address] : []);
  return entryAddresses.some((addr: string) => normalizeAddress(addr) === normalizedAddress);
};

// Helper function to get Vault name for an address, or return the original address
const getDisplayNameForAddress = (address: string, vaultEntries: any[]): string => {
  const matchingEntry = vaultEntries.find((entry) => addressMatchesEntry(address, entry));
  
  if (matchingEntry) {
    return matchingEntry.name;
  }
  
  // Return the first part of the address (before comma) if no match found
  return address.split(",")[0];
};

export default function RouteDetailsScreen() {
  const colorScheme = useColorScheme();
  const navigation = useNavigation();
  const { currentRoute, updateAddress, removeAddressFromCurrentRoute, completeRoute, getSavedLocation, clearCurrentRoute, getRouteDistances, getStopDistance } =
    useDeliveryStore();
  const { logLocationToVault, entries: vaultEntries } = useVaultStore();
  const { getTipStats, upsertTip } = useTipHistoryStore();
  const { proximityAlertsEnabled, geofenceRadius, heroThemeId } = useSettingsStore();
  
  // Theme integration
  const effectiveThemeId = isProActive() ? heroThemeId : "rout-blue";
  const currentTheme = HERO_THEMES.find(t => t.id === effectiveThemeId) || HERO_THEMES[0];
  const activeColor = currentTheme.colors.iconGlow;
  
  const mileageRouteMilesById = useMileageStore((state) => state.routeMilesById);
  const insets = useSafeAreaInsets();
  const [showDeliveryPicker, setShowDeliveryPicker] = useState<string | null>(null);
  const [geofencingEnabled, setGeofencingEnabled] = useState(false);

  // Collapsible cards state
  const [collapsedStops, setCollapsedStops] = useState<Map<string, boolean>>(new Map());

  // Estimated duration for the route
  const [estimatedDuration, setEstimatedDuration] = useState<number | null>(null);

  // Map preview state
  const [mapMarkers, setMapMarkers] = useState<Array<{ id: string; latitude: number; longitude: number; index: number }>>([]);
  const [isGeocodingMap, setIsGeocodingMap] = useState(false);
  const mapPreviewRef = useRef<MapView>(null);

  // Get total trip miles from routeDistances store
  const routeDistances = currentRoute ? getRouteDistances(currentRoute.id) : undefined;
  const totalTripMiles = routeDistances?.tripTotal ?? null;

  // Screen slide animation for Start Route
  const screenTranslateX = useRef(new Animated.Value(0)).current;
  const { width: SCREEN_WIDTH } = Dimensions.get("window");

  // Toast state for Log-to-Vault
  const [toastVisible, setToastVisible] = useState(false);
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const [showPaywall, setShowPaywall] = useState(false);

  // Gate code pre-alert state
  const [showGateCodeBanner, setShowGateCodeBanner] = useState(false);
  const [gateCode, setGateCode] = useState<string | null>(null);
  const preAlertCheckInterval = useRef<NodeJS.Timeout | null>(null);

  // Long-press state
  const [isLongPressing, setIsLongPressing] = useState(false);
  const [isLaunching, setIsLaunching] = useState(false); // Guard against double triggers
  const hasStartedRoute = useRef(false); // Track if user actually started the route
  const longPressProgress = useRef(new Animated.Value(0)).current;
  const overlayFadeAnim = useRef(new Animated.Value(0)).current;
  const longPressTimer = useRef<NodeJS.Timeout | null>(null);
  const LONG_PRESS_DURATION = 800; // 800ms
  const iconScale = useRef(new Animated.Value(1)).current; // For scale down animation on hold

  // Keyboard state
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  // Grid animation for Start Route section
  const gridPanAnim = useRef(new Animated.Value(0)).current;
  const GRID_CELL_SIZE = 26;
  const GRID_DURATION = 15750 * 0.8; // 25% faster than Home (15750 * 0.8 = 12600ms)

  // Check if geofencing is active on mount
  useEffect(() => {
    const checkGeofencing = async () => {
      const isActive = await isGeofencingActive();
      setGeofencingEnabled(isActive);
    };
    checkGeofencing();
  }, []);

  // Monitor for gate code pre-alerts when geofencing is active
  useEffect(() => {
    if (!geofencingEnabled || !currentRoute) {
      // Clear interval if geofencing is not active
      if (preAlertCheckInterval.current) {
        clearInterval(preAlertCheckInterval.current);
        preAlertCheckInterval.current = null;
      }
      return;
    }

    // Check every 10 seconds for pre-alert triggers
    preAlertCheckInterval.current = setInterval(() => {
      const gateCodeToShow = checkAndTriggerPreAlert();
      if (gateCodeToShow) {
        setGateCode(gateCodeToShow);
        setShowGateCodeBanner(true);
      }
    }, 10000); // Check every 10 seconds

    return () => {
      if (preAlertCheckInterval.current) {
        clearInterval(preAlertCheckInterval.current);
        preAlertCheckInterval.current = null;
      }
    };
  }, [geofencingEnabled, currentRoute?.id]);

  // Clear pre-alert state when route changes or completes
  useEffect(() => {
    if (!currentRoute) {
      clearPreAlertState();
      setShowGateCodeBanner(false);
      setGateCode(null);
    }
  }, [currentRoute?.id]);

  // Initialize collapsed state: ALL stops collapsed on initial load
  useEffect(() => {
    if (currentRoute && currentRoute.addresses.length > 0) {
      const initialCollapsed = new Map<string, boolean>();
      currentRoute.addresses.forEach((address) => {
        // All stops collapsed (true) on initial load
        initialCollapsed.set(address.id, true);
      });
      setCollapsedStops(initialCollapsed);
    }
  }, [currentRoute?.id]);

  // Geocode addresses for map preview
  useEffect(() => {
    const geocodeForMap = async () => {
      if (!currentRoute || currentRoute.addresses.length === 0) {
        setMapMarkers([]);
        return;
      }

      setIsGeocodingMap(true);
      const markers: Array<{ id: string; latitude: number; longitude: number; index: number }> = [];

      try {
        for (let i = 0; i < currentRoute.addresses.length; i++) {
          const address = currentRoute.addresses[i];
          
          // Check if address already has coordinates
          if (address.latitude !== undefined && address.longitude !== undefined) {
            markers.push({
              id: address.id,
              latitude: address.latitude,
              longitude: address.longitude,
              index: i,
            });
          } else {
            // Geocode the address
            try {
              const results = await Location.geocodeAsync(address.address);
              if (results.length > 0) {
                markers.push({
                  id: address.id,
                  latitude: results[0].latitude,
                  longitude: results[0].longitude,
                  index: i,
                });
              }
            } catch (error) {
              console.error(`Failed to geocode: ${address.address}`, error);
            }
          }
        }

        // Add store address if set
        if (isStoreAddressSet()) {
          try {
            const storeAddress = getStoreAddress();
            const results = await Location.geocodeAsync(storeAddress);
            if (results && results.length > 0) {
              markers.push({
                id: "store-return",
                latitude: results[0].latitude,
                longitude: results[0].longitude,
                index: currentRoute.addresses.length,
              });
            }
          } catch (error) {
            console.warn(`Failed to geocode store address for map: ${getStoreAddress()}`, error);
          }
        }

        setMapMarkers(markers);

        // Fit map to show all markers
        if (markers.length > 0 && mapPreviewRef.current) {
          setTimeout(() => {
            mapPreviewRef.current?.fitToCoordinates(
              markers.map((m) => ({
                latitude: m.latitude,
                longitude: m.longitude,
              })),
              {
                edgePadding: { top: 20, right: 20, bottom: 20, left: 20 },
                animated: false,
              }
            );
          }, 300);
        }
      } catch (error) {
        console.error("Error geocoding addresses for map preview:", error);
      } finally {
        setIsGeocodingMap(false);
      }
    };

    geocodeForMap();
  }, [currentRoute?.id]);

  // Use stored ETA when route loads, or calculate if missing (for backward compatibility)
  useEffect(() => {
    const getETA = async () => {
      if (currentRoute && currentRoute.addresses.length > 0) {
        // Use stored plannedDurationMinutes if available (convert minutes to milliseconds)
        if (currentRoute.plannedDurationMinutes !== undefined && currentRoute.plannedDurationMinutes !== null) {
          setEstimatedDuration(currentRoute.plannedDurationMinutes * 60 * 1000);
        } else {
          // Fallback: calculate for routes without stored ETA
          const eta = await calculateRouteETA(currentRoute.addresses);
          setEstimatedDuration(eta);
        }
      } else {
        setEstimatedDuration(null);
      }
    };
    getETA();
  }, [currentRoute?.id]);



  // Keyboard listeners
  useEffect(() => {
    const keyboardWillShow = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      (e) => {
        setKeyboardVisible(true);
        setKeyboardHeight(e.endCoordinates.height);
      }
    );
    const keyboardWillHide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => {
        setKeyboardVisible(false);
        setKeyboardHeight(0);
      }
    );

    return () => {
      keyboardWillShow.remove();
      keyboardWillHide.remove();
    };
  }, []);

  // Grid animation for Start Route section
  useEffect(() => {
    const gridAnimation = Animated.loop(
      Animated.timing(gridPanAnim, {
        toValue: -GRID_CELL_SIZE,
        duration: GRID_DURATION,
        useNativeDriver: true,
        isInteraction: false,
      })
    );
    gridAnimation.start();
    return () => gridAnimation.stop();
  }, []);

  // Cleanup geofencing on unmount
  useEffect(() => {
    return () => {
      if (geofencingEnabled) {
        stopGeofencing();
      }
    };
  }, [geofencingEnabled]);

  // Clear route when navigating back without starting (unmount cleanup)
  useEffect(() => {
    return () => {
      // Only clear if user didn't start the route
      if (!hasStartedRoute.current) {
        clearCurrentRoute();
      }
    };
  }, []);

  // If no route, navigate back to Home (Build Your Route screen)
  useEffect(() => {
    if (!currentRoute) {
      navigation.goBack();
    }
  }, [currentRoute, navigation]);
  
  if (!currentRoute) {
    return null; // Return null while navigating back
  }

  const handleStartNavigation = async () => {
    const result = await startNavigation(currentRoute.addresses);
    if (!result.success) {
      Alert.alert(
        "Navigation Error",
        result.error || "Could not start navigation. Please try again."
      );
    }
  };

  const handleNavigateToAddress = async (address: string) => {
    try {
      await openSingleAddressInMaps(address);
    } catch (error) {
      Alert.alert("Error", "Could not open Apple Maps. Please try again.");
    }
  };

  const handleLongPressStart = () => {
    setIsLongPressing(true);

    // Animate progress
    Animated.timing(longPressProgress, {
      toValue: 1,
      duration: LONG_PRESS_DURATION,
      useNativeDriver: true,
    }).start();

    Animated.timing(overlayFadeAnim, {
      toValue: 1,
      duration: LONG_PRESS_DURATION,
      useNativeDriver: true,
    }).start();

    // Scale down icon slowly while holding
    Animated.timing(iconScale, {
      toValue: 0.85, // Scale down to 85%
      duration: 400, // Slow animation
      useNativeDriver: true,
    }).start();

    // Set timer to complete
    longPressTimer.current = setTimeout(async () => {
      await handleLongPressComplete();
    }, LONG_PRESS_DURATION);
  };

  const handleLongPressEnd = () => {
    // Cancel if released early
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }

    // Reset animations
    Animated.timing(longPressProgress, {
      toValue: 0,
      duration: 1000,
      useNativeDriver: true,
    }).start();
    Animated.timing(overlayFadeAnim, {
      toValue: 0,
      duration: 1000,
      useNativeDriver: true,
    }).start();
    setIsLongPressing(false);

    // Scale icon back to original size
    Animated.spring(iconScale, {
      toValue: 1,
      useNativeDriver: true,
      tension: 300,
      friction: 10,
    }).start();
  };

  const handleLongPressComplete = async () => {
    // Guard against double triggers
    if (isLaunching) return;
    setIsLaunching(true);
    hasStartedRoute.current = true; // Mark that user started the route

    // Track first order of shift for pace-to-goal notifications
    await onFirstOrderOfShift();

    // Haptic feedback
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

    // Save all tips from addresses to tip history before completing route
    if (currentRoute) {
      currentRoute.addresses.forEach((addr) => {
        if (addr.tipAmount !== undefined && addr.tipAmount !== null) {
          const orderKey = `${currentRoute.id}:${addr.id}`;
          const paymentType = addr.isCash ? "cash" : "card";
          upsertTip(addr.address, addr.apartmentNumber, orderKey, addr.tipAmount, paymentType);
        }
      });
    }

    // Save route to history immediately (as "in progress")
    completeRoute(estimatedDuration);

    // Start Live Activity with first stop information
    if (currentRoute && currentRoute.addresses.length > 0) {
      const firstStop = currentRoute.addresses[0];
      const apartmentLabel = firstStop.apartmentNumber 
        ? `APT ${firstStop.apartmentNumber}` 
        : firstStop.address.split(",")[0];
      
      await startRouteLiveActivity({
        stopId: firstStop.id,
        apartmentLabel: apartmentLabel,
        gateCode: firstStop.gateCode,
        phoneNumber: firstStop.phone,
      });
    }

    // Start proximity tracking in the background
    // This will track the current stop and send notifications when approaching
    const trackingResult = await startProximityTracking(currentRoute!.id, currentRoute!.addresses);
    if (!trackingResult.success) {
      console.warn("[RouteDetails] Failed to start proximity tracking:", trackingResult.error);
      // Continue anyway - navigation will still work
    }

    // Open Apple Maps directly (no slide animation)
    await startNavigation(currentRoute!.addresses);

    // Proximity tracking continues running in background even when app is backgrounded
    // It will automatically advance to the next stop when current stop is marked complete

    // Add 2s delay before navigating back to prevent jarring flash
    setTimeout(() => {
      // Clear the UI state to hide ActiveRouteCard on Home/Route tab
      clearCurrentRoute();

      // Navigate to Orders tab (HistoryTab) - use root-to-tabs navigation pattern
      // Since RouteDetailsScreen is at root level, navigate to Tabs screen first
      (navigation as any).navigate("Tabs", {
        screen: "HistoryTab",
      });

      setIsLaunching(false);
    }, 2000);
  };

  const handleCompleteRoute = () => {
    Alert.alert(
      "Complete Route",
      "Mark this route as completed? This will save it to your history.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Complete",
          style: "default",
          onPress: async () => {
            hasStartedRoute.current = true; // Mark as started when manually completing
            await stopGeofencing();
            clearPreAlertState();
            setShowGateCodeBanner(false);
            setGateCode(null);
            
            // Save all tips from addresses to tip history before completing route
            if (currentRoute) {
              currentRoute.addresses.forEach((addr) => {
                if (addr.tipAmount !== undefined && addr.tipAmount !== null) {
                  const orderKey = `${currentRoute.id}:${addr.id}`;
                  const paymentType = addr.isCash ? "cash" : "card";
                  upsertTip(addr.address, addr.apartmentNumber, orderKey, addr.tipAmount, paymentType);
                }
              });
            }
            
            completeRoute(estimatedDuration);
            navigation.goBack();
            // Show success message
            setTimeout(() => {
              Alert.alert(
                "Route Complete!",
                "Route saved to History. Upload a new screenshot to start the next route."
              );
            }, 500);
          },
        },
      ]
    );
  };

  const handleStartDrivingMode = async () => {
    if (!proximityAlertsEnabled) {
      // Navigate to Driving Mode without geofencing
      (navigation as any).navigate("DrivingMode");
      return;
    }

    // Request permissions
    await requestNotificationPermissions();
    const permissions = await requestGeofencePermissions();

    if (!permissions.granted) {
      Alert.alert(
        "Location Permission Required",
        "Please enable location access to use Driving Mode with proximity alerts.",
        [{ text: "OK" }]
      );
      return;
    }

    if (!permissions.canUseBackground) {
      Alert.alert(
        "Background Location",
        "For best results, enable 'Always Allow' location access in Settings to receive proximity alerts even when the app is in the background.",
        [
          { text: "Not Now", style: "cancel" },
          {
            text: "Open Settings",
            onPress: () => {
              // Open app settings
              // This would require expo-linking or similar
            },
          },
        ]
      );
    }

    // Convert addresses to geofence stops (assuming they have coordinates)
    // In a real app, you would geocode these addresses first
    // For now, we'll just navigate to Driving Mode
    (navigation as any).navigate("DrivingMode");
  };

  const handleRemoveAddress = (addressId: string) => {
    Alert.alert("Remove Stop", "Remove this delivery from the route?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => {
          removeAddressFromCurrentRoute(addressId);
          if (currentRoute.addresses.length === 1) {
            navigation.goBack();
          }
        },
      },
    ]);
  };

  // Get current delivery instruction value
  const getDeliveryInstructionValue = (address: DeliveryAddress): string => {
    // Prioritize specialInstructions (user-selected value) over notes
    const specialInstructions = (address.specialInstructions || "").toLowerCase();
    const notes = (address.notes || "").toLowerCase();
    
    // Use centralized leave detection for consistency
    // Check specialInstructions first (user selection takes priority)
    if (hasLeaveInstruction(undefined, address.specialInstructions)) {
      return "Leave at Door";
    } else if (specialInstructions.includes("knock")) {
      return "Knock";
    } else if (specialInstructions.includes("text")) {
      return "Text";
    } else if (specialInstructions.includes("call")) {
      return "Call";
    } else if (specialInstructions.includes("meet")) {
      return "Meet";
    }
    
    // Fall back to notes if no specialInstructions
    // Use centralized function to catch all leave variants
    if (hasLeaveInstruction(address.notes, undefined)) {
      return "Leave at Door";
    } else if (notes.includes("knock")) {
      return "Knock";
    } else if (notes.includes("text")) {
      return "Text";
    } else if (notes.includes("call")) {
      return "Call";
    } else if (notes.includes("meet")) {
      return "Meet";
    }
    
    return "Meet"; // Default
  };

  // Handle delivery instruction change
  const handleDeliveryInstructionChange = (addressId: string, value: string) => {
    let specialInstructions = "";
    switch (value) {
      case "Leave at Door":
        specialInstructions = "Leave at door";
        break;
      case "Knock":
        specialInstructions = "Knock on door";
        break;
      case "Text":
        specialInstructions = "Text on arrival";
        break;
      case "Call":
        specialInstructions = "Call on arrival";
        break;
      case "Meet":
        specialInstructions = "Meet at door";
        break;
    }
    updateAddress(addressId, { specialInstructions });
    setShowDeliveryPicker(null);
  };

  // Handle apt/room change
  const handleAptRoomChange = (addressId: string, value: string) => {
    updateAddress(addressId, { apartmentNumber: value.trim() || undefined });
  };

  const showToast = () => {
    setToastVisible(true);
    Animated.sequence([
      Animated.timing(toastOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.delay(1500),
      Animated.timing(toastOpacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start(() => setToastVisible(false));
  };

  const handleLogToVault = (address: DeliveryAddress) => {
    // Extract gate codes from gateCode field
    const gateCodes: string[] = [];
    if (address.gateCode) {
      gateCodes.push(address.gateCode);
    }

    // Combine all text for processing
    const allText = [
      address.notes || "",
      address.apartmentNumber || "",
      address.specialInstructions || "",
    ]
      .filter(Boolean)
      .join(" ");

    // Category inference based on notes
    let category: "apartment" | "hotel" | "business" | "other" = "other";
    const lowerText = allText.toLowerCase();

    if (lowerText.includes("apartment") || lowerText.includes("apt")) {
      category = "apartment";
    } else if (lowerText.includes("room")) {
      category = "hotel";
    }

    // Filter out generic delivery notes and emojis
    const genericPhrases = [
      "leave at door",
      "ring bell",
      "knock on door",
      "hand to customer",
      "contactless",
      "no contact",
      "call on arrival",
      "text on arrival",
    ];

    let cleanedNotes = address.notes || "";

    // Strip Dominos boilerplate first
    cleanedNotes = stripDominosBoilerplate(cleanedNotes);

    // Remove emojis
    cleanedNotes = cleanedNotes.replace(
      /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu,
      ""
    );

    // Remove generic phrases (case-insensitive)
    genericPhrases.forEach((phrase) => {
      const regex = new RegExp(phrase, "gi");
      cleanedNotes = cleanedNotes.replace(regex, "");
    });

    // Remove apartment/unit/room numbers from notes
    // Patterns: "Apt 1316", "Unit #7B", "#1316", "Room 204", "Apt #5", "Unit 3B"
    cleanedNotes = cleanedNotes.replace(
      /\b(apt|apartment|unit|room)\s*#?\s*\w+\b/gi,
      ""
    );
    cleanedNotes = cleanedNotes.replace(/\b#\d+\w*\b/g, ""); // "#1316", "#7B"

    // Build useful entrance/building info from specialInstructions only
    // (apartmentNumber is excluded per requirements)
    const entranceInfo: string[] = [];
    if (address.specialInstructions) {
      entranceInfo.push(address.specialInstructions);
    }

    // Combine all notes, filtering out empty strings and extra whitespace
    const allNotes = [cleanedNotes.trim(), ...entranceInfo]
      .filter(Boolean)
      .map((s) => s.trim().replace(/\s+/g, " ")) // Normalize whitespace
      .filter((s) => s.length > 0)
      .join(" • ");

    // Check if this is a new entry (not updating existing)
    const existingEntry = vaultEntries.find((entry) => addressMatchesEntry(address.address, entry));

    // If it's a new entry, check gating
    if (!existingEntry) {
      const canAdd = canAddVaultEntry(vaultEntries.length);
      if (!canAdd.canAdd) {
        setShowPaywall(true);
        return;
      }
    }

    // Log to vault with category
    logLocationToVault(address.address, gateCodes, allNotes, category);

    // Show success toast
    showToast();
  };

  const toggleCardCollapse = (addressId: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setCollapsedStops((prev) => {
      const updated = new Map(prev);
      updated.set(addressId, !prev.get(addressId));
      return updated;
    });
  };

  const renderAddressCard = (address: DeliveryAddress, index: number) => {
    const savedLocation = getSavedLocation(address.address);
    const isCollapsed = collapsedStops.get(address.id) || false;
    const displayName = getDisplayNameForAddress(address.address, vaultEntries);

    // Parse delivery instructions
    const instructions = address.instructions || parseDeliveryInstructions(
      address.notes ?? address.originalInstructions,
      address.specialInstructions,
      address.originalInstructions
    );
    const instructionEmoji = getInstructionEmojis(instructions)[0]; // Get single emoji
    const instructionSubtitle = formatInstructionSubtitle(instructions);

    // Check if stop's geofence has been entered
    const pendingStops = getPendingStops();
    const geofenceStop = pendingStops.find((stop) => stop.id === address.id);
    const hasGeofenceEntered = geofenceStop?.isArriving === true || geofenceStop?.isCompleted === true;

    return (
      <View
        key={address.id}
        className="bg-white/5 rounded-md mb-2.5"
        style={{ overflow: "hidden", position: "relative" }}
      >
        {/* Address Header - Tappable to collapse/expand */}
        <Pressable
          onPress={() => toggleCardCollapse(address.id)}
          className="flex-row items-start p-3.5 active:bg-white/5"
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <View 
            style={{ 
              width: 47,
              height: 47,
              borderRadius: 3,
              backgroundColor: activeColor,
              alignItems: "center",
              justifyContent: address.orderNumber ? "flex-start" : "center",
              paddingTop: address.orderNumber ? 8 : 0,
              paddingHorizontal: 2,
              marginRight: 12,
              marginTop: 2,
              // Theme glow effect
              shadowColor: activeColor,
              shadowOffset: { width: 0, height: 0 },
              shadowOpacity: 0.5,
              shadowRadius: 8,
              elevation: 6,
            }}
          >
            {/* Building Type Icon */}
            {address.apartmentNumber ? (
              <Image
                source={require("../../assets/apartments-icon.png")}
                style={{
                  width: 18,
                  height: 18,
                  marginBottom: address.orderNumber ? 2 : 0,
                  tintColor: "#FFFFFF",
                }}
                resizeMode="contain"
              />
            ) : (
              <Ionicons
                name="home"
                size={18}
                color="#FFFFFF"
                style={{
                  marginBottom: address.orderNumber ? 2 : 0,
                }}
              />
            )}
            {/* Order Number Text - only show if order number exists */}
            {address.orderNumber && (
              <Text 
                className="text-white font-bold"
                style={{ fontSize: String(address.orderNumber).length >= 3 ? 10 : 12 }}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
              >
                {address.orderNumber}
              </Text>
            )}
          </View>
          <View className="flex-1">
            <Text className="text-white text-base font-bold leading-5">
              {displayName}
            </Text>
            {/* Customer Name - right under white address text */}
            {address.customerName && (
              <Text
                style={{
                  color: "#9CA3AF",
                  fontSize: 11,
                  opacity: 0.7,
                  marginTop: 4,
                }}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {address.customerName}
              </Text>
            )}
            {/* Instruction subtitle with apartment number - gray text below customer name */}
            {(instructionSubtitle || address.apartmentNumber) && (
              <Text className="text-[#9CA3AF] text-xs mt-1" numberOfLines={1} style={{ opacity: 0.8 }}>
                {instructionSubtitle || ""}
                {instructionSubtitle && address.apartmentNumber && " • "}
                {address.apartmentNumber && (
                  <Text style={{ color: activeColor, fontWeight: "bold" }}>
                    {address.apartmentNumber}
                  </Text>
                )}
              </Text>
            )}
            {/* Total and Tip History Stats */}
            <View className="flex-row items-center mt-1">
              {/* Total for this stop */}
              {address.total !== undefined && address.total !== null && (
                <>
                  <Text style={{
                    color: address.isCash ? activeColor : '#9CA3AF',
                    fontWeight: address.isCash ? '700' : '400',
                    fontSize: 12, // Match avg/visits text size (text-xs)
                  }}>
                    {address.isCash ? 'DUE:' : 'Total:'}
                  </Text>{' '}
                  <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12, marginRight: 8 }}>
                    {formatMoney(address.total)}
                  </Text>
                </>
              )}
              {/* Tip History Stats */}
              {(() => {
                const stats = getTipStats(address.address, address.apartmentNumber);
                if (stats) {
                  const avgTip = stats.avgTip !== null && stats.avgTip !== undefined ? stats.avgTip : null;
                  return (
                    <Text className="text-[#9CA3AF] text-xs" style={{ opacity: 0.7 }}>
                      {stats.isBuildingFallback && (
                        <Text style={{ color: '#9CA3AF', fontSize: 10 }}>Bldg Avg </Text>
                      )}
                      Avg{' '}
                      {avgTip !== null && avgTip !== undefined ? (
                        <Text style={{ color: activeColor }}>{formatMoney(avgTip)}</Text>
                      ) : (
                        <Text>N/A</Text>
                      )}
                      {' • '}Visits <Text>{stats.visits}</Text>
                    </Text>
                  );
                }
                return null;
              })()}
            </View>
          </View>
          {/* Emoji cluster - At top-right (swapped with navigate button) */}
          {(instructionEmoji || address.isCash) && (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                marginRight: 8,
              }}
              accessible={true}
              accessibilityLabel={`${instructionSubtitle || "Delivery instruction"}${address.isCash ? ", Cash order" : ""}`}
            >
              {instructionEmoji && (
                <Text
                  style={{
                    fontSize: 19.5, // 25% smaller: 26 * 0.75 = 19.5
                    textShadowColor: "rgba(0, 0, 0, 0.5)",
                    textShadowOffset: { width: 0, height: 1 },
                    textShadowRadius: 2,
                  }}
                >
                  {instructionEmoji}
                </Text>
              )}
              {address.isCash && (
                <Text
                  style={{
                    fontSize: 19.5, // 25% smaller: 26 * 0.75 = 19.5
                    textShadowColor: "rgba(0, 0, 0, 0.5)",
                    textShadowOffset: { width: 0, height: 1 },
                    textShadowRadius: 2,
                  }}
                >
                  💰
                </Text>
              )}
            </View>
          )}
          {/* Red X button at top-right */}
          <View className="flex-row items-center gap-2">
            <Pressable
              onPress={() => handleRemoveAddress(address.id)}
              className="p-1 active:opacity-60 -mt-1"
            >
              <Ionicons name="close-circle" size={22} color="#9CA3AF" />
            </Pressable>
          </View>
        </Pressable>

        {/* Collapsible Content */}
        {!isCollapsed && (
          <View className="px-3.5 pb-3.5">
            {/* Editable Fields */}
            <View className="flex-row gap-2 mb-3">
              {/* Delivery Instruction Dropdown */}
              <View style={{ flex: 0.6 }}>
                <Text className="text-[#9CA3AF] mb-1" style={{ fontSize: 13.8 }}>Instruction</Text>
                <Pressable
                  onPress={() => setShowDeliveryPicker(address.id)}
                  className="bg-white/10 rounded-md p-3 active:opacity-70 flex-row items-center"
                >
                  {instructionEmoji && (
                    <Text className="mr-2">{instructionEmoji}</Text>
                  )}
                  <Text className="text-white text-sm">
                    {getDeliveryInstructionValue(address)}
                  </Text>
                </Pressable>
              </View>
              
              {/* Apt/Room Text Input */}
              <View style={{ flex: 0.4 }}>
                <Text className="text-[#9CA3AF] mb-1" style={{ fontSize: 13.8 }}>Apt/Room</Text>
                <TextInput
                  value={address.apartmentNumber || ""}
                  onChangeText={(value) => handleAptRoomChange(address.id, value)}
                  placeholder=""
                  placeholderTextColor="#9CA3AF"
                  className="bg-white/10 rounded-md text-white text-sm"
                  style={{ paddingTop: 12, paddingBottom: 13, paddingLeft: 12, paddingRight: 12 }}
                  keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
                />
              </View>
            </View>

            {/* Action buttons - Log on left, Distance Chip on right */}
            <View className="flex-row items-center justify-between">
              <Pressable
                onPress={() => handleLogToVault(address)}
                className="items-center justify-center active:opacity-70"
                style={{
                  backgroundColor: "rgba(255, 255, 255, 0.05)", // Same dark grey as blanks (bg-white/5)
                  borderRadius: 8, // More rounded corners
                  paddingTop: 7, // 30% smaller: 10 * 0.7 = 7
                  paddingBottom: 6, // 30% smaller: 8 * 0.7 ≈ 6
                  paddingLeft: 16, // Increased from 10 for more square shape
                  paddingRight: 16, // Increased from 10 for more square shape
                  minWidth: 39, // 30% smaller: 56 * 0.7 ≈ 39
                  minHeight: 39, // 30% smaller: 56 * 0.7 ≈ 39
                }}
                accessibilityLabel="Log to Vault"
                accessibilityRole="button"
              >
                <Ionicons name="business" size={17} color="#6B7280" />
                <Text className="text-[#9CA3AF] text-xs font-medium mt-1">Log</Text>
              </Pressable>
              {/* Distance Chip - shown for upcoming stops only */}
              {(() => {
                // Hide chip for completed stops or if geofence has been entered
                if (address.isCompleted || hasGeofenceEntered) {
                  return null;
                }
                
                // Get distance from routeDistances store
                const distance = currentRoute ? getStopDistance(currentRoute.id, address.id) : null;
                
                if (distance !== null && distance !== undefined && distance > 0) {
                  return (
                    <View className="rounded-md px-2 py-1 flex-row items-center" style={{ backgroundColor: "rgba(255, 255, 255, 0.05)" }}>
                      <Text className="text-xs font-bold" style={{ color: "#7A7F8A" }}>
                        {distance.toFixed(1)}mi
                      </Text>
                    </View>
                  );
                }
                return null;
              })()}
            </View>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView 
      className="flex-1 bg-[#0F1112]" 
      edges={["top"]}
      style={Platform.OS === "android" ? { flex: 1, width: "100%" } : undefined}
    >
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      className="flex-1 bg-[#0F1112]"
      style={Platform.OS === "android" ? { flex: 1, width: "100%" } : undefined}
    >
      <Animated.View
        style={{
          flex: 1,
          transform: [{ translateX: screenTranslateX }],
        }}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View className="flex-1" style={Platform.OS === "android" ? { flex: 1, width: "100%" } : undefined}>
          {/* Header */}
          <View className="bg-[#0F1112] pb-3 px-6 border-b" style={{ paddingTop: 13, borderBottomColor: `${activeColor}33` }}>
            <View className="flex-row items-center mb-1.5">
              <Pressable
                onPress={() => navigation.goBack()}
                className="p-1 -ml-1"
              >
                <Ionicons name="arrow-back" size={24} color={activeColor} />
              </Pressable>
            </View>
            <Text className="text-white font-bold mb-0.5" style={{ fontSize: 16.8 }}> {/* 30% smaller: 24px * 0.7 = 16.8px */}
              {currentRoute.name}
            </Text>
            <Text className="text-[#9CA3AF] text-sm">
              {currentRoute.addresses.length} stop
              {currentRoute.addresses.length !== 1 ? "s" : ""}
            </Text>
          </View>

          {/* Map Preview Section - iOS only (Android requires Google Maps API key) */}
          {Platform.OS === "ios" && (
            <View className="bg-[#0F1112] border-b" style={{ borderBottomColor: `${activeColor}33`, 
              height: (() => {
                // Use default height initially to prevent layout shifts during navigation
                if (!currentRoute) return 200;
                const stopCount = currentRoute.addresses.length;
                if (stopCount === 2) return 270; // 230px base + ~0.5 inch (40px) = 270px
                if (stopCount === 3) return 250; // 230px base + ~0.25 inch (20px) = 250px
                if (stopCount === 1) return 230; // 15% taller for 1 stop
                return 200; // Default height for 4+ stops
              })(),
              position: "relative" 
            }}>
              {isGeocodingMap ? (
                <View className="flex-1 items-center justify-center">
                  <ActivityIndicator size="small" color={activeColor} />
                  <Text className="text-[#9CA3AF] text-xs mt-2">Loading map...</Text>
                </View>
              ) : mapMarkers.length > 0 ? (
                <MapView
                  ref={mapPreviewRef}
                  provider={PROVIDER_DEFAULT}
                  style={{ flex: 1 }}
                  scrollEnabled={true}
                  zoomEnabled={true}
                  pitchEnabled={false}
                  rotateEnabled={false}
                  showsUserLocation={false}
                  showsMyLocationButton={false}
                  initialRegion={{
                    latitude: mapMarkers.reduce((sum, m) => sum + m.latitude, 0) / mapMarkers.length,
                    longitude: mapMarkers.reduce((sum, m) => sum + m.longitude, 0) / mapMarkers.length,
                    latitudeDelta: 0.05,
                    longitudeDelta: 0.05,
                  }}
                >
                {/* Route Polyline - Gradient from blue to turquoise green */}
                {mapMarkers.length > 1 && (() => {
                  // Helper function to interpolate between two hex colors
                  const interpolateColor = (color1: string, color2: string, factor: number): string => {
                    const hex1 = color1.replace('#', '');
                    const hex2 = color2.replace('#', '');
                    const r1 = parseInt(hex1.substring(0, 2), 16);
                    const g1 = parseInt(hex1.substring(2, 4), 16);
                    const b1 = parseInt(hex1.substring(4, 6), 16);
                    const r2 = parseInt(hex2.substring(0, 2), 16);
                    const g2 = parseInt(hex2.substring(2, 4), 16);
                    const b2 = parseInt(hex2.substring(4, 6), 16);
                    const r = Math.round(r1 + (r2 - r1) * factor);
                    const g = Math.round(g1 + (g2 - g1) * factor);
                    const b = Math.round(b1 + (b2 - b1) * factor);
                    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
                  };

                  const startColor = activeColor; // Theme color
                  const endColor = "#40E0D0"; // Turquoise green
                  const totalSegments = mapMarkers.length - 1;

                  return mapMarkers.slice(0, -1).map((marker, index) => {
                    const progress = index / totalSegments; // 0 to 1
                    const segmentColor = interpolateColor(startColor, endColor, progress);
                    
                    return (
                      <Polyline
                        key={`segment-${index}`}
                        coordinates={[
                          { latitude: marker.latitude, longitude: marker.longitude },
                          { latitude: mapMarkers[index + 1].latitude, longitude: mapMarkers[index + 1].longitude },
                        ]}
                        strokeColor={segmentColor}
                        strokeWidth={4}
                      />
                    );
                  });
                })()}

                {/* Markers for each stop - show order numbers instead of pins */}
                {mapMarkers.map((marker) => {
                  const address = currentRoute.addresses.find(addr => addr.id === marker.id);
                  const isStore = marker.id === "store-return";
                  const orderNumber = address?.orderNumber || (marker.index + 1);
                  
                  return (
                    <Marker
                      key={marker.id}
                      coordinate={{
                        latitude: marker.latitude,
                        longitude: marker.longitude,
                      }}
                      title={isStore ? "Return to Store" : `Stop ${marker.index + 1}`}
                    >
                      {isStore ? (
                        <View className="bg-[#1F2937] w-8 h-8 rounded-full items-center justify-center border" style={{ borderColor: activeColor, 
                          shadowColor: activeColor, // Theme glow color
                          shadowOffset: { width: 0, height: 0 }, // Centered glow
                          shadowOpacity: 1,
                          shadowRadius: 4, // Soft blur radius
                          elevation: 5,
                        }}>
                          <Ionicons name="storefront" size={12.6} color={activeColor} />
                        </View>
                      ) : (
                        <View className="w-8 h-8 rounded-full items-center justify-center" style={{ backgroundColor: activeColor, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 3, elevation: 5 }}>
                          <Text className="text-white text-xs font-bold">
                            {orderNumber}
                          </Text>
                        </View>
                      )}
                    </Marker>
                  );
                })}
                </MapView>
              ) : (
                <View className="flex-1 items-center justify-center">
                  <Ionicons name="map-outline" size={32} color={activeColor} />
                  <Text className="text-[#9CA3AF] text-xs mt-2">Map unavailable</Text>
                </View>
              )}

              {/* HUD Overlay - Trip + ETA chips (top-left, aligned with header) */}
              <View
                style={{
                  position: "absolute",
                  top: 12,
                  left: 24, // Match header px-6 padding (24px)
                  zIndex: 10,
                  flexDirection: "row",
                  gap: 8,
                  paddingRight: 20, // ~60%+ more padding than paddingHorizontal (10 * 2 = 20)
                }}
              >
                {/* Trip Chip */}
                <View
                  style={{
                    backgroundColor: "rgba(15, 17, 18, 0.75)",
                    borderRadius: 1000, // Very large value to ensure fully rounded pill shape
                    paddingLeft: 8.4, // Reduced by 30%: 12 * 0.7 = 8.4
                    paddingRight: 12,
                    paddingVertical: 8,
                    flexDirection: "row",
                    alignItems: "center",
                    overflow: "hidden", // Ensure rounded corners are visible
                  }}
                >
                  <BlurView intensity={60} tint="dark" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: 1000, overflow: "hidden" }} />
                  <Ionicons name="car-outline" size={12} color={activeColor} style={{ marginRight: 6 }} />
                  <Text className="text-xs font-bold" style={{ color: activeColor }}>
                    {totalTripMiles !== null && totalTripMiles > 0 && !isNaN(totalTripMiles)
                      ? `${totalTripMiles.toFixed(1)}mi`
                      : "--"}
                  </Text>
                </View>

                {/* ETA Chip */}
                {estimatedDuration !== null && (
                  <View
                    style={{
                      backgroundColor: "rgba(15, 17, 18, 0.75)",
                      borderRadius: 1000, // Very large value to ensure fully rounded pill shape
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      flexDirection: "row",
                      alignItems: "center",
                      overflow: "hidden", // Ensure rounded corners are visible
                    }}
                  >
                    <BlurView intensity={60} tint="dark" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: 1000, overflow: "hidden" }} />
                    <Ionicons name="time-outline" size={12} color="#7A7F8A" style={{ marginRight: 6 }} />
                    <Text className="text-xs font-bold" style={{ color: "#7A7F8A" }}>
                      {formatEstimatedDuration(estimatedDuration)}
                    </Text>
                  </View>
                )}
              </View>
            </View>
          )}
          
          {/* Android: Show Trip + ETA chips without map preview */}
          {Platform.OS === "android" && (
            <View className="bg-[#0F1112] border-b px-6 py-4" style={{ borderBottomColor: `${activeColor}33` }}>
              <View
                style={{
                  flexDirection: "row",
                  gap: 8,
                }}
              >
                {/* Trip Chip */}
                <View
                  style={{
                    backgroundColor: "rgba(15, 17, 18, 0.9)",
                    borderRadius: 1000,
                    paddingLeft: 8.4,
                    paddingRight: 12,
                    paddingVertical: 8,
                    flexDirection: "row",
                    alignItems: "center",
                    overflow: "hidden",
                  }}
                >
                  <Ionicons name="car-outline" size={12} color={activeColor} style={{ marginRight: 6 }} />
                  <Text className="text-xs font-bold" style={{ color: activeColor }}>
                    {totalTripMiles !== null && totalTripMiles > 0 && !isNaN(totalTripMiles)
                      ? `${totalTripMiles.toFixed(1)}mi`
                      : "--"}
                  </Text>
                </View>

                {/* ETA Chip */}
                {estimatedDuration !== null && (
                  <View
                    style={{
                      backgroundColor: "rgba(15, 17, 18, 0.9)",
                      borderRadius: 1000,
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      flexDirection: "row",
                      alignItems: "center",
                      overflow: "hidden",
                    }}
                  >
                    <Ionicons name="time-outline" size={12} color="#7A7F8A" style={{ marginRight: 6 }} />
                    <Text className="text-xs font-bold" style={{ color: "#7A7F8A" }}>
                      {formatEstimatedDuration(estimatedDuration)}
                    </Text>
                  </View>
                )}
              </View>
            </View>
          )}

          {/* Delivery List */}
          <ScrollView
            className="flex-1 px-6"
            style={[
              { paddingTop: 12 },
              Platform.OS === "android" ? { flex: 1, width: "100%" } : undefined
            ]}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingBottom: 240 + insets.bottom, // Space for gradient (160px) + button (80px) + spacing
              ...(Platform.OS === "android" ? { flexGrow: 1 } : {}),
            }}
          >
            {currentRoute.addresses.map((address, index) =>
              renderAddressCard(address, index)
            )}
          </ScrollView>

          {/* Delivery Instruction Picker Modal */}
          {showDeliveryPicker && (
            <Modal
              visible={true}
              transparent={true}
              animationType="slide"
              onRequestClose={() => setShowDeliveryPicker(null)}
            >
              <Pressable
                style={{ flex: 1, backgroundColor: "rgba(0, 0, 0, 0.5)", justifyContent: "flex-end" }}
                onPress={() => setShowDeliveryPicker(null)}
              >
                <Pressable
                  style={{ backgroundColor: "#1A1A1A", borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: insets.bottom }}
                  onPress={(e) => e.stopPropagation()}
                >
                  <View style={{ padding: 20 }}>
                    <Text className="text-white text-lg font-bold mb-4">Select Delivery Instruction</Text>
                    {[
                      { label: "Leave at Door", emoji: "📦" },
                      { label: "Meet", emoji: "👋" },
                      { label: "Knock", emoji: "🚪" },
                      { label: "Text", emoji: "📲" },
                      { label: "Call", emoji: "📞" },
                    ].map((option) => (
                      <Pressable
                        key={option.label}
                        onPress={() => {
                          if (showDeliveryPicker) {
                            handleDeliveryInstructionChange(showDeliveryPicker, option.label);
                          }
                        }}
                        className="py-4 border-b active:opacity-70 flex-row items-center"
                        style={{ borderBottomColor: `${activeColor}33` }}
                      >
                        <Text className="text-white text-xl mr-3">{option.emoji}</Text>
                        <Text className="text-white text-base">{option.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                </Pressable>
              </Pressable>
            </Modal>
          )}

          {/* Bottom Gradient - Behind Hold Button */}
          {!keyboardVisible && (
            <>
              <Animated.View
                style={{
                  position: "absolute",
                  bottom: 0,
                  left: 0,
                  right: 0,
                  top: 0,
                  backgroundColor: "rgba(0,0,0,0.6)",
                  opacity: overlayFadeAnim,
                  zIndex: 5,
                }}
                pointerEvents="none"
              />
              <LinearGradient
                colors={["transparent", "rgba(0,0,0,0.85)"]}
                style={{
                  position: "absolute",
                  bottom: 0,
                  left: 0,
                  right: 0,
                  height: 160 + insets.bottom, // 160px gradient + safe area
                  pointerEvents: "none", // Allow touches to pass through to content behind
                }}
              />
            </>
          )}

          {/* Long-Press Start Button - Floating */}
          {!keyboardVisible && (
            <View
              style={{
                position: "absolute",
                bottom: 40 + insets.bottom, // 40px from bottom + safe area
                left: 0,
                right: 0,
                alignItems: "center",
                zIndex: 10, // Ensure button is above gradient
              }}
            >
              {/* Start Button Content */}
              <View className="items-center">
                <Pressable
                  onPressIn={handleLongPressStart}
                  onPressOut={handleLongPressEnd}
                  className="w-32 h-32 items-center justify-center active:scale-95"
                  style={{
                    borderRadius: 64, // Circular border
                    borderWidth: 2.75, // Increased by 2px from 0.75
                    borderColor: activeColor,
                    backgroundColor: "#1A1A1A", // Dark grey background
                    shadowColor: activeColor, // Theme glow
                    shadowOffset: { width: 0, height: 0 },
                    shadowOpacity: 0.35, // Reduced by 30% (0.5 * 0.7 = 0.35)
                    shadowRadius: 20,
                    elevation: 10,
                  }}
                  accessibilityLabel="Long press to start route and complete"
                  accessibilityHint="Hold for 800 milliseconds to start navigation and save route to history"
                  accessibilityRole="button"
                >
                  {/* SVG Circle Progress */}
                  <Svg width={128} height={128} style={{ position: "absolute" }}>
                    <AnimatedCircle
                      cx={64}
                      cy={64}
                      r={58}
                      stroke={activeColor} // Theme color
                      strokeWidth={4}
                      fill="none"
                      strokeDasharray={2 * Math.PI * 58}
                      strokeDashoffset={longPressProgress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [2 * Math.PI * 58, 0],
                      })}
                      strokeLinecap="round"
                      strokeOpacity={1.0}
                      transform={`rotate(-90 64 64)`}
                    />
                  </Svg>

                  {/* Center Icon */}
                  <Animated.View 
                    className="items-center justify-center"
                    style={{ transform: [{ scale: iconScale }] }}
                  >
                    <Image
                      source={require("../../assets/maps-arrow2.png")}
                      style={{
                        width: 45, // Scaled down 25% (60 * 0.75 = 45)
                        height: 45, // Scaled down 25% (60 * 0.75 = 45)
                      }}
                      resizeMode="contain"
                    />
                  </Animated.View>
                </Pressable>
                <Text className="text-[#9CA3AF] text-xs text-center mt-3 px-8">
                  Hold to start route
                </Text>
              </View>
            </View>
          )}
        </View>
      </TouchableWithoutFeedback>
      </Animated.View>

      {/* Gate Code Pre-Alert Banner */}
      {showGateCodeBanner && gateCode && (
        <GateCodePreAlertBanner
          gateCode={gateCode}
          onDismiss={() => {
            setShowGateCodeBanner(false);
            setGateCode(null);
          }}
        />
      )}

      {/* Toast Notification */}
      {toastVisible && (
        <Animated.View
          style={{
            position: "absolute",
            top: 60,
            left: 20,
            right: 20,
            opacity: toastOpacity,
          }}
          className="rounded-md px-4 py-3 flex-row items-center shadow-lg"
          style={{ backgroundColor: activeColor }}
        >
          <Ionicons name="checkmark-circle" size={20} color="#0F1112" />
          <Text className="text-[#0F1112] text-sm font-bold ml-2">
            Logged to Vault ✓
          </Text>
        </Animated.View>
      )}
      <ProPaywallModal
        visible={showPaywall}
        onClose={() => setShowPaywall(false)}
      />
    </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
