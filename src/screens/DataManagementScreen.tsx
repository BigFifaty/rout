import React, { useState, useRef } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  Alert,
  ActivityIndicator,
  Animated,
  PanResponder,
  Dimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { useDeliveryStore } from "../state/delivery-store";
import { useTipHistoryStore } from "../state/tip-history-store";
import { resetUsageData } from "../utils/data-reset";
import * as Haptics from "expo-haptics";
import { useSettingsStore, isProActive, HERO_THEMES } from "../state/settings-store";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

export default function DataManagementScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const deliveryStore = useDeliveryStore();
  const { clearTodayTips } = useTipHistoryStore();
  const [isResetting, setIsResetting] = useState(false);

  // Theme integration
  const { heroThemeId } = useSettingsStore();
  const effectiveThemeId = isProActive() ? heroThemeId : "rout-blue";
  const currentTheme = HERO_THEMES.find(t => t.id === effectiveThemeId) || HERO_THEMES[0];
  const activeColor = currentTheme.colors.iconGlow;

  // Pan responder for swipe right from left edge to close
  const panX = useRef(new Animated.Value(0)).current;
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (evt) => {
        return evt.nativeEvent.pageX < 30;
      },
      onStartShouldSetPanResponderCapture: (evt) => {
        return evt.nativeEvent.pageX < 30;
      },
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dx) > Math.abs(gestureState.dy) && gestureState.dx > 10;
      },
      onMoveShouldSetPanResponderCapture: (_, gestureState) => {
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
          navigation.goBack();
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

  const handleClose = () => {
    navigation.goBack();
  };

  const handleClearTodayTips = async () => {
    Alert.alert(
      "Clear Today's Tips",
      "This will remove all tips added today (after 3am). Historical tips and statistics will be preserved.\n\nThis cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear Today's Tips",
          style: "destructive",
          onPress: async () => {
            try {
              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              clearTodayTips();
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              Alert.alert("Success", "Today's tips cleared.");
            } catch (error) {
              console.error("[DataManagement] Failed to clear tips:", error);
              Alert.alert("Error", "Failed to clear tips. Please try again.");
            }
          },
        },
      ]
    );
  };

  const handleClearRoutesOnly = async () => {
    Alert.alert(
      "Clear Routes Only",
      "This will remove all completed routes from your history. Visit counts and statistics will be preserved.\n\nThis cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear Routes",
          style: "destructive",
          onPress: async () => {
            try {
              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              deliveryStore.clearRoutesOnly();
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              Alert.alert("Success", "All routes cleared.");
            } catch (error) {
              console.error("[DataManagement] Failed to clear routes:", error);
              Alert.alert("Error", "Failed to clear routes. Please try again.");
            }
          },
        },
      ]
    );
  };

  const handleResetUsageData = async () => {
    Alert.alert(
      "Reset Usage Data",
      "This will permanently clear all route history, visit counts, and statistics on this device. Geofencing data will be preserved.\n\nThis cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset",
          style: "destructive",
          onPress: async () => {
            setIsResetting(true);
            try {
              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              await resetUsageData();
              deliveryStore.resetUsageData();
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              Alert.alert("Success", "History & stats reset on this device.");
            } catch (error) {
              console.error("[DataManagement] Failed to reset usage data:", error);
              Alert.alert("Error", "Failed to reset data. Please try again.");
            } finally {
              setIsResetting(false);
            }
          },
        },
      ]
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
            <Text className="text-white text-3xl font-bold">Data Management</Text>
          </View>
        </View>

        {/* Content */}
        <ScrollView className="flex-1 px-6 pt-5" showsVerticalScrollIndicator={false}>
          <Pressable
            onPress={handleClearTodayTips}
            disabled={isResetting}
            className="bg-[#1A1D20] rounded-md p-4 mb-3 active:opacity-70"
          >
            <View className="flex-row items-center">
              <Ionicons name="calendar-outline" size={17} color="#9CA3AF" style={{ marginRight: 12 }} />
              <View className="flex-1">
                <Text className="text-white text-base font-bold mb-1">
                  Clear Today's Tips
                </Text>
                <Text className="text-[#9CA3AF] text-sm leading-relaxed">
                  Remove all tips added today (after 3am)
                </Text>
              </View>
            </View>
          </Pressable>

          <Pressable
            onPress={handleClearRoutesOnly}
            disabled={isResetting}
            className="bg-[#1A1D20] rounded-md p-4 mb-3 active:opacity-70"
          >
            <View className="flex-row items-center">
              <Ionicons name="trash-outline" size={17} color="#EF4444" style={{ marginRight: 12 }} />
              <View className="flex-1">
                <Text className="text-white text-base font-bold mb-1">
                  Clear Routes Only
                </Text>
                <Text className="text-[#9CA3AF] text-sm leading-relaxed">
                  Remove all completed routes from history
                </Text>
              </View>
            </View>
          </Pressable>

          <Pressable
            onPress={handleResetUsageData}
            disabled={isResetting}
            className="bg-[#1A1D20] rounded-md p-4 mb-3 active:opacity-70"
          >
            <View className="flex-row items-center">
              {isResetting ? (
                <ActivityIndicator size="small" color="#9CA3AF" style={{ marginRight: 12 }} />
              ) : (
                <Ionicons name="trash" size={17} color="#EF4444" style={{ marginRight: 12 }} />
              )}
              <View className="flex-1">
                <Text className="text-white text-base font-bold mb-1">
                  Reset Usage Data
                </Text>
                <Text className="text-[#9CA3AF] text-sm leading-relaxed">
                  Clear all route history, visit counts, and statistics
                </Text>
              </View>
            </View>
          </Pressable>
        </ScrollView>
      </Animated.View>
    </SafeAreaView>
  );
}
