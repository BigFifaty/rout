import React, { useEffect, useRef } from "react";
import { View, Text, Pressable, Animated } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { useSettingsStore } from "../state/settings-store";

interface GateCodePreAlertBannerProps {
  gateCode: string;
  onDismiss: () => void;
  autoDismissMs?: number;
}

const BANNER_AUTO_DISMISS_MS = 6000; // 6 seconds default

export default function GateCodePreAlertBanner({
  gateCode,
  onDismiss,
  autoDismissMs = BANNER_AUTO_DISMISS_MS,
}: GateCodePreAlertBannerProps) {
  const { hapticsEnabled } = useSettingsStore();
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(-100)).current;
  const autoDismissTimer = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    // Trigger haptics on show
    if (hapticsEnabled) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }

    // Animate in
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start();

    // Auto-dismiss after delay
    autoDismissTimer.current = setTimeout(() => {
      handleDismiss();
    }, autoDismissMs);

    return () => {
      if (autoDismissTimer.current) {
        clearTimeout(autoDismissTimer.current);
      }
    };
  }, []);

  const handleDismiss = () => {
    // Animate out
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: -100,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onDismiss();
    });
  };

  const handleCopyCode = async () => {
    await Clipboard.setStringAsync(gateCode);
    if (hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    handleDismiss();
  };

  return (
    <Animated.View
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 50,
        opacity: fadeAnim,
        transform: [{ translateY: slideAnim }],
      }}
    >
      <View className="bg-[#6B9BD4] border-b-2 border-[#0F1112] px-4 pt-14 pb-3">
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center flex-1">
            <Ionicons name="lock-closed" size={20} color="#0F1112" />
            <View className="ml-3 flex-1">
              <Text className="text-[#0F1112] text-xs font-bold uppercase tracking-wide mb-1">
                Gate Code
              </Text>
              <Text className="text-[#0F1112] text-2xl font-bold">
                {gateCode}
              </Text>
            </View>
          </View>
          <View className="flex-row items-center">
            <Pressable
              onPress={handleCopyCode}
              className="bg-[#0F1112] rounded-md py-2 px-3 mr-2 active:opacity-90"
            >
              <Ionicons name="copy-outline" size={16} color="#6B9BD4" />
            </Pressable>
            <Pressable
              onPress={handleDismiss}
              className="p-1 active:opacity-60"
            >
              <Ionicons name="close-circle" size={24} color="#0F1112" />
            </Pressable>
          </View>
        </View>
      </View>
    </Animated.View>
  );
}
