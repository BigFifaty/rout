import React, { useState, useRef, useEffect, useCallback } from "react";
import { View, Text, Pressable, ScrollView, Alert, GestureResponderEvent, Animated, Modal, DeviceEventEmitter, Platform, StyleSheet, AppState, AccessibilityInfo, Dimensions, TextInput, KeyboardAvoidingView, Keyboard, useColorScheme, Image } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import { useDeliveryStore } from "../state/delivery-store";
import { useVaultStore } from "../state/vault-store";
import { useTipHistoryStore } from "../state/tip-history-store";
import { useSettingsStore } from "../state/settings-store";
import StatsScreen from "./StatsScreen";
import { RouteHistory, DeliveryAddress } from "../types/delivery";
import { format, isThisWeek, differenceInDays, startOfWeek, isToday } from "date-fns";
import * as Linking from "expo-linking";
import { startNavigation } from "../utils/maps";
import { markStopCompleted } from "../services/geofence-service";
import * as Haptics from "expo-haptics";
import { calculateRouteETA, formatEstimatedDuration } from "../utils/eta-calculator";
import { cancelPendingGeocoding } from "../utils/geocoding-service";
import { resetUsageData } from "../utils/data-reset";
import { parseDeliveryInstructions, getInstructionEmojis, formatInstructionSubtitle } from "../utils/instruction-parser";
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
  
  let emojis: string[] = [];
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
  
  // Sanitize: ensure all emojis are valid strings to prevent React Text errors
  const sanitized = emojis.filter((e) => typeof e === "string" && e.trim().length > 0);
  // Replace emojis array with sanitized version
  emojis = sanitized;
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

export default function HistoryScreen() {
  const colorScheme = useColorScheme();
  // TEMP FIX: prevent ReferenceError from missing grid line arrays
  const verticalLines: JSX.Element[] = [];
  const horizontalLines: JSX.Element[] = [];
  const { routeHistory, clearHistory, deleteRouteFromHistory, updateHistoryAddress, resetUsageData: resetStoreData, getStopDistance } = useDeliveryStore();
  const { addEntry, entries: vaultEntries } = useVaultStore();
  const { upsertTip, getTipStats, clearTipsForAddress, clearTipsForRoute, getTodayTipsTotal, entries: tipHistoryEntries } = useTipHistoryStore();
  const { showTips, trackMileage } = useSettingsStore();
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
  const scrollViewRef = useRef<ScrollView>(null);
  const [tipAmount, setTipAmount] = useState("");

  // Handle tip input with 2 decimal place limit
  const handleTipAmountChange = (text: string) => {
    // Remove any non-numeric characters except decimal point
    let cleaned = text.replace(/[^0-9.]/g, '');
    
    // Only allow one decimal point
    const parts = cleaned.split('.');
    if (parts.length > 2) {
      cleaned = parts[0] + '.' + parts.slice(1).join('');
    }
    
    // Re-split after potential modification above
    const finalParts = cleaned.split('.');
    
    // Limit to 2 decimal places
    if (finalParts.length === 2 && finalParts[1].length > 2) {
      cleaned = finalParts[0] + '.' + finalParts[1].substring(0, 2);
    }
    
    setTipAmount(cleaned);
  };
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
  const [showStatsModal, setShowStatsModal] = useState(false);
  const tipPaddingAnim = useRef(new Animated.Value(0)).current;
  
  // Animation values for Save button (tip details menu)
  const tipSaveButtonScale = useRef(new Animated.Value(1.104)).current; // Start at the base scale
  const tipSaveButtonTextOpacity = useRef(new Animated.Value(1)).current; // For text fade out
  const tipSaveButtonCheckOpacity = useRef(new Animated.Value(0)).current; // For checkmark fade in
  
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

  // Grid animation - horizontal pan + delayed fade-in
  const gridPanAnim = useRef(new Animated.Value(0)).current;
  const gridOpacity = useRef(new Animated.Value(0)).current; // Start hidden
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

  // Grid pan animation - infinite horizontal scroll to the LEFT
  useEffect(() => {
    if (reduceMotionEnabled) {
      return; // Don't animate if Reduce Motion is enabled
    }

    const CELL_SIZE = 26; // Grid spacing in pixels
    const DURATION = 15750; // 15.75 seconds

    let gridAnimation: Animated.CompositeAnimation | null = null;

    const startGridAnimation = () => {
      gridPanAnim.setValue(0);
      gridAnimation = Animated.loop(
        Animated.timing(gridPanAnim, {
          toValue: -CELL_SIZE, // Move LEFT (negative direction) exactly one cell width
          duration: DURATION,
          useNativeDriver: true,
          isInteraction: false, // Don't prevent auto-lock
        })
      );
      gridAnimation.start();
    };

    const subscription = AppState.addEventListener("change", (nextAppState) => {
      if (appState.current.match(/inactive|background/) && nextAppState === "active") {
        // App came to foreground - resume animation
        startGridAnimation();
      } else if (nextAppState.match(/inactive|background/)) {
        // App going to background - pause animation
        gridAnimation?.stop();
      }
      appState.current = nextAppState;
    });

    // Start animation initially
    startGridAnimation();

    // Delayed fade-in: wait 600ms, then fade in over 500ms
    setTimeout(() => {
      Animated.timing(gridOpacity, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }).start();
    }, 600);

    return () => {
      gridAnimation?.stop();
      subscription.remove();
    };
  }, [reduceMotionEnabled]);

  const handleOpenRoute = async (mapUrl: string) => {
    try {
      const canOpen = await Linking.canOpenURL(mapUrl);
      if (canOpen) {
        await Linking.openURL(mapUrl);
      } else {
        Alert.alert("Error", "Cannot open Apple Maps");
      }
    } catch (error) {
      Alert.alert("Error", "Failed to open route in Maps");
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
    // Combine notes and specialInstructions for the notes field (instructions)
    const combinedNotes = [address.notes, address.specialInstructions].filter(Boolean).join(" ").trim();
    setDeliveryNotes(combinedNotes || "");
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
    
    // If notes are empty or deleted, default to "meet at door" to show hand wave emoji
    if (!notesText) {
      notesText = "meet at door";
    }
    
    // When notes are edited, update notes field and clear specialInstructions
    // This allows the parser to re-parse from notes and update emojis automatically
    const updates: Partial<DeliveryAddress> = {
      address: newAddress,
      tipAmount: tipValue,
      customerName: customerName.trim() || undefined,
      apartmentNumber: apartmentNumber.trim() || undefined,
      gateCode: gateCode.trim() || undefined,
      notes: notesText, // Update notes with the edited text (or default "meet at door")
      specialInstructions: undefined, // Clear specialInstructions so parser uses notes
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
    
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    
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
    bottomSheetRef.current?.dismiss();
    setEditingAddress(null);
    setShowTipMenu(false);
  };

  const handleClearTipHistory = () => {
    if (!editingAddress) return;
    clearTipsForAddress(editingAddress.address.address, apartmentNumber.trim() || undefined);
    setShowTipMenu(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  return (
    <SafeAreaView 
      edges={["top"]}
      style={{ flex: 1, backgroundColor: "#0F1112" }}
    >
      {/* Animated Grid Background */}
      <Animated.View
        style={[
          styles.gridBackground,
          {
            opacity: gridOpacity,
            transform: [{ translateX: gridPanAnim }],
          },
        ]}
        pointerEvents="none"
      >
        {verticalLines}
        {horizontalLines}
      </Animated.View>

      {/* Header */}
      <View style={styles.headerContainer}>
        {showTips && (
          <View>
            <View
              style={{
                backgroundColor: "rgba(107,155,212,0.05)",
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
              style={{ fontSize: 55.2, color: "#FFFFFF", textAlign: "left" }}
            >
              ${getTodayTipsTotal().toFixed(2)}
            </Text>
            <Text className="text-[#9CA3AF] text-sm mt-2" style={{ textAlign: "left" }}>
              {todayTrips} Trips • {todayDeliveries} Stops
            </Text>
          </View>
        )}
      </View>

      {/* Main Content */}
      <View style={styles.scrollWrapper}>
        {/* leave the existing History List ScrollView here untouched */}
        <BottomSheetModal
          ref={bottomSheetRef}
          snapPoints={["85%", "95%", "100%"]}
          enablePanDownToClose
          enableDismissOnClose
          enableContentPanningGesture={false}
          android_keyboardInputMode="adjustResize"
          keyboardBehavior="extend"
          keyboardBlurBehavior="restore"
          backgroundStyle={{ backgroundColor: "#1A1B1D" }}
          handleIndicatorStyle={{ backgroundColor: "#6B9BD4" }}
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
                      borderColor: isCash ? "#6B9BD4" : "#9CA3AF",
                      borderWidth: 1,
                      backgroundColor: isCash ? "#6B9BD4" : "transparent",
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
                <View className="absolute top-16 left-6 bg-[#1A1A1A] border border-[#6B9BD4]/20 rounded-md z-50" style={{ minWidth: 200 }}>
                  <Pressable
                    onPress={handleClearTipHistory}
                    className="px-4 py-3 border-b border-[#6B9BD4]/10 active:opacity-70"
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
                    <Text className="text-[#6B9BD4] text-3xl font-bold mb-3" style={{ position: 'relative', zIndex: 10 }}>Tip</Text>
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
                              backgroundColor: isSelected ? "#6B9BD4" : "#3A3A3A"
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
                  <Text className="text-[#6B9BD4] text-xs font-bold mb-2">Address</Text>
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
                              <Text className="text-[#6B9BD4] text-xs mt-1">From Vault</Text>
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
                    <Text className="text-[#6B9BD4] text-xs font-bold mb-2">Customer</Text>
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
                    <Text className="text-[#6B9BD4] text-xs font-bold mb-2">Gate Code</Text>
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
                    <Text className="text-[#6B9BD4] text-xs font-bold mb-2">Apt/Unit</Text>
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
                  <Text className="text-[#6B9BD4] text-xs font-bold mb-2">Notes</Text>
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
                  <Pressable
                    onPress={handleRoutePress}
                    className="items-center justify-center active:opacity-70"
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
                    <Ionicons name="navigate" size={24} color="#3A3A3A" />
                    <Text className="text-[#9CA3AF] text-xs font-medium mt-1">Route</Text>
                  </Pressable>
                  <Animated.View
                    style={{
                      transform: [{ scale: tipSaveButtonScale }],
                    }}
                  >
                    <Pressable
                      onPressIn={() => {
                        if (!hasChanges) return;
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
                        hasChanges ? "bg-[#6B9BD4]" : "bg-white/10 opacity-50"
                      }`}
                      style={{ minWidth: 168, paddingHorizontal: 20, paddingTop: 24, paddingBottom: 24 }}
                    >
                      <Animated.View style={{ position: 'absolute', opacity: tipSaveButtonTextOpacity }}>
                        <Text className={`font-bold ${hasChanges ? "text-[#0F1112]" : "text-[#9CA3AF]"}`} style={{ fontSize: 20, fontWeight: "700" }}>
                          Save
                        </Text>
                      </Animated.View>
                      <Animated.View style={{ position: 'absolute', opacity: tipSaveButtonCheckOpacity }}>
                        <Ionicons name="checkmark-circle" size={26} color="#0F1112" />
                      </Animated.View>
                    </Pressable>
                  </Animated.View>
                  <Pressable
                    onPress={handleLogPress}
                    className="items-center justify-center active:opacity-70"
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
                    <Ionicons name="business" size={24} color="#3A3A3A" />
                    <Text className="text-[#9CA3AF] text-xs font-medium mt-1">Log</Text>
                  </Pressable>
                </View>
              </View>

              {/* Saved Toast */}
              {savedToastVisible && (
                <View className="absolute top-20 left-0 right-0 items-center z-50">
                  <View className="bg-[#6B9BD4] rounded-full px-6 py-3">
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
    </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  gridBackground: {
    position: "absolute",
    top: 140,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 0,
  },
  headerContainer: {
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 16,
    backgroundColor: "#0F1112",
    zIndex: 10,
  },
  scrollWrapper: {
    flex: 1,
    zIndex: 10,
  },
});