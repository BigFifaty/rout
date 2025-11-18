import React, { useState, useRef, useEffect } from "react";
import { View, Text, Pressable, ScrollView, Switch, Alert, ActivityIndicator, Animated, LayoutAnimation, UIManager, Platform, PanResponder, Dimensions, Linking, TextInput, useColorScheme } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSettingsStore } from "../state/settings-store";
import { SafeAreaView } from "react-native-safe-area-context";
import { useDebugStore } from "../state/debug-store";
import { API_URL } from "../utils/api-config";
import { UPLOAD_MODE } from "../utils/image-upload-helper";
import * as Clipboard from "expo-clipboard";
import { useNavigation } from "@react-navigation/native";
import { useDeliveryStore } from "../state/delivery-store";
import { useTipHistoryStore } from "../state/tip-history-store";
import { resetUsageData } from "../utils/data-reset";
import * as Haptics from "expo-haptics";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { checkAllPermissions, openDeviceSettings } from "../utils/permissions-helper";
import AlwaysLocationPrompt from "../components/AlwaysLocationPrompt";
import * as Notifications from "expo-notifications";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

// Enable LayoutAnimation for Android
if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function SettingsScreen() {
  const navigation = useNavigation();
  const colorScheme = useColorScheme();
  const deliveryStore = useDeliveryStore();
  const { clearTodayTips } = useTipHistoryStore();
  const {
    proximityAlertsEnabled,
    backgroundGeofencingEnabled,
    notificationsEnabled,
    speakNotesEnabled,
    hapticsEnabled,
    autoStartRoute,
    storeAddress,
    nightlyGoal,
    setProximityAlerts,
    setBackgroundGeofencing,
    setNotifications,
    setSpeakNotes,
    setHaptics,
    setAutoStartRoute,
    setStoreAddress,
    setNightlyGoal,
  } = useSettingsStore();

  const { debugEnabled, setDebugEnabled, setLastError, lastError } =
    useDebugStore();
  const [isResetting, setIsResetting] = useState(false);
  const [devToolsOpen, setDevToolsOpen] = useState(false);
  const chevronRotation = useRef(new Animated.Value(0)).current;
  const [showAlwaysLocationPrompt, setShowAlwaysLocationPrompt] = useState(false);
  const [permissionStatus, setPermissionStatus] = useState({
    location: { granted: false, hasAlways: false },
    notifications: { granted: false },
  });

  // Pan animation for swipe to close
  const panX = useRef(new Animated.Value(0)).current;

  const handleClose = () => {
    // Reset pan animation first
    panX.setValue(0);
    // Navigation will handle slide out animation automatically
    navigation.goBack();
  };

  // Pan responder for swipe left to close (swipe from left edge to right)
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (evt) => {
        // Only respond if starting from the left edge (first 20px)
        return evt.nativeEvent.pageX < 20;
      },
      onMoveShouldSetPanResponder: (_, gestureState) => {
        // Only respond to rightward horizontal swipes
        return Math.abs(gestureState.dx) > Math.abs(gestureState.dy) && gestureState.dx > 10;
      },
      onPanResponderGrant: () => {
        // Stop any ongoing animations
        panX.stopAnimation(() => {
          panX.setValue(0);
        });
      },
      onPanResponderMove: (_, gestureState) => {
        // Only allow rightward swipes (positive dx)
        if (gestureState.dx > 0) {
          panX.setValue(gestureState.dx);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dx > 100) {
          // Swiped right enough to close
          handleClose();
        } else {
          // Snap back to original position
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

  // Load dev tools open state from AsyncStorage
  useEffect(() => {
    const loadDevToolsState = async () => {
      try {
        const saved = await AsyncStorage.getItem("rout.devtools.open");
        if (saved !== null) {
          const isOpen = JSON.parse(saved);
          setDevToolsOpen(isOpen);
          chevronRotation.setValue(isOpen ? 1 : 0);
        }
      } catch (error) {
        console.error("[Settings] Failed to load dev tools state:", error);
      }
    };
    loadDevToolsState();
  }, []);

  // Load permission status
  useEffect(() => {
    const loadPermissions = async () => {
      const status = await checkAllPermissions();
      setPermissionStatus(status);
    };
    loadPermissions();

    // Refresh permissions when screen is focused
    const unsubscribe = navigation.addListener("focus", loadPermissions);
    return unsubscribe;
  }, [navigation]);

  // Save dev tools open state to AsyncStorage
  const toggleDevTools = async () => {
    const newState = !devToolsOpen;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setDevToolsOpen(newState);

    // Animate chevron rotation
    Animated.timing(chevronRotation, {
      toValue: newState ? 1 : 0,
      duration: 300,
      useNativeDriver: true,
    }).start();

    // Save to AsyncStorage
    try {
      await AsyncStorage.setItem("rout.devtools.open", JSON.stringify(newState));
    } catch (error) {
      console.error("[Settings] Failed to save dev tools state:", error);
    }
  };

  const chevronRotate = chevronRotation.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "180deg"],
  });

  const copyToClipboard = async (text: string) => {
    await Clipboard.setStringAsync(text);
    Alert.alert("Copied", "Copied to clipboard");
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
              console.error("[Settings] Failed to clear routes:", error);
              Alert.alert("Error", "Failed to clear routes. Please try again.");
            }
          },
        },
      ]
    );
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
              console.error("[Settings] Failed to clear today's tips:", error);
              Alert.alert("Error", "Failed to clear today's tips. Please try again.");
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
              console.error("[Settings] Failed to reset usage data:", error);
              Alert.alert("Error", "Failed to reset data. Please try again.");
            } finally {
              setIsResetting(false);
            }
          },
        },
      ]
    );
  };

  const handleProximityAlertsToggle = async (value: boolean) => {
    if (value) {
      // Check current permission state
      const currentPermissions = await checkAllPermissions();

      if (!currentPermissions.location.granted) {
        // First time - request foreground permission
        console.log("[Proximity] First toggle ON - requesting location permissions");
        const { requestLocationPermissions } = await import("../utils/permissions-helper");
        const result = await requestLocationPermissions();

        if (!result.granted) {
          // User denied foreground location
          setProximityAlerts(false);
          return;
        }

        if (!result.hasAlways) {
          // User granted foreground but not Always - show upgrade prompt
          setShowAlwaysLocationPrompt(true);
        }

        // Reload permission status
        const updatedPermissions = await checkAllPermissions();
        setPermissionStatus(updatedPermissions);
      } else if (!currentPermissions.location.hasAlways) {
        // Has foreground but not Always - show upgrade prompt
        setShowAlwaysLocationPrompt(true);
      }
    }

    setProximityAlerts(value);
  };

  /**
   * Helper function to check and request notification permissions
   * Returns true if permission is granted, false otherwise
   */
  const checkAndRequestNotificationPermission = async (): Promise<boolean> => {
    try {
      const { status: currentStatus } = await Notifications.getPermissionsAsync();
      if (currentStatus === "granted") {
        return true;
      }
      
      const { status: finalStatus } = await Notifications.requestPermissionsAsync();
      return finalStatus === "granted";
    } catch (error) {
      console.error("[Settings] Error checking/requesting notification permissions:", error);
      return false;
    }
  };

  const handleNotificationsToggle = async (value: boolean) => {
    if (value) {
      // When turning ON, check and request permission first
      const hasPermission = await checkAndRequestNotificationPermission();
      
      if (!hasPermission) {
        // Permission not granted - show alert and turn toggle back OFF
        setNotifications(false);
        Alert.alert(
          "Notifications Required",
          "Notifications are required for proximity alerts. Please enable notifications in Settings.",
          [
            { text: "Cancel", style: "cancel" },
            { 
              text: "Open Settings", 
              onPress: () => {
                if (Platform.OS === "ios") {
                  Linking.openURL("app-settings:");
                } else {
                  Linking.openSettings();
                }
              }
            },
          ]
        );
        return;
      }
      
      // Permission granted - persist the setting
      setNotifications(true);
    } else {
      // Turning OFF - just persist the setting
      setNotifications(false);
    }
  };

  const SettingRow = ({
    icon,
    title,
    description,
    value,
    onValueChange,
    warningMessage,
  }: {
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    description: string;
    value: boolean;
    onValueChange: (value: boolean) => void;
    warningMessage?: string;
  }) => (
    <View className="bg-white/5 rounded-md p-4 mb-3">
      <View className="flex-row items-start">
        <View className="bg-[#6B9BD4] w-10 h-10 rounded-full items-center justify-center mr-3">
          <Ionicons name={icon} size={20} color="#0F1112" />
        </View>
        <View className="flex-1 mr-3">
          <View className="flex-row items-center mb-1">
            <Text className="text-white text-base font-bold">{title}</Text>
            {warningMessage && (
              <View className="ml-2">
                <Ionicons name="warning" size={16} color="#F59E0B" />
              </View>
            )}
          </View>
          <Text className="text-[#9CA3AF] text-sm leading-relaxed">
            {description}
          </Text>
          {warningMessage && (
            <Pressable
              onPress={() => openDeviceSettings()}
              className="mt-2 flex-row items-start active:opacity-70"
            >
              <Ionicons name="information-circle" size={14} color="#F59E0B" style={{ marginTop: 2, marginRight: 6 }} />
              <Text className="text-[#F59E0B] text-xs leading-relaxed flex-1">
                {warningMessage}
              </Text>
            </Pressable>
          )}
        </View>
        <Switch
          value={value}
          onValueChange={onValueChange}
          trackColor={{ false: "#374151", true: "#6B9BD4" }}
          thumbColor="#FFFFFF"
          ios_backgroundColor="#374151"
          style={{ transform: [{ scale: 0.9 }] }}
        />
      </View>
    </View>
  );

  return (
    <SafeAreaView className="flex-1 bg-[#0F1112]" edges={["top"]}>
      <Animated.View
        style={{
          flex: 1,
          transform: [
            { translateX: panX },
          ],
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
            <Text className="text-white text-3xl font-bold">Settings</Text>
          </View>
        </View>

      {/* Settings List */}
      <ScrollView className="flex-1 px-6 pt-5" showsVerticalScrollIndicator={false}>
        {/* General Section */}
        <View className="mb-6">
          <Text className="text-[#9CA3AF] font-bold mb-3 uppercase tracking-wide" style={{ fontSize: 15 }}>
            General
          </Text>

          {/* Store Location Field */}
          <View className="bg-white/5 rounded-md p-4 mb-3">
            <View className="flex-row items-center mb-2">
              <View className="bg-[#6B9BD4]/20 w-10 h-10 rounded-full items-center justify-center mr-3">
                <Ionicons name="storefront-outline" size={20} color="#6B9BD4" />
              </View>
              <View className="flex-1">
                <Text className="text-white text-base font-bold mb-1">
                  Store Location
                </Text>
                <Text className="text-[#9CA3AF] text-sm leading-relaxed mb-3">
                  Used as your return stop and for ETA calculations.
                </Text>
                <TextInput
                  value={storeAddress}
                  onChangeText={setStoreAddress}
                  placeholder="Enter store address"
                  placeholderTextColor="#7A7F8A"
                  className="bg-white/5 rounded-md px-4 py-3 text-white text-base"
                  style={{ color: "#FFFFFF" }}
                  keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
                  multiline={false}
                />
              </View>
            </View>
          </View>

          {/* Nightly Goal Field */}
          <View className="bg-white/5 rounded-md p-4 mb-3">
            <View className="flex-row items-center mb-2">
              <View className="bg-[#6B9BD4]/20 w-10 h-10 rounded-full items-center justify-center mr-3">
                <Ionicons name="trophy-outline" size={20} color="#6B9BD4" />
              </View>
              <View className="flex-1">
                <Text className="text-white text-base font-bold mb-1">
                  Nightly Goal
                </Text>
                <Text className="text-[#9CA3AF] text-sm leading-relaxed mb-3">
                  Set a daily tip goal to receive pace-to-goal notifications mid-shift.
                </Text>
                <TextInput
                  value={nightlyGoal !== null ? nightlyGoal.toString() : ""}
                  onChangeText={(text) => {
                    const cleaned = text.replace(/[^0-9.]/g, "");
                    if (cleaned === "") {
                      setNightlyGoal(null);
                    } else {
                      const num = parseFloat(cleaned);
                      if (!isNaN(num) && num > 0) {
                        setNightlyGoal(num);
                      }
                    }
                  }}
                  placeholder="e.g., $80"
                  placeholderTextColor="#7A7F8A"
                  className="bg-white/5 rounded-md px-4 py-3 text-white text-base"
                  style={{ color: "#FFFFFF" }}
                  keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
                  keyboardType="decimal-pad"
                  multiline={false}
                />
              </View>
            </View>
          </View>

          <SettingRow
            icon="phone-portrait"
            title="Haptic Feedback"
            description="Feel a subtle vibration when approaching stops or completing actions"
            value={hapticsEnabled}
            onValueChange={setHaptics}
          />

          <SettingRow
            icon="play-circle"
            title="Auto-Start Route"
            description="Automatically start navigation when uploading a route, skipping the edit screen"
            value={autoStartRoute}
            onValueChange={setAutoStartRoute}
          />
        </View>

        {/* Alerts & Notifications Section */}
        <View className="mb-6">
          <Text className="text-[#9CA3AF] font-bold mb-3 uppercase tracking-wide" style={{ fontSize: 15 }}>
            Alerts & Notifications
          </Text>

          <SettingRow
            icon="notifications"
            title="Notifications"
            description="Receive local push notifications for nearby stops and delivery alerts"
            value={notificationsEnabled}
            onValueChange={handleNotificationsToggle}
            warningMessage={
              notificationsEnabled && !permissionStatus.notifications.granted
                ? "Notifications are disabled in Settings. Tap to enable."
                : undefined
            }
          />

          <SettingRow
            icon="location"
            title="Proximity Alerts"
            description="Get notified when you approach delivery stops within 60 meters"
            value={proximityAlertsEnabled}
            onValueChange={handleProximityAlertsToggle}
            warningMessage={
              proximityAlertsEnabled && !permissionStatus.location.hasAlways
                ? "Requires Always Location permission. Tap to upgrade."
                : undefined
            }
          />

          <SettingRow
            icon="navigate-circle"
            title="Background Geofencing"
            description="Detect nearby stops even when the app is closed or in the background"
            value={backgroundGeofencingEnabled}
            onValueChange={setBackgroundGeofencing}
          />
        </View>

        {/* Data Management Section */}
        <View className="mb-6">
          <Text className="text-[#9CA3AF] font-bold mb-3 uppercase tracking-wide" style={{ fontSize: 15 }}>
            Data Management
          </Text>

          <Pressable
            onPress={handleClearTodayTips}
            disabled={isResetting}
            className="bg-white/5 rounded-md p-4 mb-3 active:opacity-70"
          >
            <View className="flex-row items-center">
              <View className="bg-[#6B9BD4]/20 w-10 h-10 rounded-full items-center justify-center mr-3">
                <Ionicons name="calendar-outline" size={20} color="#6B9BD4" />
              </View>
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
            className="bg-white/5 rounded-md p-4 mb-3 active:opacity-70"
          >
            <View className="flex-row items-center">
              <View className="bg-[#6B9BD4]/20 w-10 h-10 rounded-full items-center justify-center mr-3">
                <Ionicons name="trash-outline" size={20} color="#6B9BD4" />
              </View>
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
            className="bg-white/5 rounded-md p-4 mb-3 active:opacity-70"
          >
            <View className="flex-row items-center">
              <View className="bg-red-500/20 w-10 h-10 rounded-full items-center justify-center mr-3">
                {isResetting ? (
                  <ActivityIndicator size="small" color="#EF4444" />
                ) : (
                  <Ionicons name="trash" size={20} color="#EF4444" />
                )}
              </View>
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
        </View>

        {/* Background Location Info Section */}
        <View className="bg-[#6B9BD4]/10 rounded-md p-4 mb-6">
          <View className="flex-row items-start">
            <Ionicons name="information-circle" size={20} color="#6B9BD4" />
            <View className="flex-1 ml-3">
              <Text className="text-white text-sm font-bold mb-1">
                Background Location
              </Text>
              <Text className="text-[#9CA3AF] text-xs leading-relaxed">
                Proximity alerts require background location access to work
                while the app is in the background or when your screen is
                locked. You can manage this in Settings → Rout → Location.
              </Text>
            </View>
          </View>
        </View>

        {/* Developer Tools Accordion - Collapsed by default, at bottom */}
        {(__DEV__ || debugEnabled) && (
          <View className="mb-6">
            <Pressable
              onPress={toggleDevTools}
              className="bg-white/5 rounded-md p-4 mb-3 active:opacity-70"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <View className="flex-row items-center justify-between">
                <View className="flex-row items-center flex-1">
                  <View className="bg-[#6B9BD4] w-10 h-10 rounded-full items-center justify-center mr-3">
                    <Ionicons name="code-slash" size={20} color="#0F1112" />
                  </View>
                  <Text className="text-white text-base font-bold">
                    Developer Tools
                  </Text>
                </View>
                <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
                  <Ionicons name="chevron-down" size={20} color="#6B9BD4" />
                </Animated.View>
              </View>
            </Pressable>

            {devToolsOpen && (
              <>
                {/* Debug Mode Toggle */}
                <SettingRow
                  icon="bug"
                  title="Debug Mode"
                  description="Show detailed error messages and debug information"
                  value={debugEnabled}
                  onValueChange={setDebugEnabled}
                />

                {/* Debug Info Card */}
                <View className="bg-white/5 rounded-md p-4 mb-3">
                  <Text className="text-white text-base font-bold mb-3">Debug Info</Text>

                  <View className="mb-2">
                    <Text className="text-[#9CA3AF] text-xs mb-1">API URL</Text>
                    <Pressable onPress={() => copyToClipboard(API_URL)}>
                      <Text className="text-white text-sm">{API_URL}</Text>
                    </Pressable>
                  </View>

                  <View className="mb-2">
                    <Text className="text-[#9CA3AF] text-xs mb-1">Upload Mode</Text>
                    <Text className="text-white text-sm">{UPLOAD_MODE}</Text>
                  </View>

                  {lastError && (
                    <View className="mt-2 pt-2">
                      <Text className="text-red-400 text-xs font-bold mb-1">Last Error</Text>
                      <Pressable
                        onPress={() =>
                          copyToClipboard(
                            `Status: ${lastError.status}\nEndpoint: ${lastError.endpoint || "N/A"}\nBytes: ${lastError.bytesBase64 || 0}\nImage: ${lastError.imageMeta || "N/A"}\nMessage: ${lastError.message}`
                          )
                        }
                        className="active:opacity-60"
                      >
                        <Text className="text-red-400 text-xs">
                          Status: {lastError.status}
                        </Text>
                        {lastError.endpoint && (
                          <Text className="text-yellow-400 text-xs">
                            Endpoint: {lastError.endpoint}
                          </Text>
                        )}
                        {lastError.bytesBase64 !== undefined && (
                          <Text className="text-yellow-400 text-xs">
                            Bytes: {lastError.bytesBase64.toLocaleString()}
                          </Text>
                        )}
                        {lastError.imageMeta && (
                          <Text className="text-yellow-400 text-xs">
                            Image: {lastError.imageMeta}
                          </Text>
                        )}
                        <Text className="text-red-400 text-xs">
                          Msg: {lastError.message.substring(0, 100)}
                        </Text>
                        <Text className="text-gray-400 text-xs mt-1">Tap to copy</Text>
                      </Pressable>
                    </View>
                  )}
                </View>

                {/* Diagnostics Button */}
                <Pressable
                  onPress={() => (navigation as any).navigate("Diagnostics")}
                  className="bg-white/5 rounded-md p-4 mb-3 active:opacity-70"
                >
                  <View className="flex-row items-center">
                    <View className="bg-[#6B9BD4] w-10 h-10 rounded-full items-center justify-center mr-3">
                      <Ionicons name="medical" size={20} color="#0F1112" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-white text-base font-bold mb-1">
                        Diagnostics
                      </Text>
                      <Text className="text-[#9CA3AF] text-sm leading-relaxed">
                        View system information and debug logs
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color="#6B9BD4" />
                  </View>
                </Pressable>
              </>
            )}
          </View>
        )}

        {/* App Info */}
        <View className="items-center py-8">
          <View className="bg-[#6B9BD4] w-16 h-16 rounded-xl items-center justify-center mb-3">
            <Ionicons name="map" size={32} color="#0F1112" />
          </View>
          <Text className="text-white text-lg font-bold mb-1">Rout</Text>
          <Text className="text-[#9CA3AF] text-sm mb-1">
            Your route, remembered
          </Text>
          <Text className="text-[#9CA3AF]/60 text-xs">Version 2.2.0</Text>
        </View>

        <View className="h-6" />
      </ScrollView>

        {/* Always Location Prompt Modal */}
        <AlwaysLocationPrompt
          visible={showAlwaysLocationPrompt}
          onDismiss={() => setShowAlwaysLocationPrompt(false)}
        />
      </Animated.View>
    </SafeAreaView>
  );
}
