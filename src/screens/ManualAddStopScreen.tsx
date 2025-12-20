import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Animated,
  PanResponder,
  Dimensions,
  useColorScheme,
  Modal,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useDeliveryStore } from "../state/delivery-store";
import { useVaultStore } from "../state/vault-store";
import { useSettingsStore, isStoreAddressSet, isProActive, HERO_THEMES } from "../state/settings-store";
import { DeliveryAddress } from "../types/delivery";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import * as MediaLibrary from "expo-media-library";
import * as FileSystem from "expo-file-system";
import { requestCameraPermission } from "../utils/deep-link-handler";
import { extractFullOCRData } from "../api/image-ocr";
import { Route } from "../types/delivery";
import { useTipHistoryStore } from "../state/tip-history-store";
import { onFirstOrderOfShift } from "../services/stats-notifications";
import {
  getAddressAutocompleteSuggestions,
  createDeliveryAddressFromManualInput,
  createRouteWithManualStops,
  appendStopsToRoute,
} from "../utils/route-helpers";
import { startProximityTracking } from "../services/geofence-service";
import { startNavigation } from "../utils/maps";
import { initializeRouteDistances } from "../utils/route-distances";
import { autoAssignOrderNumbers } from "../utils/order-number-assignment";
import { format } from "date-fns";
import { generateAppleMapsUrl } from "../utils/maps";
import { calculateRouteETAMinutes } from "../utils/route-eta";
import LoadingOverlay from "../components/LoadingOverlay";
import ProPaywallModal from "../components/ProPaywallModal";
import { canCreateRoute, markFreeRouteUsed } from "../utils/pro-gating";
import AppLottie from "../components/ui/app-lottie";
import { hasLeaveInstruction } from "../utils/instruction-parser";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

interface StopFormData {
  address: string;
  apartmentNumber: string;
  specialInstructions: string;
  customInstructions: string;
  tipAmount: string;
  selectedPreset: string | null;
  orderNumber: string; // Optional order number
}

const DELIVERY_PRESETS = [
  { id: "leave", label: "Leave at door", value: "Leave at door" },
  { id: "hand", label: "Hand to customer", value: "Hand to customer" },
  { id: "call", label: "Call on arrival", value: "Call on arrival" },
  { id: "quiet", label: "Don't knock / quiet", value: "Don't knock / quiet" },
];

export default function ManualAddStopScreen() {
  const navigation = useNavigation();
  const colorScheme = useColorScheme();
  const { currentRoute, setCurrentRoute, addAddressToCurrentRoute, routeHistory, completeRoute } = useDeliveryStore();
  const { entries: vaultEntries } = useVaultStore();
  const { autoStartRoute, setStoreAddress, hasBeenAskedAboutStoreAddress, setHasBeenAskedAboutStoreAddress, heroThemeId } = useSettingsStore();
  const { upsertTip } = useTipHistoryStore();
  
  // Theme integration
  const isPro = isProActive();
  const effectiveThemeId = isPro ? heroThemeId : "rout-blue";
  const currentTheme = HERO_THEMES.find((t: { id: string }) => t.id === effectiveThemeId) || HERO_THEMES[0];
  const activeColor = currentTheme.colors.iconGlow;
  
  // Helper function to convert hex to rgba
  const hexToRgba = (hex: string, opacity: number): string => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  };
  
  const [isProcessingImage, setIsProcessingImage] = useState(false);

  const [stops, setStops] = useState<StopFormData[]>([
    {
      address: "",
      apartmentNumber: "",
      specialInstructions: "",
      customInstructions: "",
      tipAmount: "",
      selectedPreset: null,
      orderNumber: "",
    },
  ]);

  const [autocompleteVisible, setAutocompleteVisible] = useState<number | null>(null);
  const [autocompleteSuggestions, setAutocompleteSuggestions] = useState<
    Array<{ address: string; source: "vault" | "recent"; apartmentNumber?: string; gateCode?: string }>
  >([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const [geocodingErrors, setGeocodingErrors] = useState<Set<number>>(new Set());
  const [showRouteSaveCheckmark, setShowRouteSaveCheckmark] = useState(false);
  const [routeSaveCheckmarkNonce, setRouteSaveCheckmarkNonce] = useState(0);

  // Animation values for Route button checkmark effect
  const routeButtonScale = useRef(new Animated.Value(1.104)).current;
  const routeButtonTextOpacity = useRef(new Animated.Value(1)).current;
  const routeButtonCheckOpacity = useRef(new Animated.Value(0)).current;
  const routeButtonCheckScale = useRef(new Animated.Value(1.3)).current; // Start bigger, scale down

  // Check if at least one address is entered
  const hasAddress = stops.some((stop) => stop.address.trim().length > 0);

  // Pan animation for swipe to close (same as Settings)
  const panX = useRef(new Animated.Value(0)).current;

  const handleClose = () => {
    panX.setValue(0);
    navigation.goBack();
  };

  // Pan responder for swipe left to close
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (evt) => {
        return evt.nativeEvent.pageX < 20;
      },
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dx) > Math.abs(gestureState.dy) && gestureState.dx > 10;
      },
      onPanResponderGrant: () => {
        panX.stopAnimation(() => {
          panX.setValue(0);
        });
      },
      onPanResponderMove: (_, gestureState) => {
        if (gestureState.dx > 0) {
          panX.setValue(gestureState.dx);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dx > 100) {
          handleClose();
        } else {
          Animated.spring(panX, {
            toValue: 0,
            useNativeDriver: true,
            tension: 100,
            friction: 8,
          }).start();
        }
      },
    })
  ).current;

  // Handle address input change with autocomplete
  const handleAddressChange = (stopIndex: number, value: string) => {
    const updatedStops = [...stops];
    updatedStops[stopIndex].address = value;
    setStops(updatedStops);

    // Show autocomplete if there's text
    if (value.trim().length > 0) {
      const suggestions = getAddressAutocompleteSuggestions(value, vaultEntries, routeHistory);
      setAutocompleteSuggestions(suggestions);
      setAutocompleteVisible(stopIndex);
    } else {
      setAutocompleteVisible(null);
      setAutocompleteSuggestions([]);
    }
  };

  // Handle autocomplete selection
  const handleSelectSuggestion = (stopIndex: number, suggestion: typeof autocompleteSuggestions[0]) => {
    const updatedStops = [...stops];
    updatedStops[stopIndex].address = suggestion.address;
    if (suggestion.apartmentNumber) {
      updatedStops[stopIndex].apartmentNumber = suggestion.apartmentNumber;
    }
    setStops(updatedStops);
    setAutocompleteVisible(null);
    setAutocompleteSuggestions([]);
  };

  // Handle delivery instruction preset selection
  const handlePresetSelect = (stopIndex: number, presetId: string) => {
    const updatedStops = [...stops];
    const preset = DELIVERY_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      updatedStops[stopIndex].selectedPreset = presetId;
      updatedStops[stopIndex].specialInstructions = preset.value;
      updatedStops[stopIndex].customInstructions = ""; // Clear custom when preset selected
    }
    setStops(updatedStops);
  };

  // Handle custom instructions
  const handleCustomInstructions = (stopIndex: number, value: string) => {
    const updatedStops = [...stops];
    updatedStops[stopIndex].customInstructions = value;
    updatedStops[stopIndex].selectedPreset = "custom";
    updatedStops[stopIndex].specialInstructions = value;
    setStops(updatedStops);
  };

    // Add a new stop
  const handleAddStop = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setStops([
      ...stops,
      {
        address: "",
        apartmentNumber: "",
        specialInstructions: "",
        customInstructions: "",
        tipAmount: "",
        selectedPreset: null,
        orderNumber: "",
      },
    ]);
  };

  // Remove a stop
  const handleRemoveStop = async (stopIndex: number) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (stops.length === 1) {
      Alert.alert("Cannot Remove", "You must have at least one stop.");
      return;
    }
    const updatedStops = stops.filter((_, index) => index !== stopIndex);
    setStops(updatedStops);
  };

  // State for store address prompt modal
  const [showStoreAddressPrompt, setShowStoreAddressPrompt] = useState(false);
  const [storeAddressInput, setStoreAddressInput] = useState("");

  // Helper function to prompt user to set store address (only if not asked before)
  const promptForStoreAddress = async (): Promise<boolean> => {
    // If already asked, don't ask again
    if (hasBeenAskedAboutStoreAddress) {
      return false;
    }

    return new Promise((resolve) => {
      Alert.alert(
        "Store Location",
        "Would you like to set your store location? This will add a return-to-store stop to your routes.",
        [
          {
            text: "Not Now",
            style: "cancel",
            onPress: () => {
              // Mark as asked so we don't ask again
              setHasBeenAskedAboutStoreAddress(true);
              resolve(false);
            },
          },
          {
            text: "Set Store",
            style: "default",
            onPress: () => {
              // Show modal for entering store address
              setStoreAddressInput("");
              setShowStoreAddressPrompt(true);
              // Store the resolve function to call when user saves
              (promptForStoreAddress as any).resolve = resolve;
            },
          },
        ]
      );
    });
  };

  const handleSaveStoreAddress = async () => {
    if (storeAddressInput.trim().length > 0) {
      setStoreAddress(storeAddressInput.trim());
      // Mark as asked so we don't ask again
      setHasBeenAskedAboutStoreAddress(true);
      setShowStoreAddressPrompt(false);
      const resolve = (promptForStoreAddress as any).resolve;
      if (resolve) {
        resolve(true);
        (promptForStoreAddress as any).resolve = null;
      }
      
      // Reset button animation state after modal closes
      // Use setTimeout to ensure modal is fully closed before resetting
      setTimeout(() => {
        routeButtonScale.setValue(1.104);
        routeButtonTextOpacity.setValue(1);
        routeButtonCheckOpacity.setValue(0);
        routeButtonCheckScale.setValue(1.3);
        setShowRouteSaveCheckmark(false);
      }, 100);
    }
  };

  const handleCancelStoreAddress = () => {
    // Mark as asked so we don't ask again
    setHasBeenAskedAboutStoreAddress(true);
    setShowStoreAddressPrompt(false);
    const resolve = (promptForStoreAddress as any).resolve;
    if (resolve) {
      resolve(false);
      (promptForStoreAddress as any).resolve = null;
    }
    
    // Reset button animation state after modal closes
    setTimeout(() => {
      routeButtonScale.setValue(1.104);
      routeButtonTextOpacity.setValue(1);
      routeButtonCheckOpacity.setValue(0);
      routeButtonCheckScale.setValue(1.3);
      setShowRouteSaveCheckmark(false);
    }, 100);
  };

  // Validate and submit
  const handleSubmit = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    
    // Check PRO gating BEFORE processing (only for new routes, not extending)
    if (!currentRoute) {
      const { canCreate, reason } = canCreateRoute();
      if (!canCreate) {
        Alert.alert("Route Limit Reached", reason || "Upgrade to Pro for unlimited routes.", [
          { text: "Cancel", style: "cancel" },
          {
            text: "Upgrade",
            onPress: () => setShowPaywall(true),
          },
        ]);
        // Reset button animation
        routeButtonScale.setValue(1.104);
        routeButtonTextOpacity.setValue(1);
        routeButtonCheckOpacity.setValue(0);
        routeButtonCheckScale.setValue(1.3);
        setShowRouteSaveCheckmark(false);
        return;
      }
    }
    
    // Validate all stops have addresses
    const invalidStops = stops.filter((stop) => !stop.address.trim());
    if (invalidStops.length > 0) {
      Alert.alert("Invalid Input", "Please enter an address for all stops.");
      // Reset button animation on validation error
      routeButtonScale.setValue(1.104);
      routeButtonTextOpacity.setValue(1);
      routeButtonCheckOpacity.setValue(0);
      routeButtonCheckScale.setValue(1.3);
      setShowRouteSaveCheckmark(false);
      return;
    }

    // Check if store address is set before creating route
    // Do this BEFORE setting isSubmitting to avoid button getting stuck
    if (!isStoreAddressSet()) {
      await promptForStoreAddress();
      // Continue regardless - if they don't want to set it, routes won't include return-to-store
    }

    // Now set submitting state after store address prompt is resolved
    setIsSubmitting(true);
    setGeocodingErrors(new Set());

    try {
      // Determine starting order number
      let nextOrderNumber = 1;
      if (currentRoute && currentRoute.addresses.length > 0) {
        const maxOrderNumber = Math.max(
          ...currentRoute.addresses.map((addr: DeliveryAddress) => addr.orderNumber || 0).filter((n: number) => n > 0)
        );
        nextOrderNumber = maxOrderNumber + 1;
      }

      // Convert form data to DeliveryAddress objects
      const deliveryAddresses: DeliveryAddress[] = [];
      for (let i = 0; i < stops.length; i++) {
        const stop = stops[i];
        const tipValue = stop.tipAmount.trim() ? parseFloat(stop.tipAmount) : undefined;
        
        // Parse order number if provided, otherwise leave undefined (no auto-increment)
        let orderNumberValue: number | undefined;
        if (stop.orderNumber.trim()) {
          const parsedOrderNumber = parseInt(stop.orderNumber.trim(), 10);
          if (!isNaN(parsedOrderNumber) && parsedOrderNumber > 0) {
            orderNumberValue = parsedOrderNumber;
          }
        }
        // If no order number entered, leave as undefined

        try {
          const address = await createDeliveryAddressFromManualInput({
            address: stop.address.trim(),
            apartmentNumber: stop.apartmentNumber.trim() || undefined,
            specialInstructions: stop.specialInstructions.trim() || undefined,
            tipAmount: tipValue && !isNaN(tipValue) ? tipValue : undefined,
            orderNumber: orderNumberValue,
          });

          deliveryAddresses.push(address);
          
          // Check if geocoding failed (no coordinates)
          if (!address.latitude || !address.longitude) {
            setGeocodingErrors((prev) => new Set(prev).add(i));
          }
        } catch (error) {
          console.error(`[ManualAddStop] Error creating address for stop ${i}:`, error);
          setGeocodingErrors((prev) => new Set(prev).add(i));
        }
      }

      if (deliveryAddresses.length === 0) {
        Alert.alert("Error", "Could not create any stops. Please check your addresses.");
        setIsSubmitting(false);
        return;
      }

      // Create or extend route
      if (currentRoute) {
        // Extend existing route (no gating for extending)
        const updatedRoute = await appendStopsToRoute(currentRoute, deliveryAddresses);
        setCurrentRoute(updatedRoute);

        // Start proximity tracking if enabled
        const trackingResult = await startProximityTracking(updatedRoute.id, updatedRoute.addresses);
        if (!trackingResult.success) {
          console.warn("[ManualAddStop] Failed to start proximity tracking:", trackingResult.error);
        }

        // Navigate to RouteDetails or start navigation if autoroute enabled
        if (autoStartRoute) {
          // Track first order of shift for pace-to-goal notifications
          await onFirstOrderOfShift();
          
          // Save all tips from addresses to tip history before completing route
          updatedRoute.addresses.forEach((addr) => {
            if (addr.tipAmount !== undefined && addr.tipAmount !== null) {
              const orderKey = `${updatedRoute.id}:${addr.id}`;
              const paymentType = addr.isCash ? "cash" : "card";
              upsertTip(addr.address, addr.apartmentNumber, orderKey, addr.tipAmount, paymentType);
            }
          });
          
          // Save route to history immediately (as "in progress")
          completeRoute(null);
          
          // Start navigation
          const result = await startNavigation(updatedRoute.addresses);
          if (!result.success) {
            Alert.alert("Navigation Error", result.error || "Could not start navigation.");
          }
          setTimeout(() => {
            navigation.goBack();
            (navigation as any).navigate("HistoryTab");
          }, 2000);
        } else {
          // Keep screen open briefly so the checkmark Lottie has time to play
          await new Promise((resolve) => setTimeout(resolve, 1100));
          
          navigation.goBack();
          // Navigate to root-level RouteDetails screen
          // Navigation hierarchy: ManualAddStopScreen -> HomeStack -> TabNavigator -> RootStack
          const rootNavigation = navigation.getParent()?.getParent()?.getParent();
          if (rootNavigation) {
            (rootNavigation as any).navigate("RouteDetails");
          } else {
            // Fallback: try direct navigation (React Navigation may find it automatically)
            (navigation as any).navigate("RouteDetails");
          }
        }
      } else {
        // Create new route
        const newRoute = await createRouteWithManualStops(deliveryAddresses);
        setCurrentRoute(newRoute);
        
        // Mark free route as used (if applicable)
        markFreeRouteUsed();

        // Initialize route distances (geocode addresses and calculate distances)
        await initializeRouteDistances(newRoute);

        // Start proximity tracking if enabled
        const trackingResult = await startProximityTracking(newRoute.id, newRoute.addresses);
        if (!trackingResult.success) {
          console.warn("[ManualAddStop] Failed to start proximity tracking:", trackingResult.error);
        }

        // Navigate to RouteDetails or start navigation if autoroute enabled
        if (autoStartRoute) {
          // Track first order of shift for pace-to-goal notifications
          await onFirstOrderOfShift();
          
          // Save all tips from addresses to tip history before completing route
          newRoute.addresses.forEach((addr) => {
            if (addr.tipAmount !== undefined && addr.tipAmount !== null) {
              const orderKey = `${newRoute.id}:${addr.id}`;
              const paymentType = addr.isCash ? "cash" : "card";
              upsertTip(addr.address, addr.apartmentNumber, orderKey, addr.tipAmount, paymentType);
            }
          });
          
          // Save route to history immediately (as "in progress")
          completeRoute(null);
          
          // Start navigation
          const result = await startNavigation(newRoute.addresses);
          if (!result.success) {
            Alert.alert("Navigation Error", result.error || "Could not start navigation.");
          }
          setTimeout(() => {
            navigation.goBack();
            (navigation as any).navigate("HistoryTab");
          }, 2000);
        } else {
          // Keep screen open briefly so the checkmark Lottie has time to play
          await new Promise((resolve) => setTimeout(resolve, 1100));
          
          navigation.goBack();
          // Navigate to root-level RouteDetails screen
          // Navigation hierarchy: ManualAddStopScreen -> HomeStack -> TabNavigator -> RootStack
          const rootNavigation = navigation.getParent()?.getParent()?.getParent();
          if (rootNavigation) {
            (rootNavigation as any).navigate("RouteDetails");
          } else {
            // Fallback: try direct navigation (React Navigation may find it automatically)
            (navigation as any).navigate("RouteDetails");
          }
        }
      }
    } catch (error) {
      console.error("[ManualAddStop] Error creating route:", error);
      Alert.alert("Error", "Failed to create route. Please try again.");
      // Reset button animations on error
      routeButtonScale.setValue(1.104);
      routeButtonTextOpacity.setValue(1);
      routeButtonCheckOpacity.setValue(0);
      routeButtonCheckScale.setValue(1.3);
      setShowRouteSaveCheckmark(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Reset button animations when component unmounts or when submission completes successfully
  useEffect(() => {
    if (!isSubmitting) {
      // Reset animations after 3 seconds to allow checkmark to be visible
      const timer = setTimeout(() => {
        routeButtonScale.setValue(1.104);
        routeButtonTextOpacity.setValue(1);
        routeButtonCheckOpacity.setValue(0);
        routeButtonCheckScale.setValue(1.3);
        setShowRouteSaveCheckmark(false);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [isSubmitting]);

  // Handle camera button press
  const handleCameraPress = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    
    // Request camera permission
    const hasPermission = await requestCameraPermission();
    if (!hasPermission) {
      return;
    }

    // Open camera
    try {
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: "images" as any,
        quality: 1,
        allowsEditing: false,
      });

      if (!result.canceled && result.assets[0]) {
        // Process the image through the OCR pipeline (same as HomeScreen)
        await processImageFromCamera(result.assets[0]);
      }
    } catch (error) {
      console.error("[ManualAddStop] Error opening camera:", error);
      Alert.alert("Error", "Failed to open camera. Please try again.");
    }
  };

  // Process image from camera - reuses the same logic as HomeScreen
  const processImageFromCamera = async (asset: ImagePicker.ImagePickerAsset) => {
    setIsProcessingImage(true);
    try {
      // Use full OCR extraction to get deliveries and order numbers
      const ocrResult = await extractFullOCRData(asset);

      if (ocrResult.deliveries.length === 0) {
        Alert.alert(
          "No Deliveries Found",
          "First screenshot your route and try again."
        );
        setIsProcessingImage(false);
        return;
      }

      // Save image to permanent location
      let permanentImageUri: string | undefined;
      try {
        // Get the source URI (handle ph:// URIs on iOS)
        let sourceUri = asset.uri;
        if (sourceUri.startsWith("ph://")) {
          // For ph:// URIs, we need to get the local URI
          const assetId = sourceUri.replace("ph://", "").split("/")[0];
          const assetInfo = await MediaLibrary.getAssetInfoAsync(assetId);
          if (assetInfo?.localUri) {
            sourceUri = assetInfo.localUri;
          }
        }

        // Copy to document directory for permanent storage
        const filename = `route_${Date.now()}.jpg`;
        const documentDir = FileSystem.documentDirectory;
        if (documentDir) {
          const permanentPath = `${documentDir}${filename}`;
          await FileSystem.copyAsync({
            from: sourceUri,
            to: permanentPath,
          });
          permanentImageUri = permanentPath;
        }
      } catch (saveError) {
        console.error("Error saving image permanently:", saveError);
        // Fallback to original URI if permanent save fails
        permanentImageUri = asset.uri;
      }

      // Helper function to parse address and extract apt/unit and gate code (same as HomeScreen)
      const parseAddressFields = (address: string, notes?: string, specialInstructions?: string): {
        streetAddress: string;
        aptUnit?: string;
        gateCode?: string;
      } => {
        let streetAddress = address || "";
        let aptUnit: string | undefined;
        let gateCode: string | undefined;
        
        // Combine notes and specialInstructions for searching
        const allInstructions = `${notes || ''} ${specialInstructions || ''}`.trim();
        
        // Patterns for apt/unit extraction
        const aptPatterns = [
          /(?:Apt|APT|Apt\.|Apartment|APARTMENT|Apts|APTS|Aptmnt|APTMNT|Apartmnt|APARTMNT)\s*#?\s*([A-Z0-9]+)/i,
          /(?:Unit|UNIT|Unit\.)\s*#?\s*([A-Z0-9]+)/i,
          /(?:Room|ROOM|Room\.)\s*#?\s*([A-Z0-9]+)/i,
        ];
        
        const cleanAptUnit = (value: string): string => {
          return value.replace(/[#\s]/g, "").trim();
        };
        
        // Extract apt/unit from address line
        for (const pattern of aptPatterns) {
          const match = address.match(pattern);
          if (match) {
            const aptValue = match[1]?.trim();
            if (aptValue) {
              const cleaned = cleanAptUnit(aptValue);
              if (cleaned) {
                aptUnit = cleaned;
                streetAddress = address.substring(0, match.index).trim();
                break;
              }
            }
          }
        }
        
        // If apt/unit not found in address, check instructions
        if (!aptUnit) {
          const instructionsWithoutBuildings = allInstructions.replace(/\b(?:Building|Bldg|BLDG|Building|BLD)\s+\d+/gi, "");
          for (const pattern of aptPatterns) {
            const match = instructionsWithoutBuildings.match(pattern);
            if (match) {
              const aptValue = match[1]?.trim();
              if (aptValue) {
                const cleaned = cleanAptUnit(aptValue);
                if (cleaned) {
                  aptUnit = cleaned;
                  break;
                }
              }
            }
          }
        }
        
        // Extract gate code from instructions
        const gatePatterns = [
          /gate\s+code\s*:?\s*([A-Z0-9#]+)/i,
          /gatecode\s*:?\s*([A-Z0-9#]+)/i,
          /gate\s+([A-Z0-9#]+)/i,
        ];
        
        for (const pattern of gatePatterns) {
          const match = allInstructions.match(pattern);
          if (match && match[1]) {
            gateCode = match[1].trim();
            break;
          }
        }
        
        streetAddress = streetAddress.replace(/[,\s#]+$/, "").trim();
        
        return { streetAddress, aptUnit, gateCode };
      };

      // Convert to DeliveryAddress format
      const addresses = ocrResult.deliveries.map((delivery, index) => {
        const parsed = parseAddressFields(
          delivery.address || "",
          delivery.notes,
          delivery.specialInstructions
        );
        
        const streetAddress = delivery.address && !delivery.address.match(/\b(?:building|bldg|apt|unit|#)\b/i) 
          ? delivery.address 
          : parsed.streetAddress;
        const aptUnit = delivery.apartmentNumber || parsed.aptUnit;
        const gateCode = delivery.gateCode || parsed.gateCode;
        
        // Preserve FULL raw customer instructions from OCR (immutable)
        const originalInstructions = [delivery.notes, delivery.specialInstructions]
          .filter(Boolean)
          .join(" ")
          .trim() || undefined;

        // Detect delivery intent (leave vs meet) using centralized function
        const hasLeave = hasLeaveInstruction(originalInstructions, delivery.specialInstructions);
        
        // Store intent in specialInstructions for emoji/logic
        let intentInstruction: string | undefined = delivery.specialInstructions;
        if (hasLeave) {
          intentInstruction = "Leave at door";
        } else if (!intentInstruction || intentInstruction.trim() === "") {
          intentInstruction = "Meet at door";
        }
        
        return {
          id: `${Date.now()}-${index}`,
          address: streetAddress,
          orderNumber: delivery.orderNumber,
          originalInstructions, // immutable raw instructions
          notes: delivery.notes || originalInstructions, // keep existing notes text (no canonical overwrite)
          gateCode: gateCode,
          apartmentNumber: aptUnit,
          specialInstructions: intentInstruction, // Store intent for emoji/logic
          customerName: delivery.customerName,
          isCash: delivery.isCash,
          phone: delivery.phone,
          tipAmount: delivery.tip !== undefined && delivery.tip !== null ? delivery.tip : undefined,
          total: delivery.total !== undefined && delivery.total !== null ? delivery.total : undefined,
          isCompleted: false,
        };
      });

      // Auto-assign order numbers for addresses that don't have one
      autoAssignOrderNumbers(addresses);

      // Generate route name from order numbers or use date
      const routeName = ocrResult.orderNumbers.length > 0
        ? `Orders: ${ocrResult.orderNumbers.slice(0, 6).join(" • ")}${ocrResult.orderNumbers.length > 6 ? ` +${ocrResult.orderNumbers.length - 6} more` : ""}`
        : `Route ${new Date().toLocaleDateString()}`;

      // Calculate route ETA
      const plannedDurationMinutes = await calculateRouteETAMinutes(addresses);

      // Create new route
      const newRoute: Route = {
        id: `route-${Date.now()}`,
        name: routeName,
        addresses,
        createdAt: Date.now(),
        mapUrl: generateAppleMapsUrl(addresses),
        orderNumbers: ocrResult.orderNumbers,
        imageUri: permanentImageUri,
        plannedDurationMinutes: plannedDurationMinutes || undefined,
      };

      // Set the route in the store
      setCurrentRoute(newRoute);
      
      // Initialize route distances
      await initializeRouteDistances(newRoute);
      
      // If auto-start is enabled, start navigation directly
      if (autoStartRoute) {
        // Track first order of shift
        await onFirstOrderOfShift();
        
        // Save tips to tip history
        newRoute.addresses.forEach((addr) => {
          if (addr.tipAmount !== undefined && addr.tipAmount !== null) {
            const orderKey = `${newRoute.id}:${addr.id}`;
            const paymentType = addr.isCash ? "cash" : "card";
            upsertTip(addr.address, addr.apartmentNumber, orderKey, addr.tipAmount, paymentType);
          }
        });
        
        // Save route to history
        completeRoute(null);
        
        // Start proximity tracking
        const trackingResult = await startProximityTracking(newRoute.id, newRoute.addresses);
        if (!trackingResult.success) {
          console.warn("[ManualAddStop] Failed to start proximity tracking:", trackingResult.error);
        }
        
        // Start navigation
        const result = await startNavigation(newRoute.addresses);
        if (!result.success) {
          Alert.alert("Navigation Error", result.error || "Could not start navigation.");
        }
        
        // Navigate back to History
        navigation.goBack();
        (navigation as any).navigate("HistoryTab");
      } else {
        // Navigate to RouteDetails (root level)
        navigation.goBack();
        // Navigation hierarchy: ManualAddStopScreen -> HomeStack -> TabNavigator -> RootStack
        const rootNavigation = navigation.getParent()?.getParent()?.getParent();
        if (rootNavigation) {
          (rootNavigation as any).navigate("RouteDetails");
        } else {
          // Fallback: try direct navigation (React Navigation may find it automatically)
          (navigation as any).navigate("RouteDetails");
        }
      }
    } catch (error) {
      console.error("[ManualAddStop] Error processing image:", error);
      Alert.alert("Error", "Failed to process image. Please try again.");
    } finally {
      setIsProcessingImage(false);
    }
  };

  // Render a single stop form
  const renderStopForm = (stopIndex: number) => {
    const stop = stops[stopIndex];
    const showAutocomplete = autocompleteVisible === stopIndex && autocompleteSuggestions.length > 0;

    return (
      <View key={stopIndex} className="bg-white/5 rounded-md p-4 mb-4">
        {/* Stop header with remove button */}
        {stopIndex > 0 && (
          <View className="flex-row items-center justify-between mb-3">
            <Text className="text-[#9CA3AF] text-sm font-bold">Stop {stopIndex + 1}</Text>
            <Pressable
              onPress={() => handleRemoveStop(stopIndex)}
              className="active:opacity-70"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="trash-outline" size={20} color="#9CA3AF" />
            </Pressable>
          </View>
        )}

        {/* Address field */}
        <View className="mb-4" style={{ position: "relative", zIndex: 10 - stopIndex }}>
          <TextInput
            value={stop.address}
            onChangeText={(value) => handleAddressChange(stopIndex, value)}
            placeholder="Street address"
            placeholderTextColor="#7A7F8A"
            className="bg-white/5 rounded-md px-4 py-3 text-white text-base"
            style={{ color: "#FFFFFF" }}
            keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
            onFocus={() => {
              if (stop.address.trim().length > 0) {
                const suggestions = getAddressAutocompleteSuggestions(stop.address, vaultEntries, routeHistory);
                setAutocompleteSuggestions(suggestions);
                setAutocompleteVisible(stopIndex);
              }
            }}
            onBlur={() => {
              // Delay hiding autocomplete to allow selection
              setTimeout(() => setAutocompleteVisible(null), 200);
            }}
          />
          {/* Autocomplete dropdown */}
          {showAutocomplete && (
            <View
              className="absolute top-full left-0 right-0 mt-1 bg-[#1A1B1D] rounded-md border border-white/10 max-h-48"
              style={{
                zIndex: 1000 + stopIndex, // Higher z-index for later stops
                elevation: 10, // Android
              }}
            >
              <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                {autocompleteSuggestions.slice(0, 10).map((suggestion, idx) => (
                  <Pressable
                    key={idx}
                    onPress={() => handleSelectSuggestion(stopIndex, suggestion)}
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
          {geocodingErrors.has(stopIndex) && (
            <Text className="text-[#EF4444] text-xs mt-1">Could not geocode this address</Text>
          )}
        </View>

        {/* Unit/Apt and Order Number fields - side by side */}
        <View className="mb-4 flex-row gap-3">
          {/* Unit/Apt field */}
          <View className="flex-1">
            <TextInput
              value={stop.apartmentNumber}
              onChangeText={(value) => {
                const updatedStops = [...stops];
                updatedStops[stopIndex].apartmentNumber = value;
                setStops(updatedStops);
              }}
              placeholder="Apt, Unit, Room #"
              placeholderTextColor="#7A7F8A"
              className="bg-white/5 rounded-md px-4 py-3 text-white text-base"
              style={{ color: "#FFFFFF" }}
              keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
            />
          </View>

          {/* Order Number field */}
          <View className="flex-1">
            <TextInput
              value={stop.orderNumber}
              onChangeText={(value) => {
                const updatedStops = [...stops];
                updatedStops[stopIndex].orderNumber = value;
                setStops(updatedStops);
              }}
              placeholder="Order #"
              placeholderTextColor="#7A7F8A"
              className="bg-white/5 rounded-md px-4 py-3 text-white text-base"
              style={{ color: "#FFFFFF" }}
              keyboardType="number-pad"
              keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
            />
          </View>
        </View>

        {/* Delivery instructions */}
        <View className="mb-2">
          <View className="bg-white/5 rounded-md p-3 mb-3">
            <View className="flex-row flex-wrap gap-2">
              {DELIVERY_PRESETS.map((preset) => (
                <Pressable
                  key={preset.id}
                  onPress={() => handlePresetSelect(stopIndex, preset.id)}
                  className={`px-3 py-2 rounded-md ${
                    stop.selectedPreset === preset.id ? "" : "bg-white/10"
                  }`}
                  style={stop.selectedPreset === preset.id ? { backgroundColor: `${activeColor}E6` } : {}}
                >
                  <Text
                    className={`text-sm font-medium ${
                      stop.selectedPreset === preset.id ? "text-[#0F1112]" : "text-white"
                    }`}
                  >
                    {preset.label}
                  </Text>
                </Pressable>
              ))}
              <Pressable
                onPress={() => {
                  const updatedStops = [...stops];
                  updatedStops[stopIndex].selectedPreset = "custom";
                  setStops(updatedStops);
                }}
                className={`px-3 py-2 rounded-md ${
                  stop.selectedPreset === "custom" ? "" : "bg-white/10"
                }`}
                style={stop.selectedPreset === "custom" ? { backgroundColor: `${activeColor}E6` } : {}}
              >
                <Text
                  className={`text-sm font-medium ${
                    stop.selectedPreset === "custom" ? "text-[#0F1112]" : "text-[#9CA3AF]"
                  }`}
                >
                  Custom
                </Text>
              </Pressable>
            </View>
          </View>
          {/* Custom instructions textarea */}
          {(stop.selectedPreset === "custom" || stop.customInstructions) && (
            <TextInput
              value={stop.customInstructions}
              onChangeText={(value) => handleCustomInstructions(stopIndex, value)}
              placeholder="Enter custom instructions..."
              placeholderTextColor="#7A7F8A"
              multiline
              textAlignVertical="top"
              className="bg-white/5 rounded-md px-4 py-3 text-white text-base"
              style={{ color: "#FFFFFF", minHeight: 80 }}
              keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
            />
          )}
        </View>

      </View>
    );
  };

  return (
    <View style={{ flex: 1 }}>
    <LoadingOverlay visible={isProcessingImage} />
    <SafeAreaView className="flex-1 bg-[#0F1112]" edges={["top"]}>
      <Animated.View
        style={{
          flex: 1,
          transform: [{ translateX: panX }],
        }}
        {...panResponder.panHandlers}
      >
        {/* Header */}
        <View className="bg-[#0F1112] pt-8 pb-5 px-6">
          <View className="flex-row items-center justify-between mb-1">
            <View className="flex-row items-center flex-1">
              <Pressable
                onPress={handleClose}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                className="active:opacity-60 mr-4"
              >
                <Ionicons name="chevron-back" size={28} color="#FFFFFF" />
              </Pressable>
              <Text className="text-white text-3xl font-bold">Custom Route</Text>
            </View>
          </View>
        </View>

        {/* Content */}
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ flex: 1 }}
          keyboardVerticalOffset={0}
        >
          <ScrollView
            className="flex-1 px-6 pt-5"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 100 }}
            keyboardShouldPersistTaps="handled"
          >
            {stops.map((_, index) => renderStopForm(index))}

          </ScrollView>
        </KeyboardAvoidingView>

        {/* Floating Add Stop pill */}
        <Pressable
          onPress={handleAddStop}
          className="absolute self-center rounded-full px-5 py-3 flex-row items-center bg-[#1A1D20] active:opacity-80"
          style={{
            bottom: 120, // sits above the footer CTA
          }}
        >
          <Text className="font-bold text-base mr-2" style={{ color: activeColor }}>+</Text>
          <Text className="text-[#9CA3AF] font-bold text-sm">Add stop</Text>
        </Pressable>

        {/* Fixed footer button */}
        <View
          className="absolute left-0 right-0 bg-[#0F1112] pt-4 pb-6 px-6"
          style={{
            bottom: 0,
            borderTopWidth: 1,
            borderTopColor: "rgba(255, 255, 255, 0.1)",
            alignItems: "center",
          }}
        >
          <Animated.View
            style={{
              transform: [{ scale: routeButtonScale }],
              width: "85%",
            }}
          >
            <Pressable
              onPressIn={() => {
                if (isSubmitting || !hasAddress) return;
                setShowRouteSaveCheckmark(true);
                setRouteSaveCheckmarkNonce((n: number) => n + 1);
                setTimeout(() => {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                }, 600);
                // Scale down on press with text to checkmark transition
                Animated.parallel([
                  Animated.spring(routeButtonScale, {
                    toValue: 1.01237,
                    useNativeDriver: true,
                    tension: 430,
                    friction: 10,
                  }),
                  Animated.timing(routeButtonTextOpacity, {
                    toValue: 0,
                    duration: 150,
                    useNativeDriver: true,
                  }),
                  Animated.timing(routeButtonCheckOpacity, {
                    toValue: 1,
                    duration: 150,
                    useNativeDriver: true,
                  }),
                  Animated.spring(routeButtonCheckScale, {
                    toValue: 1,
                    useNativeDriver: true,
                    tension: 300,
                    friction: 7,
                  }),
                ]).start();
              }}
              onPressOut={async () => {
                if (isSubmitting || !hasAddress) return;
                await handleSubmit();
              }}
              disabled={isSubmitting || !hasAddress}
              className={`rounded-xl py-4 items-center justify-center`}
              style={{ 
                minHeight: 56,
                backgroundColor: hasAddress ? activeColor : "rgba(255, 255, 255, 0.08)"
              }}
            >
              {!showRouteSaveCheckmark && (
                <Animated.View style={{ position: "absolute" }}>
                  <Text className={`text-lg font-bold ${hasAddress ? "text-[#0F1112]" : "text-[#6B7280]"}`}>
                    {currentRoute ? "Add to route" : "Start route"}
                  </Text>
                </Animated.View>
              )}
              <Animated.View style={{ position: 'absolute', opacity: routeButtonCheckOpacity }}>
                {showRouteSaveCheckmark && (
                  <AppLottie
                    key={routeSaveCheckmarkNonce}
                    source={require("../../assets/lotties/checkmark.json")}
                    size={42.5}
                    loop={false}
                    autoPlay={true}
                  />
                )}
              </Animated.View>
            </Pressable>
          </Animated.View>
        </View>
      </Animated.View>
    </SafeAreaView>

    {/* Store Address Input Modal */}
    <Modal
      visible={showStoreAddressPrompt}
      transparent={true}
      animationType="fade"
      onRequestClose={handleCancelStoreAddress}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(0, 0, 0, 0.85)",
            justifyContent: "center",
            alignItems: "center",
            padding: 20,
          }}
        >
          <Pressable
            style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
            onPress={handleCancelStoreAddress}
          />
          <View
            style={{
              backgroundColor: "#1A1B1D",
              borderRadius: 20,
              padding: 24,
              width: "100%",
              maxWidth: 400,
              borderWidth: 1,
              borderColor: "rgba(107, 155, 212, 0.3)",
            }}
          >
            <Text
              style={{
                color: "#FFFFFF",
                fontSize: 22,
                fontWeight: "700",
                textAlign: "center",
                marginBottom: 12,
              }}
            >
              Store Address
            </Text>
            <Text
              style={{
                color: "#9CA3AF",
                fontSize: 15,
                lineHeight: 22,
                textAlign: "center",
                marginBottom: 20,
              }}
            >
              Enter your store address. This will be added as a return-to-store stop in your routes.
            </Text>
            <TextInput
              value={storeAddressInput}
              onChangeText={setStoreAddressInput}
              placeholder="Enter store address"
              placeholderTextColor="#7A7F8A"
              multiline
              textAlignVertical="top"
              style={{
                backgroundColor: "rgba(255, 255, 255, 0.05)",
                borderRadius: 12,
                padding: 16,
                color: "#FFFFFF",
                fontSize: 16,
                marginBottom: 20,
                minHeight: 100,
              }}
              autoFocus
              keyboardAppearance="dark"
            />
            <View style={{ flexDirection: "row", gap: 12 }}>
              <Pressable
                onPress={handleCancelStoreAddress}
                style={{
                  flex: 1,
                  backgroundColor: "rgba(255, 255, 255, 0.05)",
                  borderRadius: 12,
                  paddingVertical: 16,
                  alignItems: "center",
                }}
                className="active:opacity-80"
              >
                <Text
                  style={{
                    color: "#9CA3AF",
                    fontSize: 16,
                    fontWeight: "600",
                  }}
                >
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                onPress={handleSaveStoreAddress}
                disabled={!storeAddressInput.trim()}
                style={{
                  flex: 1,
                  backgroundColor: storeAddressInput.trim() ? activeColor : hexToRgba(activeColor, 0.3),
                  borderRadius: 12,
                  paddingVertical: 16,
                  alignItems: "center",
                }}
                className="active:opacity-80"
              >
                <Text
                  style={{
                    color: storeAddressInput.trim() ? "#0F1112" : "#9CA3AF",
                    fontSize: 16,
                    fontWeight: "700",
                  }}
                >
                  Save
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>

    <ProPaywallModal
      visible={showPaywall}
      onClose={() => setShowPaywall(false)}
    />
    </View>
  );
}

