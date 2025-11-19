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
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useDeliveryStore } from "../state/delivery-store";
import { useVaultStore } from "../state/vault-store";
import { useSettingsStore } from "../state/settings-store";
import { DeliveryAddress } from "../types/delivery";
import * as Haptics from "expo-haptics";
import {
  getAddressAutocompleteSuggestions,
  createDeliveryAddressFromManualInput,
  createRouteWithManualStops,
  appendStopsToRoute,
} from "../utils/route-helpers";
import { startProximityTracking } from "../services/geofence-service";
import { startNavigation } from "../utils/maps";
import { initializeRouteDistances } from "../utils/route-distances";
import { format } from "date-fns";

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
  const { currentRoute, setCurrentRoute, addAddressToCurrentRoute, routeHistory } = useDeliveryStore();
  const { entries: vaultEntries } = useVaultStore();
  const { autoStartRoute } = useSettingsStore();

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
  const [geocodingErrors, setGeocodingErrors] = useState<Set<number>>(new Set());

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

  // Validate and submit
  const handleSubmit = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    
    // Validate all stops have addresses
    const invalidStops = stops.filter((stop) => !stop.address.trim());
    if (invalidStops.length > 0) {
      Alert.alert("Invalid Input", "Please enter an address for all stops.");
      return;
    }

    setIsSubmitting(true);
    setGeocodingErrors(new Set());

    try {
      // Determine starting order number
      let nextOrderNumber = 1;
      if (currentRoute && currentRoute.addresses.length > 0) {
        const maxOrderNumber = Math.max(
          ...currentRoute.addresses.map((addr) => addr.orderNumber || 0).filter((n) => n > 0)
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
        // Extend existing route
        const updatedRoute = await appendStopsToRoute(currentRoute, deliveryAddresses);
        setCurrentRoute(updatedRoute);

        // Start proximity tracking if enabled
        const trackingResult = await startProximityTracking(updatedRoute.id, updatedRoute.addresses);
        if (!trackingResult.success) {
          console.warn("[ManualAddStop] Failed to start proximity tracking:", trackingResult.error);
        }

        // Navigate to RouteDetails or start navigation if autoroute enabled
        if (autoStartRoute) {
          const result = await startNavigation(updatedRoute.addresses);
          if (!result.success) {
            Alert.alert("Navigation Error", result.error || "Could not start navigation.");
          }
          setTimeout(() => {
            navigation.goBack();
            (navigation as any).navigate("HistoryTab");
          }, 2000);
        } else {
          navigation.goBack();
          (navigation as any).navigate("RouteDetails");
        }
      } else {
        // Create new route
        const newRoute = await createRouteWithManualStops(deliveryAddresses);
        setCurrentRoute(newRoute);

        // Initialize route distances (geocode addresses and calculate distances)
        await initializeRouteDistances(newRoute);

        // Start proximity tracking if enabled
        const trackingResult = await startProximityTracking(newRoute.id, newRoute.addresses);
        if (!trackingResult.success) {
          console.warn("[ManualAddStop] Failed to start proximity tracking:", trackingResult.error);
        }

        // Navigate to RouteDetails or start navigation if autoroute enabled
        if (autoStartRoute) {
          const result = await startNavigation(newRoute.addresses);
          if (!result.success) {
            Alert.alert("Navigation Error", result.error || "Could not start navigation.");
          }
          setTimeout(() => {
            navigation.goBack();
            (navigation as any).navigate("HistoryTab");
          }, 2000);
        } else {
          navigation.goBack();
          (navigation as any).navigate("RouteDetails");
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
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [isSubmitting]);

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
          <Text className="text-[#6B9BD4] font-bold mb-2" style={{ fontSize: 16.8 }}>Address</Text>
          <TextInput
            value={stop.address}
            onChangeText={(value) => handleAddressChange(stopIndex, value)}
            placeholder="Enter address"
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
                      <Text className="text-[#6B9BD4] text-xs mt-1">From Vault</Text>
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
            <Text className="text-[#9CA3AF] font-bold mb-2" style={{ fontSize: 16.8 }}>Unit / Apt</Text>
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
            <Text className="text-[#9CA3AF] font-bold mb-2" style={{ fontSize: 16.8 }}>Order #</Text>
            <TextInput
              value={stop.orderNumber}
              onChangeText={(value) => {
                const updatedStops = [...stops];
                updatedStops[stopIndex].orderNumber = value;
                setStops(updatedStops);
              }}
              placeholder="Order number"
              placeholderTextColor="#7A7F8A"
              className="bg-white/5 rounded-md px-4 py-3 text-white text-base"
              style={{ color: "#FFFFFF" }}
              keyboardType="number-pad"
              keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
            />
          </View>
        </View>

        {/* Delivery instructions */}
        <View className="mb-4">
          <Text className="text-[#6B9BD4] font-bold mb-2" style={{ fontSize: 16.8 }}>Instruction</Text>
          <View className="flex-row flex-wrap gap-2 mb-3">
            {DELIVERY_PRESETS.map((preset) => (
              <Pressable
                key={preset.id}
                onPress={() => handlePresetSelect(stopIndex, preset.id)}
                className={`px-3 py-2 rounded-md ${
                  stop.selectedPreset === preset.id ? "bg-[#6B9BD4]" : "bg-white/10"
                }`}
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
                stop.selectedPreset === "custom" ? "bg-[#6B9BD4]" : "bg-white/10"
              }`}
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

        {/* Tip amount */}
        <View className="mb-4">
          <Text className="text-[#6B9BD4] font-bold mb-2" style={{ fontSize: 16.8 }}>Tip</Text>
          <View className="flex-row items-center bg-white/5 rounded-md px-4 py-3" style={{ width: '30%' }}>
            <Text className="text-white text-base mr-2">$</Text>
            <TextInput
              value={stop.tipAmount}
              onChangeText={(value) => {
                const updatedStops = [...stops];
                updatedStops[stopIndex].tipAmount = value;
                setStops(updatedStops);
              }}
              placeholder="0.00"
              placeholderTextColor="#7A7F8A"
              keyboardType="decimal-pad"
              className="flex-1 text-white text-base"
              style={{ color: "#FFFFFF" }}
              keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
            />
          </View>
        </View>
      </View>
    );
  };

  return (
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
          <View className="flex-row items-center mb-1">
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

            {/* Add another stop button */}
            <Pressable
              onPress={handleAddStop}
              className="bg-white/5 rounded-md p-4 mb-6 flex-row items-center justify-center active:opacity-70"
            >
              <Text className="text-[#6B9BD4] font-bold" style={{ fontSize: 24 }}>+</Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>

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
              className={`rounded-xl py-4 items-center justify-center ${
                hasAddress ? "bg-[#6B9BD4]" : "bg-white/10"
              }`}
              style={{ minHeight: 56 }}
            >
              <Animated.View style={{ position: 'absolute', opacity: routeButtonTextOpacity }}>
                <Text className={`text-lg font-bold ${hasAddress ? "text-[#0F1112]" : "text-[#9CA3AF]"}`}>
                  {currentRoute ? "Add to Route" : "Route"}
                </Text>
              </Animated.View>
              <Animated.View 
                style={{ 
                  position: 'absolute', 
                  opacity: routeButtonCheckOpacity,
                  transform: [{ scale: routeButtonCheckScale }],
                }}
              >
                <Ionicons name="checkmark-circle" size={26} color="#0F1112" />
              </Animated.View>
            </Pressable>
          </Animated.View>
        </View>
      </Animated.View>
    </SafeAreaView>
  );
}

