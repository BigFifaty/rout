import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { View, Text, Pressable, ScrollView, Alert, GestureResponderEvent, Animated, Modal, DeviceEventEmitter, Platform, StyleSheet, AppState, AccessibilityInfo, Dimensions, TextInput, KeyboardAvoidingView, Keyboard, useColorScheme, Image, ActionSheetIOS } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import { useDeliveryStore } from "../state/delivery-store";
import { useVaultStore } from "../state/vault-store";
import { useTipHistoryStore } from "../state/tip-history-store";
import { useSettingsStore, isProActive, HERO_THEMES } from "../state/settings-store";
import StatsScreen from "./StatsScreen";
import { RouteHistory, DeliveryAddress } from "../types/delivery";
import { format, isThisWeek, differenceInDays, startOfWeek, isToday } from "date-fns";
import * as Linking from "expo-linking";
import { startNavigation, buildGoogleMapsUrl } from "../utils/maps";
import { markStopCompleted } from "../services/geofence-service";
import * as Haptics from "expo-haptics";
import { calculateRouteETA, formatEstimatedDuration } from "../utils/eta-calculator";
import { cancelPendingGeocoding } from "../utils/geocoding-service";
import { resetUsageData } from "../utils/data-reset";
import { parseDeliveryInstructions, getInstructionEmojis, formatInstructionSubtitle, hasLeaveInstruction } from "../utils/instruction-parser";
import { useMileageStore } from "../state/mileage-store";
import { formatOrderNumber } from "../utils/order-number-assignment";
import { useFocusEffect } from "@react-navigation/native";
import { BottomSheetModal, BottomSheetView, BottomSheetBackdrop } from "@gorhom/bottom-sheet";
import AnimatedReanimated, { Layout, FadeIn, FadeOut } from "react-native-reanimated";
import * as FileSystem from "expo-file-system";
import { getAddressAutocompleteSuggestions } from "../utils/route-helpers";
import AppLottie from "../components/ui/app-lottie";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

// Format money helper - returns string like "$5.00"
const formatMoney = (n: number | null | undefined): string => {
  if (n === null || n === undefined) return 'N/A';
  return `$${Number(n).toFixed(2)}`;
};

// Get instruction emojis from notes/instructions string
// Case-insensitive, no duplicates, max 3, negation precedence
const getInstructionEmojisFromString = (str: string): string[] => {
  if (!str) return [];
  
  const emojis: string[] = [];
  const emojiOrder = ['🔇', '🔔', '📲', '📱', '🗣️', '📦'];
  
  // Negation first - check for various "don't knock/ring" patterns
  if (
    /\bdon'?t\s*(knock|ring)(\s*the)?\s*bell?\b/i.test(str) ||
    /\bdo\s+not\s+(knock|ring)(\s*the)?\s*bell?\b/i.test(str) ||
    /\bno\s+(knock|bell|ring)\b/i.test(str) ||
    /\bbaby\s+sleeping\b/i.test(str) ||
    /\bsleeping\s+baby\b/i.test(str)
  ) {
    emojis.push('🔇');
  }
  
  // Positives (only if 🔇 not matched)
  if (!emojis.includes('🔇')) {
    if (/\b(ring|please ring)(\s*the)?\s*bell\b/i.test(str)) {
      emojis.push('🔔');
    }
  }
  
  if (/\bcall( me| on arrival)?\b|\bphone\b/i.test(str)) {
    emojis.push('📲');
  }
  
  if (/\btext( me| please)?\b/i.test(str)) {
    emojis.push('📱');
  }
  
  if (/\bmeet at door\b|\bhand (to|at) (door|customer)\b/i.test(str)) {
    emojis.push('🗣️');
  }
  
  if (/\bleave at door\b/i.test(str)) {
    emojis.push('📦');
  }
  
  // Remove duplicates and maintain deterministic order
  const uniqueEmojis: string[] = [];
  for (const emoji of emojiOrder) {
    if (emojis.includes(emoji) && !uniqueEmojis.includes(emoji)) {
      uniqueEmojis.push(emoji);
      if (uniqueEmojis.length >= 3) break; // Max 3
    }
  }
  
  return uniqueEmojis;
};

// Helper to convert hex to rgba
const hexToRgba = (hex: string, alpha: number) => {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? `rgba(${parseInt(result[1], 16)}, ${parseInt(result[2], 16)}, ${parseInt(result[3], 16)}, ${alpha})` : `rgba(107, 155, 212, ${alpha})`;
};

export default function HistoryScreen() {
  const colorScheme = useColorScheme();
  const { routeHistory, clearHistory, deleteRouteFromHistory, updateHistoryAddress, resetUsageData: resetStoreData, getStopDistance } = useDeliveryStore();
  const { addEntry, entries: vaultEntries } = useVaultStore();
  const { upsertTip, getTipStats, clearTipsForAddress, clearTipsForRoute, getTodayTipsTotal, entries: tipHistoryEntries } = useTipHistoryStore();
  const { showTips, trackMileage, heroThemeId } = useSettingsStore();
  
  const isPro = isProActive(); // TESTFLIGHT OVERRIDE: Use global Pro check
  const effectiveThemeId = isPro ? heroThemeId : "rout-blue";
  const currentTheme = HERO_THEMES.find(t => t.id === effectiveThemeId) || HERO_THEMES[0];
  const activeColor = currentTheme.colors.iconGlow;
  
  const insets = useSafeAreaInsets();

  // Helper function to get Vault name for an address, or return the original address
  const getDisplayNameForAddress = (address: string): string => {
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

  // Helper function to get vault entry for an address and check if it has gate codes
  const getVaultEntryForAddress = (address: string) => {
    const normalizedAddress = address.toLowerCase().trim();
    return vaultEntries.find(
      (entry) => entry.address.toLowerCase().trim() === normalizedAddress
    );
  };

  // Helper function to format customer name as "FirstName L." or just the name if single word
  const formatCustomerName = (name: string | undefined): string | null => {
    if (!name || !name.trim()) return null;
    
    const trimmed = name.trim();
    const parts = trimmed.split(/\s+/).filter(p => p.length > 0);
    
    if (parts.length === 0) return null;
    if (parts.length === 1) return parts[0];
    
    // Multiple words: "FirstName L."
    const firstName = parts[0];
    const lastName = parts[parts.length - 1];
    const lastInitial = lastName.charAt(0).toUpperCase();
    
    return `${firstName} ${lastInitial}.`;
  };

  // Helper function to calculate total tip for a route
  const calculateRouteTotalTip = (route: RouteHistory): number => {
    if (!route.addresses || route.addresses.length === 0) {
      return 0;
    }
    
    return route.addresses.reduce((total, addr) => {
      const tip = addr.tipAmount;
      // Only count tips that are defined, not null, and >= 0
      if (tip !== undefined && tip !== null && !isNaN(tip)) {
        return total + tip;
      }
      return total;
    }, 0);
  };

  // State for expanded route (active order)
  const [expandedRouteId, setExpandedRouteId] = useState<string | null>(null);
  
  // Track if user has manually collapsed an order (to prevent auto-expansion)
  const userCollapsedOrder = useRef(false);
  
  // Animated values for dimming - one per card
  const dimAnimations = useRef<Map<string, Animated.Value>>(new Map()).current;
  
  // Animated values for tip total opacity - one per card
  const tipTotalOpacityAnimations = useRef<Map<string, Animated.Value>>(new Map()).current;

  const [toastVisible, setToastVisible] = useState(false);
  const toastOpacity = useRef(new Animated.Value(0)).current;
  
  // Store ETAs for each route (for backward compatibility with routes that don't have estimatedDuration)
  const [routeETAs, setRouteETAs] = useState<Map<string, number | null>>(new Map());
  
  // AbortController for cancelling ETA calculations when route is deleted
  const etaCalculationController = useRef<AbortController | null>(null);
  
  // Initialize ETAs from stored values - don't recompute for past routes
  useEffect(() => {
    // Cancel any pending calculations
    if (etaCalculationController.current) {
      etaCalculationController.current.abort();
    }
    
    const newETAs = new Map<string, number | null>();
    for (const route of routeHistory) {
      // Use stored estimatedDuration if available (don't recalculate)
      if (route.estimatedDuration !== undefined && route.estimatedDuration !== null) {
        newETAs.set(route.id, route.estimatedDuration);
      } else {
        // For old routes without stored ETA, set to null (don't calculate on render)
        // ETA will be calculated on-demand if needed (e.g., when route is expanded)
        newETAs.set(route.id, null);
      }
    }
    setRouteETAs(newETAs);
  }, [routeHistory]);
  
  // Delivery details editing state
  const [editingAddress, setEditingAddress] = useState<{ routeId: string; address: DeliveryAddress } | null>(null);
  const [viewingPhoto, setViewingPhoto] = useState<string | null>(null);
  const bottomSheetRef = useRef<BottomSheetModal>(null);
  const instructionSheetRef = useRef<BottomSheetModal>(null);
  // Use higher snap points (lower percentage = higher on screen) to prevent cutoff
  const instructionSnapPoints = useMemo(() => ["40%", "65%"], []);
  const [instructionSheetText, setInstructionSheetText] = useState<string | null>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const [tipAmount, setTipAmount] = useState("");

  const [customerName, setCustomerName] = useState("");
  const [apartmentNumber, setApartmentNumber] = useState("");
  const [gateCode, setGateCode] = useState("");
  const [deliveryNotes, setDeliveryNotes] = useState("");
  const [address, setAddress] = useState("");
  const tipInputRef = useRef<TextInput>(null);
  const [hasChanges, setHasChanges] = useState(false);
  const [savedToastVisible, setSavedToastVisible] = useState(false);
  const [showTipMenu, setShowTipMenu] = useState(false);
  const [isCash, setIsCash] = useState(false);
  const [showTipSaveCheckmark, setShowTipSaveCheckmark] = useState(false);
  const [tipSaveCheckmarkNonce, setTipSaveCheckmarkNonce] = useState(0);
  const [showStatsModal, setShowStatsModal] = useState(false);
  const tipPaddingAnim = useRef(new Animated.Value(0)).current;

  // Handle tip input with 2 decimal place limit
  const handleTipAmountChange = (text: string) => {
    let cleaned = text.replace(/[^0-9.]/g, "");

    const firstDotIndex = cleaned.indexOf(".");
    if (firstDotIndex !== -1) {
      const before = cleaned.slice(0, firstDotIndex + 1);
      const after = cleaned.slice(firstDotIndex + 1).replace(/\./g, "");
      cleaned = before + after;
    }

    if (firstDotIndex !== -1) {
      const [whole, decimals = ""] = cleaned.split(".");
      cleaned = `${whole}.${decimals.slice(0, 2)}`;
    }

    setTipAmount(cleaned);
  };
  
  // Animation values for Save button (tip details menu)
  const tipSaveButtonScale = useRef(new Animated.Value(1.104)).current; // Start at the base scale
  const tipSaveButtonTextOpacity = useRef(new Animated.Value(1)).current; // For text fade out
  const tipSaveButtonCheckOpacity = useRef(new Animated.Value(0)).current; // For checkmark fade in
  
  // Animation values for Route and Log buttons (tip details menu)
  const routeButtonScale = useRef(new Animated.Value(1)).current;
  const logButtonScale = useRef(new Animated.Value(1)).current;
  
  // Autocomplete state for address field
  const [showAddressAutocomplete, setShowAddressAutocomplete] = useState(false);
  const [addressAutocompleteSuggestions, setAddressAutocompleteSuggestions] = useState<
    Array<{ address: string; source: "vault" | "recent"; apartmentNumber?: string; gateCode?: string }>
  >([]);


  // Debug: Log when ref is attached
  useEffect(() => {
    if (bottomSheetRef.current) {
      console.log("[HistoryScreen] Bottom sheet ref attached");
    }
  }, []);

  // Handle keyboard show/hide to snap bottom sheet to top
  useEffect(() => {
    const keyboardWillShow = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => {
        if (bottomSheetRef.current && editingAddress) {
          bottomSheetRef.current.snapToIndex(2); // Snap to top (100%)
        }
      }
    );

    const keyboardWillHide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => {
        if (bottomSheetRef.current && editingAddress) {
          bottomSheetRef.current.snapToIndex(0); // Snap back to default (85%)
        }
      }
    );

    return () => {
      keyboardWillShow.remove();
      keyboardWillHide.remove();
    };
  }, [editingAddress]);

  // Animate tip input padding when digit count changes
  useEffect(() => {
    const shouldHavePadding = tipAmount && tipAmount.length === 1 && !tipAmount.includes('.');
    const targetPadding = shouldHavePadding ? 8 : 0;
    
    Animated.timing(tipPaddingAnim, {
      toValue: targetPadding,
      duration: 175, // 150-200ms range, using middle value
      useNativeDriver: false, // paddingLeft doesn't support native driver
    }).start();
  }, [tipAmount, tipPaddingAnim]);

  const [reduceMotionEnabled, setReduceMotionEnabled] = useState(false);
  const appState = useRef(AppState.currentState);

  // Calculate the latest route ID
  const latestRouteId = routeHistory.length > 0 ? routeHistory[0].id : null;
  
  // Track previous latest route ID to detect new routes
  const previousLatestRouteId = useRef<string | null>(null);

  // Toggle expand/collapse for a route
  const toggleExpand = useCallback((routeId: string, isManualAction: boolean = true) => {
    const newExpandedId = expandedRouteId === routeId ? null : routeId;
    setExpandedRouteId(newExpandedId);
    
    // Track manual collapse to prevent auto-expansion
    if (isManualAction) {
      if (newExpandedId === null) {
        // User manually collapsed an order
        userCollapsedOrder.current = true;
      } else {
        // User manually expanded an order - allow auto-expansion again
        userCollapsedOrder.current = false;
      }
    }
    
    // Animate dimming for all cards
    routeHistory.forEach((route) => {
      const isDimmed = newExpandedId !== null && newExpandedId !== route.id;
      const targetOpacity = isDimmed ? 0.35 : 1;
      
      if (!dimAnimations.has(route.id)) {
        dimAnimations.set(route.id, new Animated.Value(1));
      }
      
      Animated.timing(dimAnimations.get(route.id)!, {
        toValue: targetOpacity,
        duration: 200,
        useNativeDriver: true,
      }).start();
      
      // Animate tip total opacity - show when collapsed, hide when expanded
      const isThisRouteExpanded = newExpandedId === route.id;
      const tipTotalTargetOpacity = isThisRouteExpanded ? 0 : 1;
      
      if (!tipTotalOpacityAnimations.has(route.id)) {
        tipTotalOpacityAnimations.set(route.id, new Animated.Value(1));
      }
      
      Animated.timing(tipTotalOpacityAnimations.get(route.id)!, {
        toValue: tipTotalTargetOpacity,
        duration: 200,
        useNativeDriver: true,
      }).start();
    });
  }, [expandedRouteId, routeHistory]);

  // Auto-expand the most recent order when tab is focused (if none is already expanded)
  useFocusEffect(
    React.useCallback(() => {
      if (latestRouteId && !expandedRouteId && !userCollapsedOrder.current) {
        toggleExpand(latestRouteId, false); // false = not a manual action
      }
    }, [latestRouteId, expandedRouteId, toggleExpand])
  );

  // Calculate stats for Today
  const todayRoutes = routeHistory.filter((route) =>
    route.completedAt ? isToday(route.completedAt) : false
  );
  const todayTrips = todayRoutes.length;
  const todayDeliveries = todayRoutes.reduce((sum, route) => sum + route.addressCount, 0);
  const todayAvgDeliveriesPerTrip = todayTrips > 0 ? (todayDeliveries / todayTrips).toFixed(1) : "0";

  // Calculate stats for This Week
  const thisWeekRoutes = routeHistory.filter((route) =>
    route.completedAt ? isThisWeek(route.completedAt) : false
  );
  const thisWeekTrips = thisWeekRoutes.length;
  const thisWeekDeliveries = thisWeekRoutes.reduce((sum, route) => sum + route.addressCount, 0);
  const thisWeekAvgDeliveriesPerTrip = thisWeekTrips > 0 ? (thisWeekDeliveries / thisWeekTrips).toFixed(1) : "0";

  const avgTimePerStop = thisWeekRoutes.length > 0 && thisWeekDeliveries > 0
    ? (
        thisWeekRoutes.reduce((sum, route) => sum + (route.duration || 0), 0) /
        thisWeekDeliveries /
        60000
      ).toFixed(1)
    : "0";

  // Listen for data reset events to force re-render
  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener("rout:dataReset", () => {
      console.log("[History] Data reset event received - UI will refresh automatically");
      // Zustand store already updated, component will re-render
    });

    return () => subscription.remove();
  }, []);

  // Check for Reduce Motion preference
  useEffect(() => {
    const checkReduceMotion = async () => {
      const isReduceMotionEnabled = await AccessibilityInfo.isReduceMotionEnabled();
      setReduceMotionEnabled(isReduceMotionEnabled);
    };
    checkReduceMotion();

    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (isReduceMotionEnabled) => {
      setReduceMotionEnabled(isReduceMotionEnabled);
    });

    return () => subscription.remove();
  }, []);


  const handleOpenRoute = async (mapUrl: string, addresses?: DeliveryAddress[]) => {
    try {
      let urlToOpen: string;
      
      if (Platform.OS === "android") {
        // Android: Use Google Maps
        if (addresses && addresses.length > 0) {
          // Generate Google Maps URL from addresses
          urlToOpen = buildGoogleMapsUrl(addresses);
        } else {
          // Fallback: Try to use the stored mapUrl (might be Apple Maps, but we'll try)
          // This shouldn't happen in practice, but handle it gracefully
          Alert.alert("Error", "Route addresses not available");
          return;
        }
      } else {
        // iOS: Use the stored Apple Maps URL
        urlToOpen = mapUrl;
      }
      
      if (!urlToOpen) {
        Alert.alert("Error", "No valid route URL available");
        return;
      }
      
      const canOpen = await Linking.canOpenURL(urlToOpen);
      if (canOpen) {
        await Linking.openURL(urlToOpen);
      } else {
        const mapApp = Platform.OS === "android" ? "Google Maps" : "Apple Maps";
        Alert.alert("Error", `Cannot open ${mapApp}`);
      }
    } catch (error) {
      const mapApp = Platform.OS === "android" ? "Google Maps" : "Apple Maps";
      Alert.alert("Error", `Failed to open route in ${mapApp}`);
    }
  };

  const handleClearHistory = async () => {
    Alert.alert(
      "Clear History",
      "This will clear all route history, visit counts, and statistics. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear All",
          style: "destructive",
          onPress: async () => {
            try {
              await resetUsageData();
              resetStoreData();
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            } catch (error) {
              console.error("[History] Failed to clear data:", error);
            }
          },
        },
      ]
    );
  };

  const formatDuration = (duration?: number) => {
    if (!duration) return "—";
    const hours = Math.floor(duration / (1000 * 60 * 60));
    const minutes = Math.floor((duration % (1000 * 60 * 60)) / (1000 * 60));

    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
  };

  // Reset collapse flag when a new route is completed and auto-expand it
  useEffect(() => {
    if (latestRouteId && latestRouteId !== previousLatestRouteId.current) {
      // New route detected - reset the collapse flag to allow auto-expansion
      userCollapsedOrder.current = false;
      previousLatestRouteId.current = latestRouteId;
      
      // Always auto-expand the new route (even if another is expanded)
      // Use setTimeout to ensure routeHistory state is fully updated
      setTimeout(() => {
        // If a different route is expanded, collapse it first
        if (expandedRouteId && expandedRouteId !== latestRouteId) {
          toggleExpand(expandedRouteId, false); // Collapse the old one
          // Then expand the new one after a brief delay
          setTimeout(() => {
            toggleExpand(latestRouteId, false); // false = not a manual action
          }, 100);
        } else if (expandedRouteId !== latestRouteId) {
          // No route expanded, or same route - just expand it
          toggleExpand(latestRouteId, false); // false = not a manual action
        }
      }, 150);
    } else if (!latestRouteId) {
      previousLatestRouteId.current = null;
    }
  }, [latestRouteId, expandedRouteId, toggleExpand]);
  
  // Initialize dim animations and tip total opacity animations on mount
  useEffect(() => {
    routeHistory.forEach((route) => {
      if (!dimAnimations.has(route.id)) {
        dimAnimations.set(route.id, new Animated.Value(1));
      }
      if (!tipTotalOpacityAnimations.has(route.id)) {
        // Initialize based on current expanded state
        const isExpanded = expandedRouteId === route.id;
        tipTotalOpacityAnimations.set(route.id, new Animated.Value(isExpanded ? 0 : 1));
      }
    });
  }, [routeHistory.length, expandedRouteId]);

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

  const confirmDeleteRoute = (route: RouteHistory) => {
    Alert.alert(
      "Delete route?",
      "This will remove the trip from History.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            // Check if route is from today (using 3am cutoff logic)
            const routeTimestamp = route.completedAt || route.createdAt;
            const now = new Date();
            const startOfToday = new Date(now);
            startOfToday.setHours(3, 0, 0, 0);
            // If current time is before 3am, use yesterday's 3am
            if (now.getHours() < 3) {
              startOfToday.setDate(startOfToday.getDate() - 1);
            }
            
            const isRouteFromToday = routeTimestamp >= startOfToday.getTime();
            
            // If route is from today, remove its tips from tip history
            if (isRouteFromToday) {
              clearTipsForRoute(route.id);
            }
            
            // Haptic feedback
            await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            // Cancel any pending ETA/geocoding work for this route
            if (etaCalculationController.current) {
              etaCalculationController.current.abort();
            }
            cancelPendingGeocoding();
            // Delete from store
            deleteRouteFromHistory(route.id);
            // Show toast
            showToast();
          },
        },
      ]
    );
  };

  // Format currency for display
  const formatCurrency = (value: string): string => {
    if (!value) return "$0.00";
    const num = parseFloat(value);
    if (isNaN(num)) return "$0.00";
    return `$${num.toFixed(2)}`;
  };

  // Check if there are changes
  const checkForChanges = useCallback(() => {
    if (!editingAddress) return false;
    const addr = editingAddress.address;
    // Parse tip amounts, handling 0 as a valid value
    const currentTip = tipAmount !== "" ? (isNaN(parseFloat(tipAmount)) ? 0 : parseFloat(tipAmount)) : undefined;
    const originalTip = addr.tipAmount !== undefined ? addr.tipAmount : undefined;
    
    // Check if tip changed (including 0 vs undefined)
    const tipChanged = currentTip !== originalTip;
    
    // Compare notes against combined notes + specialInstructions
    const currentCombinedNotes = [addr.notes, addr.specialInstructions].filter(Boolean).join(" ").trim();
    const newCombinedNotes = deliveryNotes.trim();
    
    return (
      tipChanged ||
      (customerName.trim() || "") !== (addr.customerName || "") ||
      (apartmentNumber.trim() || "") !== (addr.apartmentNumber || "") ||
      (gateCode.trim() || "") !== (addr.gateCode || "") ||
      newCombinedNotes !== currentCombinedNotes ||
      (address.trim() || "") !== (addr.address || "")
      // Removed isCash check - we don't save isCash to address anymore, only to tip paymentType
    );
  }, [editingAddress, tipAmount, customerName, apartmentNumber, gateCode, deliveryNotes, address]);

  // Update hasChanges whenever any field changes
  useEffect(() => {
    setHasChanges(checkForChanges());
  }, [tipAmount, customerName, apartmentNumber, gateCode, deliveryNotes, address, isCash, checkForChanges]);

  const handleAddressPress = (routeId: string, address: DeliveryAddress, e: GestureResponderEvent) => {
    e.stopPropagation();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    
    // Check for gate code from vault (same logic as order card display)
    const vaultEntry = getVaultEntryForAddress(address.address);
    const hasVaultGateCode = vaultEntry && vaultEntry.gateCodes && vaultEntry.gateCodes.length > 0;
    const hasAddressGateCode = address.gateCode && address.gateCode.trim().length > 0;
    
    // Determine which gate code to use (vault takes priority, then address)
    const gateCodeToUse = hasVaultGateCode 
      ? vaultEntry!.gateCodes[0] 
      : (hasAddressGateCode ? (address.gateCode || "") : "");
    
    // Set the editing state first
    setEditingAddress({ routeId, address });
    setTipAmount(address.tipAmount?.toString() || "");
    setCustomerName(address.customerName || "");
    setApartmentNumber(address.apartmentNumber || "");
    setGateCode(gateCodeToUse); // Use the gate code from vault or address
    // Display full customer notes (prefer immutable raw instructions)
    setDeliveryNotes(address.originalInstructions || address.notes || "");
    setAddress(address.address || "");
    
    // Initialize cash checkbox from tip history paymentType, not from order's isCash
    // Check if there's a tip history entry for this order
    const orderKey = `${routeId}:${address.id}`;
    const tipEntries = tipHistoryEntries.filter((e) => e.orderKey === orderKey);
    const latestTipEntry = tipEntries.length > 0 
      ? tipEntries.reduce((latest, current) => current.timestamp > latest.timestamp ? current : latest)
      : null;
    // Set isCash based on tip paymentType (cash tip), not order's isCash status
    setIsCash(latestTipEntry?.paymentType === "cash" || false);
    
    setHasChanges(false);
    setSavedToastVisible(false);
    
    // Open the bottom sheet immediately - state updates are synchronous
    if (bottomSheetRef.current) {
      try {
        bottomSheetRef.current.present();
      } catch (error) {
        console.error("[HistoryScreen] Error presenting bottom sheet:", error);
      }
    }
  };

  const handleSaveDeliveryDetails = async () => {
    if (!editingAddress || !hasChanges) return;

    // Treat 0 as valid - check if tipAmount is not empty string
    const tipValue = tipAmount.trim() !== "" ? (isNaN(parseFloat(tipAmount)) ? undefined : parseFloat(tipAmount)) : undefined;
    const newAddress = address.trim() || editingAddress.address.address;
    let notesText = deliveryNotes.trim();
    
    // Preserve full customer notes - do not overwrite with intent labels
    // Re-detect intent from edited notes and store in specialInstructions
    let intentInstruction: string | undefined;
    
    if (notesText) {
      // Re-detect intent from the edited notes
      const hasLeave = hasLeaveInstruction(notesText, undefined);
      if (hasLeave) {
        intentInstruction = "Leave at door";
      } else {
        // Check if notes contain explicit meet instruction
        const notesLower = notesText.toLowerCase();
        if (notesLower.includes("meet at door") || 
            notesLower.includes("hand to") || 
            notesLower.includes("meet me")) {
          intentInstruction = "Meet at door";
        }
        // If no explicit instruction, don't set intent (will default in parser)
      }
    } else {
      // If notes are empty, check original address for existing intent
      const hasLeave = hasLeaveInstruction(
        editingAddress.address.notes,
        editingAddress.address.specialInstructions
      );
      
      if (hasLeave) {
        intentInstruction = "Leave at door";
      } else {
        // Default to meet if no leave instruction exists
        intentInstruction = "Meet at door";
      }
    }
    
    // Update notes with full customer text, and specialInstructions with detected intent
    const updates: Partial<DeliveryAddress> = {
      address: newAddress,
      tipAmount: tipValue,
      customerName: customerName.trim() || undefined,
      apartmentNumber: apartmentNumber.trim() || undefined,
      gateCode: gateCode.trim() || undefined,
      notes: notesText || undefined, // Preserve full customer notes (or undefined if empty)
      specialInstructions: intentInstruction, // Store detected intent for emoji/logic
      deliveryNotes: notesText, // Also update deliveryNotes for consistency
      instructions: undefined, // Clear cached instructions so they re-parse
      // Removed isCash - checkbox now only marks tip as cash, not the order itself
      // Order's isCash status comes from OCR detection only
    };

    updateHistoryAddress(editingAddress.routeId, editingAddress.address.id, updates);
    
    // If this address was marked as completed, advance proximity tracking to next stop
    if (updates.isCompleted) {
      await markStopCompleted(editingAddress.address.id);
    }
    
    // Save tip history if tip is not null or blank (including 0)
    // Use the new address if it changed, otherwise use the original
    if (tipValue !== undefined && tipValue !== null && tipAmount.trim() !== "") {
      const orderKey = `${editingAddress.routeId}:${editingAddress.address.id}`;
      const paymentType = isCash ? "cash" : "card";
      upsertTip(newAddress, apartmentNumber.trim() || undefined, orderKey, tipValue, paymentType);
    }

    // Delay closing modal by 1 second after success state to allow checkmark animation to play fully
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    bottomSheetRef.current?.dismiss();
    setEditingAddress(null);
  };

  const handleRoutePress = () => {
    if (!editingAddress) return;
    // Get the latest address from route history to ensure we use the updated address
    const route = routeHistory.find((r) => r.id === editingAddress.routeId);
    if (!route || !route.addresses) return;
    
    const updatedAddress = route.addresses.find((addr) => addr.id === editingAddress.address.id);
    if (!updatedAddress) return;
    
    // Navigate to route or start navigation with the updated address
    startNavigation([updatedAddress]);
  };

  const handleLogPress = async () => {
    if (!editingAddress) return;
    
    const address = editingAddress.address;
    const gateCodes = gateCode.trim() ? [gateCode.trim()] : [];
    // Only include Customer, Gate Code, and Notes (not Apt/Unit since it's already in the address)
    const notes = [
      customerName.trim() && `Customer: ${customerName.trim()}`,
      deliveryNotes.trim() && `Notes: ${deliveryNotes.trim()}`,
    ].filter(Boolean).join("\n");

    addEntry({
      name: customerName.trim() || address.address.split(",")[0],
      address: address.address,
      gateCodes: gateCodes,
      notes: notes,
      category: "apartment",
    });

    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const handleTipChipPress = (amount: number) => {
    setTipAmount(amount.toString());
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  // Handle address input change with autocomplete
  const handleAddressChange = (value: string) => {
    setAddress(value);
    
    // Show autocomplete if there's text
    if (value.trim().length > 0) {
      const suggestions = getAddressAutocompleteSuggestions(value, vaultEntries, routeHistory);
      setAddressAutocompleteSuggestions(suggestions);
      setShowAddressAutocomplete(suggestions.length > 0);
    } else {
      setShowAddressAutocomplete(false);
      setAddressAutocompleteSuggestions([]);
    }
  };

  // Handle autocomplete selection - only autofill address and gate code
  const handleSelectAddressSuggestion = (suggestion: typeof addressAutocompleteSuggestions[0]) => {
    setAddress(suggestion.address);
    
    // Only autofill gate code, not customer name, apt/unit, or notes
    if (suggestion.gateCode) {
      setGateCode(suggestion.gateCode);
    }
    
    setShowAddressAutocomplete(false);
    setAddressAutocompleteSuggestions([]);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const handleCloseSheet = () => {
    // Reset Save button scale and opacity
    tipSaveButtonScale.setValue(1.104);
    tipSaveButtonTextOpacity.setValue(1);
    tipSaveButtonCheckOpacity.setValue(0);
    setShowTipSaveCheckmark(false);
    bottomSheetRef.current?.dismiss();
    setEditingAddress(null);
    setShowTipMenu(false);
  };

  const openInstructionSheet = (text: string) => {
    // Light haptic feedback when opening delivery instructions
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setInstructionSheetText(text);
    instructionSheetRef.current?.present();
  };

  const closeInstructionSheet = () => {
    instructionSheetRef.current?.dismiss();
    setInstructionSheetText(null);
  };

  const handleClearTipHistory = () => {
    if (!editingAddress) return;
    clearTipsForAddress(editingAddress.address.address, apartmentNumber.trim() || undefined);
    setShowTipMenu(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  return (
    <SafeAreaView 
      className="flex-1 bg-[#0F1112]" 
      edges={["top"]} 
      style={Platform.OS === "android" ? { flex: 1, width: "100%", position: "relative" } : { position: "relative" }}
    >
      {/* Static Grid Background - starts below header */}
      <View
        style={{
          position: "absolute",
          top: insets.top + 120, // Start below header (safe area + header height ~120px)
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 0,
        }}
        pointerEvents="none"
      >
        {/* Vertical lines - smaller grid (26px spacing) */}
        {Array.from({ length: Math.ceil(SCREEN_WIDTH / 26) + 2 }).map((_, i) => (
          <View
            key={`v-${i}`}
            style={{
              position: "absolute",
              left: i * 26,
              top: 0,
              bottom: 0,
              width: 1,
              backgroundColor: activeColor,
              opacity: 0.04, // Grid line opacity (reduced by 50% from 0.08)
            }}
          />
        ))}
        {/* Horizontal lines - smaller grid (26px spacing) */}
        {Array.from({ length: Math.ceil((SCREEN_HEIGHT - insets.top - 120) / 26) + 2 }).map((_, i) => (
          <View
            key={`h-${i}`}
            style={{
              position: "absolute",
              top: i * 26,
              left: 0,
              right: 0,
              height: 1,
              backgroundColor: activeColor,
              opacity: 0.04, // Grid line opacity (reduced by 50% from 0.08)
            }}
          />
            ))}
      </View>

      {/* Solid background overlay for header area to hide grid */}
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: insets.top + 120, // Cover header area
          backgroundColor: "#0F1112",
          zIndex: 1,
        }}
        pointerEvents="none"
      />

        {/* Header */}
      <View className="bg-[#0F1112] px-6" style={{ position: "relative", zIndex: 10, paddingTop: 19.2, paddingBottom: 14 }}> {/* Reduced pt-8 (32px) by 40% = 19.2px, reduced pb-5 (20px) by 30% = 14px */}
        {/* Today's Tips - Moved to top - Only show if showTips is enabled */}
        {showTips && (
          <View style={{ marginBottom: 0 }}> {/* Reduced by 0.15 inches (~24px) from 6px */}
            <View
              style={{
                backgroundColor: "rgba(107, 155, 212, 0.05)",
                borderRadius: 4,
                paddingHorizontal: 12,
                paddingVertical: 6,
                marginBottom: 8,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                alignSelf: "flex-start",
              }}
            >
              <Text style={{ fontSize: 16 }}>💰</Text>
              <Text className="text-[#9CA3AF] text-base font-bold">Today&apos;s Tips</Text>
            </View>
            <Text 
              className="text-5xl font-bold"
              style={{
                fontSize: 55.2, // 15% larger: 48 * 1.15 = 55.2
                color: "#FFFFFF",
                textAlign: "left",
              }}
            >
              ${getTodayTipsTotal().toFixed(2)}
            </Text>
            <Text className="text-[#9CA3AF] text-sm mt-2" style={{ textAlign: "left" }}>
              {todayTrips} Trips • {todayDeliveries} Stops
            </Text>
          </View>
        )}
      </View>

      {/* History List */}
      {routeHistory.length === 0 ? (
        <View className="flex-1 items-center justify-center px-6" style={{ position: "relative", zIndex: 10 }}>
          <Ionicons name="time-outline" size={64} color={activeColor} />
          <Text className="text-[#9CA3AF] text-lg mt-4 text-center">
            No completed routes yet
          </Text>
          <Text className="text-[#9CA3AF]/60 text-sm mt-2 text-center">
            Routes you finish will show here
          </Text>
        </View>
      ) : (
        <ScrollView 
          className="flex-1 pt-5"
          showsVerticalScrollIndicator={false} 
          style={Platform.OS === "android" 
            ? { flex: 1, width: "100%", position: "relative", zIndex: 10, paddingHorizontal: 18 } 
            : { position: "relative", zIndex: 10, paddingHorizontal: 18 }} // Reduced from 24px to 18px to extend cards by 6px (3px each side)
          contentContainerStyle={Platform.OS === "android" ? { flexGrow: 1 } : undefined}
        >
          {routeHistory.map((route, index) => {
            const isLatest = route.id === latestRouteId;
            const isExpanded = expandedRouteId === route.id;
            const isActive = expandedRouteId === route.id;
            const isDimmed = expandedRouteId !== null && expandedRouteId !== route.id;
            
            // Get or create animation value for this card
            if (!dimAnimations.has(route.id)) {
              dimAnimations.set(route.id, new Animated.Value(1));
            }
            const dimAnimated = dimAnimations.get(route.id)!;

            return (
              <Animated.View
                key={route.id}
                style={{
                  opacity: dimAnimated,
                  marginBottom: 12,
                }}
              >
                <Pressable
                  onPress={() => toggleExpand(route.id)}
                  className="rounded-md p-5"
                  style={{ 
                    position: "relative", 
                    overflow: "visible",
                    backgroundColor: "#1A1B1D" // Solid blue-tinted gray for all cards
                  }}
                  accessibilityElementsHidden={isDimmed}
                  importantForAccessibility={isDimmed ? "no-hide-descendants" : "auto"}
                >
                  {/* Dimming overlay */}
                  {isDimmed && (
                    <View
                      pointerEvents="none"
                      style={[
                        StyleSheet.absoluteFillObject,
                        {
                          backgroundColor: "rgba(0,0,0,0.18)",
                          borderRadius: 16,
                        },
                      ]}
                    />
                  )}
                {/* Route Header */}
                <View className="flex-row items-start mb-3">
                  <View
                    style={{
                      backgroundColor: "#2C2C2C",
                      width: 32,
                      height: 32,
                      borderRadius: 6, // Square with rounded corners (changed from 16 which was a circle)
                      alignItems: "center",
                      justifyContent: "center",
                      marginRight: 12,
                    }}
                  >
                    <Text style={{ color: activeColor, fontSize: 16.1, fontWeight: "bold", textAlign: "center", width: "100%", marginLeft: -2 }}> {/* 15% larger: 14 * 1.15 = 16.1, shifted left 2px for centering */}
                      {route.addressCount}
                    </Text>
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-lg font-bold mb-1">
                      {/* Show order numbers with bullet separator if available, otherwise show first address or route name */}
                      {route.orderNumbers && route.orderNumbers.length > 0
                        ? `${route.orderNumbers.length === 1 ? "Order" : "Orders"} ${route.orderNumbers.map((num) => `${num}`).join(" • ")}`
                        : route.addresses && route.addresses.length > 0
                        ? route.addresses[0].address.split(",")[0] // Show first address if no order numbers
                        : route.name}
                    </Text>
                    <View className="flex-row items-center">
                      <Text className="text-[#7A7F8A] text-sm">
                        {format(
                          route.completedAt || route.createdAt,
                          "MMM d, yyyy"
                        )}
                      </Text>
                      <Text className="text-[#7A7F8A] text-sm" style={{ marginHorizontal: 4 }}>
                        —
                      </Text>
                      <Text className="text-[#7A7F8A] text-sm">
                        {format(
                          route.completedAt || route.createdAt,
                          "h:mm a"
                        )}
                      </Text>
                    </View>
                  </View>
                  <View className="flex-row items-center">
                    {/* Tip Total - shown when collapsed - Only show if showTips is enabled */}
                    {showTips && (() => {
                      const routeTotalTip = calculateRouteTotalTip(route);
                      const tipOpacityAnimated = tipTotalOpacityAnimations.has(route.id)
                        ? tipTotalOpacityAnimations.get(route.id)!
                        : new Animated.Value(isExpanded ? 0 : 1);
                      
                      if (routeTotalTip > 0) {
                        return (
                          <Animated.View
                            style={{
                              opacity: tipOpacityAnimated,
                              marginRight: 8,
                            }}
                          >
                            <Text
                              className="font-bold"
                              style={{ color: activeColor, fontSize: 16 }}
                            >
                              ${Math.round(routeTotalTip)}
                            </Text>
                          </Animated.View>
                        );
                      }
                      return null;
                    })()}
                    <Ionicons
                      name={isExpanded ? "chevron-up" : "chevron-down"}
                      size={20}
                      color={activeColor}
                    />
                  </View>
                </View>

                {/* Stats Row */}
                <View className="flex-row items-center mb-3 flex-wrap">
                  <View className="flex-row items-center mr-4 mb-2">
                    <Ionicons name="location" size={18} color={activeColor} />
                    <Text className="text-[#9CA3AF] text-base ml-1 font-medium">
                      {route.addressCount} Stops
                    </Text>
                    {/* Bullet point before ETA */}
                    {routeETAs.get(route.id) !== null && routeETAs.get(route.id) !== undefined && (
                      <>
                        <Text className="text-[#9CA3AF] text-base mx-2">•</Text>
                        {/* ETA Chip */}
                        <View className="rounded-md px-2 py-1 flex-row items-center" style={{ backgroundColor: "rgba(255, 255, 255, 0.05)" }}>
                          <Ionicons name="time-outline" size={14} color="#7A7F8A" />
                          <Text className="text-xs ml-1 font-bold" style={{ color: "#7A7F8A" }}>
                            {formatEstimatedDuration(routeETAs.get(route.id)!)}
                          </Text>
                        </View>
                      </>
                    )}
                    {/* Bullet point before emojis */}
                    {(() => {
                      // Collect emojis in order of addresses (preserving order number sequence)
                      const orderedEmojis: string[] = [];
                      if (route.addresses && route.addresses.length > 0) {
                        route.addresses.forEach((addr) => {
                          // Parse instructions to check dontKnockOrRing flag
                          const instructions = addr.instructions || parseDeliveryInstructions(
                            addr.notes ?? addr.originalInstructions,
                            addr.specialInstructions,
                            addr.originalInstructions
                          );
                          // Combine notes and specialInstructions into a single string
                          const combinedText = `${addr.originalInstructions || addr.notes || ''} ${addr.specialInstructions || ''}`.trim();
                          let emojis: string[] = [];
                          if (combinedText) {
                            emojis = getInstructionEmojisFromString(combinedText);
                          }
                          // Also check parsed instructions object for dontKnockOrRing (catches more variations)
                          if (instructions.dontKnockOrRing && !emojis.includes('🔇')) {
                            // Insert 🔇 at the beginning if not already present (highest priority)
                            emojis = ['🔇', ...emojis].slice(0, 3); // Max 3 emojis
                          }
                          // Add all emojis from this address to maintain order
                          orderedEmojis.push(...emojis);
                        });
                      }

                      if (orderedEmojis.length > 0) {
                        return (
                          <>
                            <Text className="text-[#9CA3AF] text-base mx-2">•</Text>
                            <View className="flex-row items-center flex-wrap">
                              {orderedEmojis.map((emoji, idx) => (
                                <Text key={idx} className="text-lg mr-1">
                                  {emoji}
                                </Text>
                              ))}
                            </View>
                          </>
                        );
                      }
                      return null;
                    })()}
                  </View>
                </View>

                {/* Miles Chips Row - Always visible for most recent route, even when collapsed - Only show if trackMileage is enabled */}
                {trackMileage && isLatest && !isExpanded && route.addresses && route.addresses.length > 0 && (() => {
                  const chips = route.addresses
                    .filter((addr) => {
                      // Filter out completed stops
                      if (addr.isCompleted) {
                        return false;
                      }
                      // Get distance from routeDistances store
                      const distance = getStopDistance(route.id, addr.id);
                      return distance !== null && distance !== undefined;
                    })
                    .map((addr) => {
                      // Get distance from routeDistances store
                      const distance = getStopDistance(route.id, addr.id);
                      return (
                        <View key={addr.id} className="rounded-md flex-row items-center" style={{ backgroundColor: "rgba(255, 255, 255, 0.05)", paddingHorizontal: 6.8, paddingVertical: 3.4 }}>
                          <Text className="font-bold" style={{ color: "#7A7F8A", fontSize: 10.2 }}>
                            {distance!.toFixed(1)}mi
                          </Text>
                        </View>
                      );
                    });
                  
                  if (chips.length === 0) {
                    return null;
                  }
                  
                  return (
                    <View className="mb-3">
                      <View className="flex-row items-center flex-wrap" style={{ gap: 8 }}>
                        {chips}
                      </View>
                    </View>
                  );
                })()}

                {/* Expanded Content */}
                {isExpanded && (
                  <AnimatedReanimated.View
                    layout={Layout.springify().damping(18).stiffness(180)}
                    entering={FadeIn.duration(150)}
                    exiting={FadeOut.duration(120)}
                  >
                    {/* Full-width divider above addresses */}
                    <View
                      style={{
                        height: 1,
                        backgroundColor: "rgba(156, 163, 175, 0.2)", // Grey with no saturation
                        marginLeft: -18, // Negative margin to extend to card left edge (reduced by 2px)
                        marginRight: -18, // Negative margin to extend to card right edge (reduced by 2px)
                        marginTop: 12,
                        marginBottom: 12,
                      }}
                    />
                    <View className="pt-3">
                      {/* Address List */}
                    {route.addresses && route.addresses.length > 0 ? (
                      <>
                        {route.addresses.map((addr, idx) => {
                          // Parse instructions
                          const instructions = addr.instructions || parseDeliveryInstructions(
                            addr.notes ?? addr.originalInstructions,
                            addr.specialInstructions,
                            addr.originalInstructions
                          );
                          const subtitle = formatInstructionSubtitle(instructions);

                          // Get emojis from notes string using new parser
                          const combinedText = `${addr.originalInstructions || addr.notes || ''} ${addr.specialInstructions || ''}`.trim();
                          let emojis = combinedText ? getInstructionEmojisFromString(combinedText) : [];
                          
                          // Also check parsed instructions object for dontKnockOrRing (catches more variations)
                          if (instructions.dontKnockOrRing && !emojis.includes('🔇')) {
                            // Insert 🔇 at the beginning if not already present (highest priority)
                            emojis = ['🔇', ...emojis].slice(0, 3); // Max 3 emojis
                          }

                          // Format order number (handles auto-assigned negative numbers)
                          const orderNumber = formatOrderNumber(addr.orderNumber);

                          // Auto-scale font size based on digit count (or "-" character)
                          const orderNumberStr = String(orderNumber);
                          const digits = orderNumberStr === "-" ? 1 : orderNumberStr.length;
                          const baseFontSize = 18;
                          let fontSize = baseFontSize;
                          if (digits >= 4) {
                            fontSize = Math.round(baseFontSize * 0.68); // ~12pt for 4+ digits
                          } else if (digits >= 3) {
                            fontSize = Math.round(baseFontSize * 0.78); // ~14pt for 3 digits
                          }
                          const letterSpacing = digits >= 3 ? -0.5 : 0;

                          return (
                            <View key={addr.id}>
                              {/* Separator line between stops (not before first or after last) */}
                              {idx > 0 && (
                                <View
                                  style={{
                                    alignItems: "center",
                                    marginTop: 8, // Added padding above divider (was -6)
                                    marginBottom: 12,
                                    paddingHorizontal: 3,
                                  }}
                                >
                                  <View
                                    style={{
                                      height: 1,
                                      width: "75%", // 25% longer (was 60%)
                                      backgroundColor: "rgba(156, 163, 175, 0.12)", // Grey with no saturation
                                    }}
                                  />
                                </View>
                              )}
                              <Pressable
                                onPress={(e) => {
                                  e.stopPropagation();
                                  handleAddressPress(route.id, addr, e);
                                }}
                                className="flex-row items-start mb-3"
                                accessible={true}
                                accessibilityLabel={`Order ${orderNumber}, ${getDisplayNameForAddress(addr.address)}${subtitle ? ", " + subtitle : ""}`}
                                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                              >
                              {/* Blue Circular Badge for Order Number + Mile Chip */}
                              <View style={{ marginRight: 14, marginTop: 2, alignItems: "center" }}>
                                {/* Blue Rounded Square Badge for Order Number */}
                                <View
                                  style={{
                                    width: 47,
                                    height: 47,
                                    borderRadius:3,
                                    backgroundColor: activeColor,
                                    alignItems: "center",
                                    justifyContent: "center",
                                    paddingHorizontal: 2, // Small inset for text breathing room
                                    // Theme glow effect
                                    shadowColor: activeColor,
                                    shadowOffset: { width: 0, height: 0 },
                                    shadowOpacity: 0.5,
                                    shadowRadius: 8,
                                    elevation: 6,
                                  }}
                                  accessible={true}
                                  accessibilityLabel={`Order ${orderNumber}`}
                                >
                                  <Text
                                    style={{
                                      fontSize: fontSize,
                                      fontWeight: "800",
                                      color: "#FFFFFF", // White text on blue background
                                      textAlign: "center",
                                      includeFontPadding: false,
                                      letterSpacing: letterSpacing,
                                    }}
                                    numberOfLines={1}
                                    adjustsFontSizeToFit={true}
                                    minimumFontScale={0.6}
                                  >
                                    {orderNumber}
                                  </Text>
                                </View>
                                {/* Distance Chip - shown only for most recent route, under order number */}
                                {isLatest && (() => {
                                  // Hide chip for completed stops or when distance is unavailable
                                  if (addr.isCompleted) {
                                    return null;
                                  }
                                  
                                  // Get distance from routeDistances store
                                  const distance = getStopDistance(route.id, addr.id);
                                  
                                  if (distance !== null && distance !== undefined) {
                                    return (
                                      <View className="mt-1.5">
                                        <View className="rounded-md flex-row items-center" style={{ backgroundColor: "rgba(255, 255, 255, 0.05)", paddingHorizontal: 6.8, paddingVertical: 3.4 }}>
                                          <Text className="font-bold" style={{ color: "#7A7F8A", fontSize: 10.2 }}>
                                            {distance.toFixed(1)}mi
                                          </Text>
                                        </View>
                                      </View>
                                    );
                                  }
                                  return null;
                                })()}
                              </View>

                              <View className="flex-1">
                                <View className="flex-row items-center">
                                  {/* Address - 50% larger (was text-sm/14pt, now 20.5pt) */}
                                  <View style={{ flex: 1 }}>
                                    <Text
                                      className="text-white font-medium"
                                      style={{ fontSize: 20.5 }}
                                      numberOfLines={2}
                                      ellipsizeMode="tail"
                                    >
                                      {getDisplayNameForAddress(addr.address)}
                                    </Text>
                                  </View>
                                  {/* Visual indicators - outside animation, aligned to right - Only show if showTips is enabled */}
                                  {showTips && addr.tipAmount !== undefined && addr.tipAmount !== null && (
                                    <View className="flex-row items-center ml-2">
                                      <Text 
                                        style={{ 
                                          color: addr.tipAmount === 0 ? "#9CA3AF" : activeColor, 
                                          fontSize: 18.4,
                                          fontWeight: "600"
                                        }}
                                      >
                                        ${Math.round(addr.tipAmount)}
                                      </Text>
                                    </View>
                                  )}
                                </View>
                                {/* Customer Name with Call Button - Display under address, above instructions */}
                                {(() => {
                                    const formattedName = formatCustomerName(addr.customerName);
                                    // Check for phone number in both locations
                                    const phoneNumber = addr.phone || addr.instructions?.phone;
                                    const hasPhone = isLatest && phoneNumber;
                                    
                                    // Check if delivery instructions explicitly request a call
                                    // Only show call button if customer explicitly requests to be called
                                    const notesLower = (addr.notes || "").toLowerCase();
                                    const specialInstructionsLower = (addr.specialInstructions || "").toLowerCase();
                                    const combinedText = `${notesLower} ${specialInstructionsLower}`;
                                    
                                    const requestsCall = 
                                      instructions.callOnArrival ||
                                      combinedText.includes("please call") ||
                                      combinedText.includes("call on arrival") ||
                                      combinedText.includes("call me");
                                    
                                    if (!formattedName && !(hasPhone && requestsCall)) return null;
                                    
                                    return (
                                      <View className="flex-row items-center" style={{ marginTop: 2, overflow: "visible" }}> {/* Reduced from mt-2 (8px) to 2px */}
                                        {/* Contact Button - Only for recent trip and only if customer has phone number */}
                                        {hasPhone && (
                                          <Pressable
                                            onPress={async (e) => {
                                              e.stopPropagation();
                                              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                              // Clean phone number (remove dashes, spaces, parentheses)
                                              const cleanPhone = phoneNumber.replace(/\D/g, "");
                                              
                                              // Show action sheet for call/text choice
                                              if (Platform.OS === "ios") {
                                                ActionSheetIOS.showActionSheetWithOptions(
                                                  {
                                                    options: ["Cancel", "Call", "Text"],
                                                    cancelButtonIndex: 0,
                                                  },
                                                  async (buttonIndex) => {
                                                    if (buttonIndex === 1) {
                                                      // Call
                                                      const phoneUrl = `tel:${cleanPhone}`;
                                                      try {
                                                        const canOpen = await Linking.canOpenURL(phoneUrl);
                                                        if (canOpen) {
                                                          await Linking.openURL(phoneUrl);
                                                        } else {
                                                          Alert.alert("Error", "Cannot make phone call");
                                                        }
                                                      } catch (error) {
                                                        Alert.alert("Error", "Failed to make phone call");
                                                      }
                                                    } else if (buttonIndex === 2) {
                                                      // Text
                                                      const smsUrl = `sms:${cleanPhone}`;
                                                      try {
                                                        const canOpen = await Linking.canOpenURL(smsUrl);
                                                        if (canOpen) {
                                                          await Linking.openURL(smsUrl);
                                                        } else {
                                                          Alert.alert("Error", "Cannot send text message");
                                                        }
                                                      } catch (error) {
                                                        Alert.alert("Error", "Failed to send text message");
                                                      }
                                                    }
                                                  }
                                                );
                                              } else {
                                                // Android/fallback: Use Alert
                                                Alert.alert(
                                                  "Contact Customer",
                                                  "Choose an option",
                                                  [
                                                    { text: "Cancel", style: "cancel" },
                                                    {
                                                      text: "Call",
                                                      onPress: async () => {
                                                        const phoneUrl = `tel:${cleanPhone}`;
                                                        try {
                                                          const canOpen = await Linking.canOpenURL(phoneUrl);
                                                          if (canOpen) {
                                                            await Linking.openURL(phoneUrl);
                                                          } else {
                                                            Alert.alert("Error", "Cannot make phone call");
                                                          }
                                                        } catch (error) {
                                                          Alert.alert("Error", "Failed to make phone call");
                                                        }
                                                      },
                                                    },
                                                    {
                                                      text: "Text",
                                                      onPress: async () => {
                                                        const smsUrl = `sms:${cleanPhone}`;
                                                        try {
                                                          const canOpen = await Linking.canOpenURL(smsUrl);
                                                          if (canOpen) {
                                                            await Linking.openURL(smsUrl);
                                                          } else {
                                                            Alert.alert("Error", "Cannot send text message");
                                                          }
                                                        } catch (error) {
                                                          Alert.alert("Error", "Failed to send text message");
                                                        }
                                                      },
                                                    },
                                                  ]
                                                );
                                              }
                                            }}
                                            className="rounded-full items-center justify-center active:opacity-70 mr-2"
                                            style={{
                                              width: 28, // w-7 = 28px, keeping same for spacing
                                              height: 28, // h-7 = 28px, keeping same for spacing
                                              backgroundColor: "transparent",
                                              borderWidth: 1,
                                              borderColor: "#4A4F58",
                                              overflow: "visible", // Allow Lottie to overlap
                                              // Add glow effect if call is requested
                                              ...(requestsCall && {
                                                shadowColor: activeColor,
                                                shadowOffset: { width: 0, height: 0 },
                                                shadowOpacity: 0.6,
                                                shadowRadius: 8,
                                                elevation: 8,
                                              }),
                                            }}
                                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                            accessibilityLabel="Contact customer"
                                            accessibilityRole="button"
                                          >
                                            <AppLottie
                                              source={require("../../assets/lotties/call.json")}
                                              size={26}
                                              loop={true}
                                              autoPlay={true}
                                              style={{
                                                position: "absolute", // Allow overlap
                                              }}
                                            />
                                          </Pressable>
                                        )}
                                        {formattedName && (
                                          <Text
                                            className="text-[#9CA3AF]"
                                            style={{ fontSize: 16.1, opacity: 0.7 }} // Scaled up 15% from 14 (14 * 1.15 = 16.1)
                                            numberOfLines={1}
                                          >
                                            {formattedName}
                                          </Text>
                                        )}
                                      </View>
                                    );
                                  })()}
                                {/* QuickTip Stats with Total */}
                                {(() => {
                                  const stats = getTipStats(addr.address, addr.apartmentNumber);
                                  const hasTotal = addr.total !== undefined && addr.total !== null;
                                  const hasStats = stats !== null;
                                  
                                  // Check for gate code - from vault OR from address instructions
                                  const vaultEntry = getVaultEntryForAddress(addr.address);
                                  const hasVaultGateCode = vaultEntry && vaultEntry.gateCodes && vaultEntry.gateCodes.length > 0;
                                  const hasAddressGateCode = addr.gateCode && addr.gateCode.trim().length > 0;
                                  const hasGateCode = hasVaultGateCode || hasAddressGateCode;
                                  
                                  // Determine which gate code to show (vault takes priority, then address)
                                  const gateCodeToShow = hasVaultGateCode 
                                    ? vaultEntry!.gateCodes[0] 
                                    : (hasAddressGateCode ? addr.gateCode : null);
                                  
                                  if (!hasTotal && !hasStats) return null;
                                  
                                  const avgTip = stats?.avgTip !== null && stats?.avgTip !== undefined ? stats.avgTip : null;
                                  
                                  return (
                                    <View className="flex-row items-center mt-2">
                                      {/* DUE chip for cash orders - appears first, before Avg tip */}
                                      {hasTotal && addr.isCash && (
                                        <>
                                          <View 
                                            className="rounded px-1 py-0.5 mr-2"
                                            style={{ 
                                              backgroundColor: '#FF6B35', // Orange background
                                            }}
                                          >
                                            <Text style={{ fontSize: 11, fontWeight: '700' }}>
                                              <Text style={{ fontWeight: '900', color: '#FFFFFF' }}>DUE:</Text> <Text style={{ color: '#FFFFFF' }}>{formatMoney(addr.total)}</Text>
                                            </Text>
                                          </View>
                                          {hasStats && <Text className="text-[#9CA3AF] text-xs mr-1">•</Text>}
                                        </>
                                      )}
                                      <Text className="text-[#9CA3AF] text-xs" numberOfLines={1} ellipsizeMode="tail" style={{ flexShrink: 1 }}>
                                        {hasTotal && !addr.isCash && (
                                          <>
                                            <Text style={{
                                              color: '#9CA3AF',
                                              fontWeight: '400',
                                            }}>
                                              Total:
                                            </Text>{' '}
                                            <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>{formatMoney(addr.total)}</Text>
                                            {hasStats && '  •  '}
                                          </>
                                        )}
                                        {hasStats && (
                                          <>
                                            {stats.isBuildingFallback && (
                                              <Text style={{ color: '#9CA3AF', fontSize: 10 }}>Bldg Avg </Text>
                                            )}
                                            Avg{' '}
                                            {avgTip !== null && avgTip !== undefined ? (
                                              <Text style={{ color: activeColor }}>{formatMoney(avgTip)}</Text>
                                            ) : (
                                              <Text>N/A</Text>
                                            )}
                                            {'  •  '}
                                            {!hasGateCode && (
                                              // Show visits if no gate code
                                              <Text>Visits <Text>{stats.visits}</Text></Text>
                                            )}
                                          </>
                                        )}
                                      </Text>
                                      {hasGateCode && (
                                        // Show gate code chip inline after the text (from vault OR address instructions)
                                        <View style={{ backgroundColor: activeColor, borderRadius: 4, paddingHorizontal: 4, paddingVertical: 2, marginLeft: 4 }}>
                                          <Text style={{ color: '#0F1112', fontSize: 11, fontWeight: '900' }}>
                                            {gateCodeToShow}
                                          </Text>
                                        </View>
                                      )}
                                    </View>
                                  );
                                })()}
                                {(() => {
                                  const fullInstructions = (addr.originalInstructions || addr.notes || "").trim();
                                  const hasInstructions = fullInstructions.length > 0;
                                  if (!subtitle && !addr.apartmentNumber && emojis.length === 0) return null;
                                  return (
                                    <Pressable
                                      onPress={(e) => {
                                        e.stopPropagation();
                                        if (!hasInstructions) return;
                                        openInstructionSheet(fullInstructions);
                                      }}
                                      disabled={!hasInstructions}
                                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                      style={{ opacity: hasInstructions ? 1 : 0.6 }}
                                    >
                                      <View>
                                        {/* Instruction subtitle - 50% larger (was text-xs/12pt, now 18pt) */}
                                        {subtitle && (
                                          <Text
                                            className="text-[#9CA3AF] mt-1"
                                            style={{ fontSize: 18, opacity: 0.7 }}
                                            numberOfLines={1}
                                          >
                                            {subtitle}
                                          </Text>
                                        )}
                                        {addr.apartmentNumber && !instructions.aptOrUnit && (
                                          <Text className="mt-0.5" style={{ fontSize: 18, fontWeight: '700', color: activeColor }}>
                                            {addr.apartmentNumber}
                                          </Text>
                                        )}
                                        {/* Bottom-right emoji row */}
                                        {emojis.length > 0 && (
                                          <View className="flex-row mt-0.5">
                                            {emojis.map((emoji, emojiIdx) => (
                                              <Text key={emojiIdx} className="text-lg mr-1">
                                                {emoji}
                                              </Text>
                                            ))}
                                          </View>
                                        )}
                                      </View>
                                    </Pressable>
                                  );
                                })()}
                              </View>
                            </Pressable>
                            </View>
                          );
                        })}
                      </>
                    ) : (
                      <View className="py-4">
                        <Text className="text-[#9CA3AF] text-sm text-center">
                          Address details not available for this route
                        </Text>
                      </View>
                    )}

                      {/* Action Buttons - Circular Icons */}
                      <View className="mt-4 flex-row justify-end items-center">
                        <Pressable
                          onPress={async (e: GestureResponderEvent) => {
                            e.stopPropagation();
                            await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                            if (route.imageUri) {
                              // Verify the image file exists before trying to display it
                              try {
                                const fileInfo = await FileSystem.getInfoAsync(route.imageUri);
                                if (fileInfo.exists) {
                                  setViewingPhoto(route.imageUri);
                                } else {
                                  Alert.alert("No Photo", "The photo for this order is no longer available.");
                                }
                              } catch (error) {
                                // If we can't check, try to display anyway (might be a valid URI)
                                setViewingPhoto(route.imageUri);
                              }
                            } else {
                              // Show alert if no photo available
                              Alert.alert("No Photo", "No photo is available for this order.");
                            }
                          }}
                          className="rounded-full w-11 h-11 items-center justify-center active:opacity-70"
                          style={{
                            backgroundColor: "transparent",
                            borderWidth: 1,
                            borderColor: "#4A4F58", // Darkened grey border
                          }}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityLabel="View uploaded photo"
                          accessibilityRole="button"
                        >
                          <Ionicons name="receipt" size={20} color="#757A83" />
                        </Pressable>
                        <View className="w-3" />
                        <Pressable
                          onPress={async (e: GestureResponderEvent) => {
                            e.stopPropagation();
                            await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                            handleOpenRoute(route.mapUrl, route.addresses);
                          }}
                          className="rounded-full w-11 h-11 items-center justify-center active:opacity-70"
                          style={{
                            backgroundColor: "transparent",
                            borderWidth: 1,
                            borderColor: "#4A4F58", // Darkened grey border
                          }}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityLabel="Reopen in Maps"
                          accessibilityRole="button"
                        >
                          <Ionicons name="navigate" size={20} color="#9CA3AF" />
                        </Pressable>
                        <View className="w-3" />
                        <Pressable
                          onPress={async (e: GestureResponderEvent) => {
                            e.stopPropagation();
                            await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                            confirmDeleteRoute(route);
                          }}
                          className="rounded-full w-11 h-11 items-center justify-center active:opacity-70"
                          style={{
                            backgroundColor: "transparent",
                            borderWidth: 1,
                            borderColor: "#4A4F58", // Darkened grey border
                          }}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityLabel="Delete route"
                          accessibilityRole="button"
                        >
                          <Ionicons name="trash" size={20} color="#757A83" />
                        </Pressable>
                      </View>
                    </View>
                  </AnimatedReanimated.View>
                )}
                </Pressable>
              </Animated.View>
            );
          })}
          <View className="h-6" />
        </ScrollView>
      )}

      {/* Toast Notification */}
      {toastVisible && (
        <Animated.View
          style={{
            position: "absolute",
            bottom: insets.bottom + 20,
            left: 0,
            right: 0,
            opacity: toastOpacity,
            alignItems: "center",
            paddingHorizontal: 20,
          }}
        >
          {Platform.OS === "ios" ? (
            <BlurView intensity={80} tint="dark" style={{ borderRadius: 20, overflow: "hidden" }}>
              <View
                style={{
                  backgroundColor: "rgba(18, 24, 18, 0.6)",
                  borderWidth: 1,
                  borderColor: "rgba(107, 155, 212, 0.12)",
                  borderRadius: 20,
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  flexDirection: "row",
                  alignItems: "center",
                }}
              >
                <Ionicons name="checkmark-circle" size={20} color={activeColor} />
                <Text className="text-sm font-bold ml-2" style={{ color: activeColor }}>Deleted</Text>
              </View>
            </BlurView>
          ) : (
            <View
              style={{
                backgroundColor: "rgba(18, 24, 18, 0.85)",
                borderWidth: 1,
                borderColor: "rgba(107, 155, 212, 0.12)",
                borderRadius: 20,
                paddingHorizontal: 16,
                paddingVertical: 12,
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              <Ionicons name="checkmark-circle" size={20} color={activeColor} />
              <Text className="text-sm font-bold ml-2" style={{ color: activeColor }}>Deleted</Text>
            </View>
          )}
        </Animated.View>
      )}

      {/* Instruction Popover */}
      <BottomSheetModal
        ref={instructionSheetRef}
        snapPoints={instructionSnapPoints}
        enablePanDownToClose
        enableDismissOnClose
        backdropComponent={(props) => (
          <BottomSheetBackdrop
            {...props}
            disappearsOnIndex={-1}
            appearsOnIndex={0}
            opacity={0.5}
          />
        )}
        onDismiss={() => setInstructionSheetText(null)}
        backgroundStyle={{ backgroundColor: "#1A1B1D" }}
        handleIndicatorStyle={{ backgroundColor: activeColor }}
        bottomInset={insets.bottom}
        android_keyboardInputMode="adjustResize"
      >
        <BottomSheetView style={{ flex: 1, paddingBottom: insets.bottom }}>
          <View style={{ paddingHorizontal: 16, paddingTop: 12, flex: 1 }}>
            <View className="flex-row items-center justify-between mb-3">
              <Text className="text-white font-semibold" style={{ fontSize: 18 }}>
                Delivery Instructions
              </Text>
              <Pressable
                onPress={closeInstructionSheet}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                className="active:opacity-70"
              >
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </Pressable>
            </View>
            <ScrollView
              style={{ flex: 1 }}
              showsVerticalScrollIndicator={true}
              contentContainerStyle={{ paddingBottom: 20 }}
            >
              <Text className="text-[#E5E7EB]" style={{ fontSize: 16, lineHeight: 22 }}>
                {instructionSheetText || "No instructions provided."}
              </Text>
            </ScrollView>
          </View>
        </BottomSheetView>
      </BottomSheetModal>

      {/* Stats Modal */}
      <StatsScreen visible={showStatsModal} onClose={() => setShowStatsModal(false)} />

      {/* Delivery Details Bottom Sheet */}
      <BottomSheetModal
        ref={bottomSheetRef}
        snapPoints={["85%", "95%", "100%"]}
        enablePanDownToClose
        enableDismissOnClose
        enableContentPanningGesture={false}
        android_keyboardInputMode="adjustResize"
        keyboardBehavior="extend"
        keyboardBlurBehavior="restore"
        backgroundStyle={{ backgroundColor: "#1A1B1D" }} // Solid blue-tinted gray
        handleIndicatorStyle={{ backgroundColor: activeColor }}
        onDismiss={handleCloseSheet}
        backdropComponent={(props) => (
          <BottomSheetBackdrop
            {...props}
            disappearsOnIndex={-1}
            appearsOnIndex={0}
            opacity={0.5}
          />
        )}
      >
        <BottomSheetView style={{ flex: 1 }}>
          <View className="flex-1">
            {/* Header */}
            <View className="flex-row items-center justify-between px-6 pt-4 pb-3" style={{ backgroundColor: 'transparent', zIndex: 1, position: 'relative' }}>
              {showTips ? (
                <Pressable
                  onPress={() => setIsCash(!isCash)}
                  className="flex-row items-center active:opacity-70"
                  style={{ marginTop: 6 }}
                >
                  <View
                    className="border rounded"
                    style={{
                      width: 25, // 25% larger: 20 * 1.25 = 25
                      height: 25, // 25% larger: 20 * 1.25 = 25
                      borderColor: isCash ? activeColor : "#9CA3AF",
                      borderWidth: 1,
                      backgroundColor: isCash ? activeColor : "transparent",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {isCash && (
                      <Text style={{ color: "#0F1112", fontSize: 18, fontWeight: "900" }}>$</Text>
                    )}
                  </View>
                  <Text className="text-[#9CA3AF] ml-2" style={{ fontSize: 17.5 }}>Cash Tip</Text>
                </Pressable>
              ) : (
                <View style={{ marginTop: 6 }} />
              )}
              <Pressable
                onPress={handleCloseSheet}
                className="items-center justify-center active:opacity-70"
                style={{ marginTop: 6 }}
              >
                <Ionicons name="close" size={26} color="#FFFFFF" />
              </Pressable>
            </View>
            
            {/* Tip Menu */}
            {showTipMenu && editingAddress && (
              <>
                <Pressable
                  onPress={() => setShowTipMenu(false)}
                  className="absolute inset-0 z-40"
                  style={{ backgroundColor: 'transparent' }}
                />
                <View className="absolute top-16 left-6 bg-[#1A1A1A] border rounded-md z-50" style={{ minWidth: 200, borderColor: hexToRgba(activeColor, 0.2) }}>
                  <Pressable
                    onPress={handleClearTipHistory}
                    className="px-4 py-3 border-b active:opacity-70" style={{ borderBottomColor: hexToRgba(activeColor, 0.1) }}
                  >
                    <Text className="text-white font-medium">Clear Tip History</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setShowTipMenu(false)}
                    className="px-4 py-3 active:opacity-70"
                  >
                    <Text className="text-white font-medium">Cancel</Text>
                  </Pressable>
                </View>
              </>
            )}

            {/* KeyboardAvoidingView wraps scrollable content */}
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={{ flex: 1 }}
              keyboardVerticalOffset={0}
            >
              {/* Scrollable Content Area - accounts for footer height */}
              <ScrollView 
                ref={scrollViewRef}
                showsVerticalScrollIndicator={false}
                className="px-6"
                style={{ flex: 1 }}
                contentContainerStyle={{ paddingBottom: 140, marginTop: -8, paddingTop: 15 }}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="interactive"
                nestedScrollEnabled={true}
              >
                {/* Hero Tip Section - Only show if showTips is enabled */}
                {showTips && (
                  <View className="mb-6 items-center" style={{ position: 'relative', zIndex: 10 }}>
                    <Text className="text-3xl font-bold mb-3" style={{ color: activeColor, position: 'relative', zIndex: 10 }}>Tip</Text>
                    <View className="bg-white/5 rounded-xl p-5 mb-4" style={{ width: "44.625%" }}>
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", width: "100%" }}>
                        <View style={{ flexDirection: "row", alignItems: "center" }}>
                          <Text className="text-white text-5xl font-bold" style={{ color: "#6B7280", fontSize: 45, fontWeight: "700" }}>$</Text>
                          <AnimatedTextInput
                            ref={tipInputRef}
                            value={tipAmount}
                            onChangeText={handleTipAmountChange}
                            placeholder="0.00"
                            placeholderTextColor="#7A7F8A"
                            keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
                            keyboardType="decimal-pad"
                            className="text-white text-5xl font-bold"
                            style={{ 
                              color: "#FFFFFF", 
                              fontSize: 45, 
                              fontWeight: "700", 
                              textAlign: "left", 
                              marginLeft: 0, 
                              minWidth: 60, 
                              maxWidth: 120,
                              paddingLeft: tipPaddingAnim
                            }}
                          />
                        </View>
                      </View>
                    </View>
                    
                    {/* Quick Tip Chips */}
                    <View className="flex-row" style={{ gap: 8 }}>
                      {[0, 3, 4, 5, 6].map((amount) => {
                        const isSelected = tipAmount === amount.toString();
                        return (
                          <Pressable
                            key={amount}
                            onPress={() => handleTipChipPress(amount)}
                            className="flex-1 active:opacity-70"
                            style={{ 
                              paddingVertical: 12,
                              borderRadius: 9999,
                              aspectRatio: 1,
                              justifyContent: "center",
                              alignItems: "center",
                              backgroundColor: isSelected ? activeColor : "#3A3A3A"
                            }}
                          >
                            <Text style={{ 
                              fontSize: 20,
                              fontWeight: "700",
                              color: isSelected ? "#0F1112" : "#FFFFFF"
                            }}>
                              ${amount}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                )}

                {/* Address Field */}
                <View className="mb-4" style={{ position: "relative", zIndex: 10 }}>
                  <Text className="text-xs font-bold mb-2" style={{ color: activeColor }}>Address</Text>
                  <TextInput
                    value={address}
                    onChangeText={handleAddressChange}
                    placeholder="Address"
                    placeholderTextColor="#7A7F8A"
                    className="bg-white/5 rounded-md px-4 py-3 text-white text-base"
                    style={{ color: "#FFFFFF" }}
                    keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
                    multiline
                    textAlignVertical="top"
                    onFocus={() => {
                      if (address.trim().length > 0) {
                        const suggestions = getAddressAutocompleteSuggestions(address, vaultEntries, routeHistory);
                        setAddressAutocompleteSuggestions(suggestions);
                        setShowAddressAutocomplete(suggestions.length > 0);
                      }
                    }}
                    onBlur={() => {
                      // Delay hiding autocomplete to allow selection
                      setTimeout(() => setShowAddressAutocomplete(false), 200);
                    }}
                  />
                  {/* Autocomplete dropdown */}
                  {showAddressAutocomplete && addressAutocompleteSuggestions.length > 0 && (
                    <View
                      className="absolute top-full left-0 right-0 mt-1 bg-[#1A1B1D] rounded-md border border-white/10 max-h-48"
                      style={{
                        zIndex: 1000,
                        elevation: 10, // Android
                      }}
                    >
                      <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                        {addressAutocompleteSuggestions.slice(0, 10).map((suggestion, idx) => (
                          <Pressable
                            key={idx}
                            onPress={() => handleSelectAddressSuggestion(suggestion)}
                            className="px-4 py-3 border-b border-white/5 active:bg-white/5"
                          >
                            <Text className="text-white text-sm" numberOfLines={1}>
                              {suggestion.address}
                            </Text>
                            {suggestion.source === "vault" && (
                              <Text className="text-xs mt-1" style={{ color: activeColor }}>From Vault</Text>
                            )}
                          </Pressable>
                        ))}
                      </ScrollView>
                    </View>
                  )}
                </View>

                {/* Compact Grid Layout */}
                {/* Row 1: Customer (flex:5) + Gate Code (flex:2.5) + Apt/Unit (flex:2.5) */}
                <View className="flex-row gap-3 mb-4" style={{ flexWrap: "nowrap" }}>
                  <View style={{ flex: 5, minWidth: 0, flexShrink: 1 }}>
                    <Text className="text-xs font-bold mb-2" style={{ color: activeColor }}>Customer</Text>
                    <TextInput
                      value={customerName}
                      onChangeText={setCustomerName}
                      placeholder="Name"
                      placeholderTextColor="#7A7F8A"
                      className="bg-white/5 rounded-md px-4 py-3 text-white text-base"
                      style={{ color: "#FFFFFF", minWidth: 0, flexShrink: 1 }}
                      keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
                    />
                  </View>
                  <View style={{ flex: 2.5, minWidth: 0, flexShrink: 1 }}>
                    <Text className="text-xs font-bold mb-2" style={{ color: activeColor }}>Gate Code</Text>
                    <TextInput
                      value={gateCode}
                      onChangeText={setGateCode}
                      placeholder="Gate"
                      placeholderTextColor="#7A7F8A"
                      maxLength={6}
                      className="bg-white/5 rounded-md px-3 py-3 text-white text-base"
                      style={{ color: "#FFFFFF", minWidth: 0, flexShrink: 1 }}
                      keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
                    />
                  </View>
                  <View style={{ flex: 2.5, minWidth: 0, flexShrink: 1 }}>
                    <Text className="text-xs font-bold mb-2" style={{ color: activeColor }}>Apt/Unit</Text>
                    <TextInput
                      value={apartmentNumber}
                      onChangeText={setApartmentNumber}
                      placeholder="Apt"
                      placeholderTextColor="#7A7F8A"
                      className="bg-white/5 rounded-md px-4 py-3 text-white text-base"
                      style={{ color: "#FFFFFF", minWidth: 0, flexShrink: 1 }}
                      keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
                    />
                  </View>
                </View>

                {/* Row 2: Notes (full width) */}
                <View className="mb-4">
                  <Text className="text-xs font-bold mb-2" style={{ color: activeColor }}>Notes</Text>
                  <TextInput
                    value={deliveryNotes}
                    onChangeText={setDeliveryNotes}
                    placeholder=""
                    placeholderTextColor="#7A7F8A"
                    multiline
                    textAlignVertical="top"
                    className="bg-white/5 rounded-md px-4 py-3 text-white text-base"
                    style={{ color: "#FFFFFF", minHeight: 80 }}
                    keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
                    onFocus={() => {
                      // Scroll to show Notes field when keyboard opens
                      setTimeout(() => {
                        scrollViewRef.current?.scrollToEnd({ animated: true });
                      }, 300);
                    }}
                    onBlur={() => {
                      // Auto-scroll back to top after editing notes so "Tip" text remains visible
                      setTimeout(() => {
                        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
                      }, 100);
                    }}
                  />
                </View>
              </ScrollView>
            </KeyboardAvoidingView>

            {/* Fixed Footer - Always pinned at bottom, above safe area */}
            <View 
              className="absolute left-0 right-0 bg-[#1A1A1A] pt-4"
              style={{ 
                bottom: 0,
                paddingBottom: insets.bottom + 40,
                paddingHorizontal: 6,
                zIndex: 10
              }}
            >
                <View className="flex-row items-center justify-between" style={{ paddingHorizontal: 0, gap: 12 }}>
                  <Animated.View
                    style={{
                      transform: [{ scale: routeButtonScale }],
                    }}
                  >
                    <Pressable
                      onPress={handleRoutePress}
                      onPressIn={() => {
                        Animated.spring(routeButtonScale, {
                          toValue: 0.95,
                          useNativeDriver: true,
                          tension: 300,
                          friction: 10,
                        }).start();
                      }}
                      onPressOut={() => {
                        Animated.spring(routeButtonScale, {
                          toValue: 1,
                          useNativeDriver: true,
                          tension: 300,
                          friction: 10,
                        }).start();
                      }}
                      className="items-center justify-center"
                      style={{
                        backgroundColor: "rgba(255, 255, 255, 0.05)", // Same dark grey as blanks (bg-white/5)
                        borderRadius: 8, // More rounded corners
                        paddingTop: 10,
                        paddingBottom: 8,
                        paddingHorizontal: 10,
                        minWidth: 56,
                        minHeight: 56,
                        marginLeft: 16,
                      }}
                    >
                      <Ionicons name="navigate" size={24} color="#9CA3AF" />
                      <Text className="text-[#9CA3AF] text-xs font-medium mt-1">Route</Text>
                    </Pressable>
                  </Animated.View>
                  <Animated.View
                    style={{
                      transform: [{ scale: tipSaveButtonScale }],
                    }}
                  >
                    <Pressable
                      onPressIn={() => {
                        if (!hasChanges) return;
                        setShowTipSaveCheckmark(true);
                        setTipSaveCheckmarkNonce((n: number) => n + 1);
                        setTimeout(() => {
                          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                        }, 600);
                        // Scale down on press (30% faster animation) with text to checkmark transition
                        Animated.parallel([
                          Animated.spring(tipSaveButtonScale, {
                            toValue: 1.01237, // Scale down slightly (15% less reduction)
                            useNativeDriver: true,
                            tension: 430, // Increased from 300 (30% faster: 300 * 1.43 ≈ 430)
                            friction: 10,
                          }),
                          Animated.timing(tipSaveButtonTextOpacity, {
                            toValue: 0,
                            duration: 150, // Fast fade out
                            useNativeDriver: true,
                          }),
                          Animated.timing(tipSaveButtonCheckOpacity, {
                            toValue: 1,
                            duration: 150, // Fast fade in
                            useNativeDriver: true,
                          }),
                        ]).start();
                      }}
                      onPressOut={async () => {
                        if (!hasChanges) return;
                        // Wait 0.1s after checkmark appears before saving
                        setTimeout(async () => {
                          await handleSaveDeliveryDetails();
                        }, 100);
                      }}
                      disabled={!hasChanges}
                      className={`rounded-xl items-center justify-center ${
                        hasChanges ? "" : "bg-[#2A2E33]"
                      }`}
                      style={{ 
                        minWidth: 168, 
                        paddingHorizontal: 20, 
                        paddingTop: 24, 
                        paddingBottom: 24,
                        backgroundColor: hasChanges ? activeColor : "#2A2E33"
                      }}
                    >
                      <Animated.View style={{ position: 'absolute', opacity: tipSaveButtonTextOpacity }}>
                        <Text className={`font-bold ${hasChanges ? "text-[#0F1112]" : "text-[#9CA3AF]"}`} style={{ fontSize: 20, fontWeight: "700" }}>
                          Save
                        </Text>
                      </Animated.View>
                      <Animated.View 
                        style={{ 
                          position: 'absolute', 
                          opacity: tipSaveButtonCheckOpacity,
                          backgroundColor: 'transparent',
                          overflow: 'visible',
                          zIndex: 10
                        }}
                      >
                        {showTipSaveCheckmark && (
                          <View style={{ backgroundColor: 'transparent' }}>
                            <AppLottie
                              key={tipSaveCheckmarkNonce}
                              source={require("../../assets/lotties/checkmark.json")}
                              size={42.5}
                              loop={false}
                              autoPlay={true}
                              renderMode="HARDWARE"
                              style={{ backgroundColor: 'transparent' }}
                            />
                          </View>
                        )}
                      </Animated.View>
                    </Pressable>
                  </Animated.View>
                  <Animated.View
                    style={{
                      transform: [{ scale: logButtonScale }],
                    }}
                  >
                    <Pressable
                      onPress={handleLogPress}
                      onPressIn={() => {
                        Animated.spring(logButtonScale, {
                          toValue: 0.95,
                          useNativeDriver: true,
                          tension: 300,
                          friction: 10,
                        }).start();
                      }}
                      onPressOut={() => {
                        Animated.spring(logButtonScale, {
                          toValue: 1,
                          useNativeDriver: true,
                          tension: 300,
                          friction: 10,
                        }).start();
                      }}
                      className="items-center justify-center"
                      style={{
                        backgroundColor: "rgba(255, 255, 255, 0.05)", // Same dark grey as blanks (bg-white/5)
                        borderRadius: 8, // More rounded corners
                        paddingTop: 10,
                        paddingBottom: 8,
                        paddingHorizontal: 10,
                        minWidth: 56,
                        minHeight: 56,
                        marginRight: 16,
                      }}
                    >
                      <Ionicons name="business" size={24} color="#9CA3AF" />
                      <Text className="text-[#9CA3AF] text-xs font-medium mt-1">Log</Text>
                    </Pressable>
                  </Animated.View>
                </View>
              </View>

              {/* Saved Toast */}
              {savedToastVisible && (
                <View className="absolute top-20 left-0 right-0 items-center z-50">
                  <View className="rounded-full px-6 py-3" style={{ backgroundColor: activeColor }}>
                    <Text className="text-[#0F1112] font-bold">Saved</Text>
                  </View>
                </View>
              )}
          </View>
        </BottomSheetView>
      </BottomSheetModal>

      {/* Photo View Modal */}
      <Modal
        visible={viewingPhoto !== null}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setViewingPhoto(null)}
      >
        <View style={{ flex: 1 }}>
          {/* Blurred Background */}
          <BlurView
            intensity={80}
            tint="dark"
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
            }}
          />
          {/* Semi-transparent overlay */}
          <View
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: "rgba(0, 0, 0, 0.42)", // 30% more transparent (0.6 * 0.7 = 0.42)
            }}
          />
          
          <Pressable
            style={{
              flex: 1,
              justifyContent: "center",
              alignItems: "center",
            }}
            onPress={() => setViewingPhoto(null)}
          >
            {/* Close Button */}
            <Pressable
              onPress={() => setViewingPhoto(null)}
              style={{
                position: "absolute",
                top: insets.top + 16,
                right: 16,
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: "rgba(255, 255, 255, 0.1)",
                justifyContent: "center",
                alignItems: "center",
                zIndex: 10,
              }}
              accessibilityLabel="Close photo"
              accessibilityRole="button"
            >
              <Ionicons name="close" size={24} color="#FFFFFF" />
            </Pressable>

            {/* Photo with Pinch-to-Zoom - prevent tap from closing when tapping on image */}
            {viewingPhoto && (
              <Pressable
                onPress={(e) => e.stopPropagation()}
                style={{ flex: 1, width: "100%", justifyContent: "center", alignItems: "center" }}
              >
                <ScrollView
                  style={{ flex: 1, width: "100%" }}
                  contentContainerStyle={{
                    flex: 1,
                    justifyContent: "center",
                    alignItems: "center",
                  }}
                  maximumZoomScale={3}
                  minimumZoomScale={1}
                  showsHorizontalScrollIndicator={false}
                  showsVerticalScrollIndicator={false}
                  bouncesZoom={true}
                >
                  <Image
                    source={{ uri: viewingPhoto }}
                    style={{
                      width: SCREEN_WIDTH - 32,
                      height: SCREEN_HEIGHT - insets.top - insets.bottom - 64,
                      resizeMode: "contain",
                    }}
                  />
                </ScrollView>
              </Pressable>
            )}
          </Pressable>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
