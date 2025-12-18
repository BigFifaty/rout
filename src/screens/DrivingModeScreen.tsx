import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  Pressable,
  SafeAreaView,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useDeliveryStore } from "../state/delivery-store";
import { useNavigation } from "@react-navigation/native";
import { openSingleAddressInMaps } from "../utils/maps";
import { GestureDetector, Gesture } from "react-native-gesture-handler";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  runOnJS,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { useSettingsStore } from "../state/settings-store";

export default function DrivingModeScreen() {
  const navigation = useNavigation();
  const { currentRoute, removeAddressFromCurrentRoute } = useDeliveryStore();
  const { hapticsEnabled } = useSettingsStore();
  const [currentStopIndex, setCurrentStopIndex] = useState(0);

  const translateX = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateX: translateX.value }],
    };
  });

  // If no route, navigate back to Home
  useEffect(() => {
    if (!currentRoute || currentRoute.addresses.length === 0) {
      navigation.goBack();
    }
  }, [currentRoute, navigation]);
  
  if (!currentRoute || currentRoute.addresses.length === 0) {
    return null; // Return null while navigating back
  }

  const currentStop = currentRoute.addresses[currentStopIndex];
  const isLastStop = currentStopIndex === currentRoute.addresses.length - 1;

  const handleMarkDone = () => {
    if (hapticsEnabled) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }

    Alert.alert(
      "Mark Complete",
      `Mark ${currentStop.address.split(",")[0]} as completed?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Complete",
          style: "default",
          onPress: () => {
            removeAddressFromCurrentRoute(currentStop.id);
            if (isLastStop) {
              navigation.goBack();
            } else {
              setCurrentStopIndex(0); // Reset to first stop after removal
            }
          },
        },
      ]
    );
  };

  const handleNext = () => {
    if (hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    if (!isLastStop) {
      setCurrentStopIndex(currentStopIndex + 1);
    }
  };

  const handlePrevious = () => {
    if (hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    if (currentStopIndex > 0) {
      setCurrentStopIndex(currentStopIndex - 1);
    }
  };

  const handleOpenMaps = async () => {
    if (hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    try {
      await openSingleAddressInMaps(currentStop.address);
    } catch (error) {
      Alert.alert("Error", "Could not open Apple Maps");
    }
  };

  // Swipe gesture to mark done
  const swipeGesture = Gesture.Pan()
    .onUpdate((event) => {
      if (event.translationX > 0) {
        translateX.value = event.translationX;
      }
    })
    .onEnd((event) => {
      if (event.translationX > 150) {
        // Threshold for swipe
        runOnJS(handleMarkDone)();
      }
      translateX.value = withSpring(0);
    });

  return (
    <SafeAreaView className="flex-1 bg-[#0F1112]">
      {/* Header */}
      <View className="px-6 pt-4 pb-4 border-b border-[#6B9BD4]/20">
        <View className="flex-row items-center justify-between">
          <Pressable
            onPress={() => navigation.goBack()}
            className="p-1 -ml-1 active:opacity-60"
          >
            <Ionicons name="arrow-back" size={24} color="#6B9BD4" />
          </Pressable>
          <Text className="text-[#6B9BD4] text-sm font-bold">
            STOP {currentStopIndex + 1} OF {currentRoute.addresses.length}
          </Text>
          <View className="w-8" />
        </View>
      </View>

      {/* Main Content */}
      <GestureDetector gesture={swipeGesture}>
        <Animated.View style={[{ flex: 1 }, animatedStyle]} className="px-6 pt-8">
          {/* Address */}
          <View className="mb-6">
            <Text className="text-white text-4xl font-bold mb-2 leading-tight">
              {currentStop.address.split(",")[0]}
            </Text>
            {currentStop.apartmentNumber && (
              <Text className="text-[#6B9BD4] text-2xl font-bold">
                {currentStop.apartmentNumber}
              </Text>
            )}
          </View>

          {/* Gate Code - Large */}
          {currentStop.gateCode && (
            <View className="bg-[#6B9BD4] rounded-xl p-6 mb-6">
              <Text className="text-[#0F1112] text-sm font-bold mb-2">
                GATE CODE
              </Text>
              <Text className="text-[#0F1112] text-5xl font-bold tracking-widest">
                {currentStop.gateCode}
              </Text>
            </View>
          )}

          {/* Special Instructions */}
          {currentStop.specialInstructions && (
            <View className="bg-[#6B9BD4]/10 border-l-4 border-[#6B9BD4] rounded-md p-4 mb-4">
              <Text className="text-white text-xl font-medium leading-relaxed">
                {currentStop.specialInstructions}
              </Text>
            </View>
          )}

          {/* Notes */}
          {(currentStop.originalInstructions || currentStop.notes) && (
            <View className="bg-white/5 rounded-md p-4 mb-4">
              <Text className="text-[#9CA3AF] text-lg leading-relaxed">
                {currentStop.originalInstructions || currentStop.notes}
              </Text>
            </View>
          )}

          {/* Swipe Hint */}
          <View className="mt-8 flex-row items-center justify-center">
            <Ionicons name="arrow-forward" size={20} color="#6B9BD4" />
            <Text className="text-[#6B9BD4] text-sm font-medium ml-2">
              Swipe right to mark complete
            </Text>
          </View>
        </Animated.View>
      </GestureDetector>

      {/* Bottom Controls */}
      <View className="px-6 pb-6 pt-4 border-t border-[#6B9BD4]/20">
        <View className="flex-row items-center space-x-3 mb-3">
          <Pressable
            onPress={handleOpenMaps}
            className="flex-1 bg-[#6B9BD4] rounded-md py-4 flex-row items-center justify-center active:opacity-90"
          >
            <Ionicons name="navigate" size={20} color="#0F1112" />
            <Text className="text-[#0F1112] text-base font-bold ml-2">
              Open Maps
            </Text>
          </Pressable>
          <Pressable
            onPress={handleMarkDone}
            className="flex-1 bg-white/10 border border-[#6B9BD4]/30 rounded-md py-4 flex-row items-center justify-center active:opacity-60"
          >
            <Ionicons name="checkmark-circle" size={20} color="#6B9BD4" />
            <Text className="text-[#6B9BD4] text-base font-bold ml-2">
              Mark Done
            </Text>
          </Pressable>
        </View>

        {/* Navigation Pills */}
        <View className="flex-row items-center justify-center space-x-3">
          <Pressable
            onPress={handlePrevious}
            disabled={currentStopIndex === 0}
            className="bg-white/10 rounded-full p-3 active:opacity-60 disabled:opacity-30"
          >
            <Ionicons name="chevron-back" size={20} color="#6B9BD4" />
          </Pressable>
          <Text className="text-[#9CA3AF] text-sm font-medium">
            Stop {currentStopIndex + 1} / {currentRoute.addresses.length}
          </Text>
          <Pressable
            onPress={handleNext}
            disabled={isLastStop}
            className="bg-white/10 rounded-full p-3 active:opacity-60 disabled:opacity-30"
          >
            <Ionicons name="chevron-forward" size={20} color="#6B9BD4" />
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}
