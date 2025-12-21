import React, { useState } from "react";
import {
  Modal,
  View,
  Text,
  Pressable,
  ActivityIndicator,
  Alert,
  Platform,
  Animated,
  Dimensions,
} from "react-native";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import { extractScheduleFromImage } from "../api/image-ocr";
import { ScheduleEntry } from "../state/schedule-store";
import { useScheduleStore } from "../state/schedule-store";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

interface ScheduleScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onScheduleExtracted: (entries: { dayOfWeek: number; startTime: string }[]) => void;
}

export default function ScheduleScannerModal({
  visible,
  onClose,
  onScheduleExtracted,
}: ScheduleScannerModalProps) {
  const insets = useSafeAreaInsets();
  const [isProcessing, setIsProcessing] = useState(false);
  const { setScheduleImageUri } = useScheduleStore();

  // Animation values
  const backdropOpacity = React.useRef(new Animated.Value(0)).current;
  const sheetTranslateY = React.useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  // Animate backdrop and sheet
  React.useEffect(() => {
    if (visible) {
      // Reset values
      backdropOpacity.setValue(0);
      sheetTranslateY.setValue(SCREEN_HEIGHT);

      // Animate backdrop fade in
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }).start();

      // Animate sheet slide up
      Animated.timing(sheetTranslateY, {
        toValue: 0,
        duration: 300,
        easing: (t) => 1 - Math.pow(1 - t, 3), // Ease out cubic
        useNativeDriver: true,
      }).start();
    } else {
      // Animate out
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: SCREEN_HEIGHT,
          duration: 250,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible]);

  const handlePickFromLibrary = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (status !== "granted") {
        Alert.alert(
          "Permission Required",
          "Photo library access is needed to select schedule photos.",
          [{ text: "OK" }]
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: "images" as any,
        quality: 1,
        allowsEditing: false,
      });

      if (!result.canceled && result.assets[0]) {
        await processImage(result.assets[0]);
      }
    } catch (error) {
      console.error("[ScheduleScanner] Error picking from library:", error);
      Alert.alert("Error", "Failed to access photo library. Please try again.");
    }
  };

  const handleTakePhoto = async () => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();

      if (status !== "granted") {
        Alert.alert(
          "Permission Required",
          "Camera access is needed to take schedule photos.",
          [{ text: "OK" }]
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: "images" as any,
        quality: 1,
        allowsEditing: false,
      });

      if (!result.canceled && result.assets[0]) {
        // Save image URI before processing
        setScheduleImageUri(result.assets[0].uri);
        await processImage(result.assets[0]);
      }
    } catch (error) {
      console.error("[ScheduleScanner] Error taking photo:", error);
      Alert.alert("Error", "Failed to access camera. Please try again.");
    }
  };

  const processImage = async (asset: ImagePicker.ImagePickerAsset) => {
    setIsProcessing(true);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    try {
      const entries = await extractScheduleFromImage(asset);

      if (entries.length === 0) {
        Alert.alert(
          "No Schedule Found",
          "We couldn't extract schedule information from this image. Please try a different photo or check that the schedule is clearly visible.",
          [{ text: "OK" }]
        );
        setIsProcessing(false);
        return;
      }

      // Success - pass entries to parent
      onScheduleExtracted(entries);
      onClose();
    } catch (error) {
      console.error("[ScheduleScanner] Error processing image:", error);
      Alert.alert(
        "Error",
        "Failed to process schedule image. Please try again.",
        [{ text: "OK" }]
      );
    } finally {
      setIsProcessing(false);
    }
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      {/* Backdrop */}
      <Animated.View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "#000",
          opacity: backdropOpacity.interpolate({
            inputRange: [0, 1],
            outputRange: [0, 0.5],
          }),
        }}
      >
        <Pressable style={{ flex: 1 }} onPress={onClose} />
      </Animated.View>

      {/* Sheet */}
      <Animated.View
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          transform: [{ translateY: sheetTranslateY }],
        }}
        pointerEvents="box-none"
      >
        <BlurView intensity={20} tint="dark" style={{ borderRadius: 24, overflow: "hidden" }}>
          <View
            style={{
              backgroundColor: "rgba(26, 29, 32, 0.95)",
              paddingTop: 20,
              paddingBottom: insets.bottom + 20,
              paddingHorizontal: 24,
            }}
          >
            {/* Header */}
            <View className="flex-row items-center justify-between mb-6">
              <Text className="text-white text-xl font-bold">Scan Schedule</Text>
              <Pressable
                onPress={onClose}
                className="p-2 -mr-2 active:opacity-70"
              >
                <Ionicons name="close" size={24} color="#9CA3AF" />
              </Pressable>
            </View>

            {/* Description */}
            <Text className="text-[#9CA3AF] text-sm mb-6">
              Take a photo or import a screenshot of your work schedule to automatically extract your shift times.
            </Text>

            {/* Loading State */}
            {isProcessing && (
              <View className="items-center justify-center py-8">
                <ActivityIndicator size="large" color="#3B82F6" />
                <Text className="text-[#9CA3AF] text-sm mt-4">
                  Processing schedule...
                </Text>
              </View>
            )}

            {/* Action Buttons */}
            {!isProcessing && (
              <View style={{ gap: 12 }}>
                <Pressable
                  onPress={handlePickFromLibrary}
                  className="bg-white/10 rounded-2xl p-4 flex-row items-center active:opacity-70"
                >
                  <View className="w-12 h-12 bg-white/10 rounded-xl items-center justify-center mr-4">
                    <Ionicons name="images-outline" size={24} color="#3B82F6" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base font-semibold">
                      Import from Photos
                    </Text>
                    <Text className="text-[#9CA3AF] text-sm">
                      Select a schedule screenshot
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color="#9CA3AF" />
                </Pressable>

                <Pressable
                  onPress={handleTakePhoto}
                  className="bg-white/10 rounded-2xl p-4 flex-row items-center active:opacity-70"
                >
                  <View className="w-12 h-12 bg-white/10 rounded-xl items-center justify-center mr-4">
                    <Ionicons name="camera-outline" size={24} color="#3B82F6" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base font-semibold">
                      Take Photo
                    </Text>
                    <Text className="text-[#9CA3AF] text-sm">
                      Capture your schedule
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color="#9CA3AF" />
                </Pressable>
              </View>
            )}
          </View>
        </BlurView>
      </Animated.View>
    </Modal>
  );
}
