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
} from "react-native";

// Enable LayoutAnimation for Android
if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}
import { Ionicons } from "@expo/vector-icons";
import { useDeliveryStore } from "../state/delivery-store";
import { useVaultStore } from "../state/vault-store";
import { useTipHistoryStore } from "../state/tip-history-store";
import { useMileageStore } from "../state/mileage-store";
import { startNavigation, openSingleAddressInMaps } from "../utils/maps";
import { useNavigation } from "@react-navigation/native";
import { DeliveryAddress } from "../types/delivery";
import { useSettingsStore } from "../state/settings-store";
import * as Haptics from "expo-haptics";
import { startRouteLiveActivity, updateRouteLiveActivity, endRouteLiveActivity } from "../utils/liveActivity";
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
import { onFirstOrderOfShift } from "../services/stats-notifications";
import { requestNotificationPermissions } from "../services/notification-service";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { parseDeliveryInstructions, getInstructionEmojis, getInstructionEmoji, formatInstructionSubtitle } from "../utils/instruction-parser";

// Format money helper - returns string like "$5.00"
const formatMoney = (n: number | null | undefined): string => {
  if (n === null || n === undefined) return 'N/A';
  return `$${Number(n).toFixed(2)}`;
};

// Helper function to get Vault name for an address, or return the original address
const getDisplayNameForAddress = (address: string, vaultEntries: any[]): string => {
  const normalizedAddress = address.toLowerCase().trim();
  const matchingEntry = vaultEntries.find(
    (entry) => entry.address.toLowerCase().trim() === normalizedAddress
  );
  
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
  const { proximityAlertsEnabled, geofenceRadius } = useSettingsStore();
  const mileageRouteMilesById = useMileageStore((state) => state.routeMilesById);
  const insets = useSafeAreaInsets();
  const [showDeliveryPicker, setShowDeliveryPicker] = useState<string | null>(null);
  const [geofencingEnabled, setGeofencingEnabled] = useState(false);

  // Collapsible cards state
  const [collapsedStops, setCollapsedStops] = useState<Map<string, boolean>>(new Map());

  // Estimated duration for the route
  const [estimatedDuration, setEstimatedDuration] = useState<number | null>(null);

  // Get total trip miles from routeDistances store
  const routeDistances = currentRoute ? getRouteDistances(currentRoute.id) : undefined;
  const totalTripMiles = routeDistances?.tripTotal ?? null;

  // Screen slide animation for Start Route
  const screenTranslateX = useRef(new Animated.Value(0)).current;
  const { width: SCREEN_WIDTH } = Dimensions.get("window");

  // Toast state for Log-to-Vault
  const [toastVisible, setToastVisible] = useState(false);
  const toastOpacity = useRef(new Animated.Value(0)).current;

  // Long-press state
  const [isLongPressing, setIsLongPressing] = useState(false);
  const [isLaunching, setIsLaunching] = useState(false); // Guard against double triggers
  const hasStartedRoute = useRef(false); // Track if user actually started the route
  const longPressProgress = useRef(new Animated.Value(0)).current;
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

  // Initialize collapsed state: first stop expanded, rest collapsed
  useEffect(() => {
    if (currentRoute && currentRoute.addresses.length > 0) {
      const initialCollapsed = new Map<string, boolean>();
      currentRoute.addresses.forEach((address, index) => {
        // First stop (index 0) is expanded (false), rest are collapsed (true)
        initialCollapsed.set(address.id, index !== 0);
      });
      setCollapsedStops(initialCollapsed);
    }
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
    longPressProgress.setValue(0);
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

      // Navigate to Orders tab (HistoryTab)
      // The most recent order will auto-expand due to HistoryScreen's useEffect
      (navigation as any).navigate("HistoryTab");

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
    
    // Check specialInstructions first (user selection)
    if (specialInstructions.includes("leave at door") || specialInstructions.includes("leave at the door")) {
      return "Leave at Door";
    } else if (specialInstructions.includes("text")) {
      return "Text";
    } else if (specialInstructions.includes("call")) {
      return "Call";
    } else if (specialInstructions.includes("meet")) {
      return "Meet";
    }
    
    // Fall back to notes if no specialInstructions
    if (notes.includes("leave at door") || notes.includes("leave at the door")) {
      return "Leave at Door";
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
    const instructions = address.instructions || parseDeliveryInstructions(address.notes, address.specialInstructions);
    const instructionEmoji = getInstructionEmojis(instructions)[0]; // Get single emoji
    const instructionSubtitle = formatInstructionSubtitle(instructions);

    // Check if stop's geofence has been entered
    const pendingStops = getPendingStops();
    const geofenceStop = pendingStops.find((stop) => stop.id === address.id);
    const hasGeofenceEntered = geofenceStop?.isArriving === true || geofenceStop?.isCompleted === true;

    return (
      <View
        key={address.id}
        className="bg-white/5 rounded-md mb-3"
        style={{ overflow: "hidden", position: "relative" }}
      >
        {/* Address Header - Tappable to collapse/expand */}
        <Pressable
          onPress={() => toggleCardCollapse(address.id)}
          className="flex-row items-start p-4 active:bg-white/5"
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <View className="bg-[#6B9BD4] w-9 h-9 rounded-full items-center justify-center mr-3 mt-0.5">
            <Text 
              className="text-[#0F1112] font-bold"
              style={{ fontSize: address.orderNumber && String(address.orderNumber).length >= 3 ? 12 : 14 }}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {address.orderNumber || index + 1}
            </Text>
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
            {/* Total and Tip History Stats */}
            <View className="flex-row items-center mt-1">
              {/* Total for this stop */}
              {address.total !== undefined && address.total !== null && (
                <>
                  <Text style={{
                    color: '#9CA3AF',
                    fontWeight: '400',
                    fontSize: 12, // Match avg/visits text size (text-xs)
                  }}>
                    Total:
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
                        <Text style={{ color: '#6B9BD4' }}>{formatMoney(avgTip)}</Text>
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
            {/* Instruction subtitle - gray text below address */}
            {instructionSubtitle && (
              <Text className="text-[#9CA3AF] text-xs mt-1" numberOfLines={1} style={{ opacity: 0.8 }}>
                {instructionSubtitle}
              </Text>
            )}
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
                    fontSize: 26,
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
                    fontSize: 26,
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
          <View className="px-4 pb-4">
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
          <View className="bg-[#0F1112] pt-16 pb-5 px-6 border-b border-[#6B9BD4]/20">
            <View className="flex-row items-center mb-2">
              <Pressable
                onPress={() => navigation.goBack()}
                className="p-1 -ml-1"
              >
                <Ionicons name="arrow-back" size={24} color="#6B9BD4" />
              </Pressable>
            </View>
            <Text className="text-white text-2xl font-bold mb-1">
              {currentRoute.name}
            </Text>
            <Text className="text-[#9CA3AF] text-sm mb-2">
              {currentRoute.addresses.length} stop
              {currentRoute.addresses.length !== 1 ? "s" : ""}
            </Text>

            {/* Chips Row: Orders (left) + ETA (right) + Route Miles (always shown) */}
            <View
              className="flex-row items-center flex-wrap mt-1"
              style={{ paddingRight: insets.right + 16, gap: 12 }}
            >
                {/* Orders Chip */}
                {currentRoute.orderNumbers && currentRoute.orderNumbers.length > 0 && (
                  <View className="bg-[#6B9BD4]/20 rounded-md px-3 py-1.5 flex-row items-center">
                    <Ionicons name="receipt-outline" size={14} color="#6B9BD4" />
                    <Text className="text-[#6B9BD4] text-xs font-bold ml-1.5">
                      Orders: {currentRoute.orderNumbers.slice(0, 6).join(" • ")}
                      {currentRoute.orderNumbers.length > 6 && ` +${currentRoute.orderNumbers.length - 6}`}
                    </Text>
                  </View>
                )}

                {/* ETA Chip */}
                {estimatedDuration !== null && (
                  <View className="rounded-md px-2 py-1 flex-row items-center" style={{ backgroundColor: "rgba(255, 255, 255, 0.05)" }}>
                    <Ionicons name="time-outline" size={14} color="#7A7F8A" />
                    <Text className="text-xs ml-1 font-bold" style={{ color: "#7A7F8A" }}>
                      {formatEstimatedDuration(estimatedDuration)}
                    </Text>
                  </View>
                )}

                {/* Trip Miles Chip - always shown */}
                <View className="bg-[#6B9BD4]/20 rounded-md px-3 py-1.5 flex-row items-center">
                  <Ionicons name="car-outline" size={14} color="#6B9BD4" />
                  <Text className="text-[#6B9BD4] text-xs font-bold ml-1.5">
                    {totalTripMiles !== null && totalTripMiles > 0 && !isNaN(totalTripMiles)
                      ? `Trip: ${totalTripMiles.toFixed(1)} mi`
                      : "Trip: --"}
                  </Text>
                </View>
            </View>
          </View>

          {/* Delivery List */}
          <ScrollView
            className="flex-1 px-6 pt-5"
            showsVerticalScrollIndicator={false}
            style={Platform.OS === "android" ? { flex: 1, width: "100%" } : undefined}
            contentContainerStyle={{
              paddingBottom: 205 + insets.bottom + 24, // Start Route height (205) + safe area + extra spacing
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
                        className="py-4 border-b border-[#6B9BD4]/20 active:opacity-70 flex-row items-center"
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

          {/* Long-Press Start Button - Floating */}
          {!keyboardVisible && (
            <View
              className="absolute bottom-0 left-0 right-0 items-center"
              style={{ 
                paddingBottom: insets.bottom + 12,
                paddingTop: 24,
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
                    borderWidth: 0.75, // Reduced by 50% from 1.5
                    borderColor: "#6B9BD4",
                    backgroundColor: "#1A1A1A", // Dark grey background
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
                      stroke="#6B9BD4"
                      strokeWidth={4}
                      fill="none"
                      strokeDasharray={2 * Math.PI * 58}
                      strokeDashoffset={longPressProgress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [2 * Math.PI * 58, 0],
                      })}
                      strokeLinecap="round"
                      transform={`rotate(-90 64 64)`}
                    />
                  </Svg>

                  {/* Center Icon */}
                  <Animated.View 
                    className="items-center justify-center"
                    style={{ transform: [{ scale: iconScale }] }}
                  >
                    <Ionicons name="navigate-circle" size={60} color="#6D727B" />
                  </Animated.View>
                </Pressable>
                <Text className="text-[#9CA3AF] text-xs text-center mt-3 px-8">
                  Hold to start navigation
                </Text>
              </View>
            </View>
          )}
        </View>
      </TouchableWithoutFeedback>
      </Animated.View>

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
          className="bg-[#6B9BD4] rounded-md px-4 py-3 flex-row items-center shadow-lg"
        >
          <Ionicons name="checkmark-circle" size={20} color="#0F1112" />
          <Text className="text-[#0F1112] text-sm font-bold ml-2">
            Logged to Vault ✓
          </Text>
        </Animated.View>
      )}
    </KeyboardAvoidingView>
  );
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
