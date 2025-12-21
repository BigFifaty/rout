import { requestLocationPermissions } from "../utils/permissions-helper";
import Constants from "expo-constants";
import React, { useState, useRef, useEffect } from "react";
import { View, Text, Pressable, ScrollView, Switch, Alert, ActivityIndicator, Animated, LayoutAnimation, UIManager, Platform, PanResponder, Dimensions, Linking, TextInput, useColorScheme, Image, Modal } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSettingsStore, isProActive, HERO_THEMES } from "../state/settings-store";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useDebugStore } from "../state/debug-store";
import { API_URL } from "../utils/api-config";
import { UPLOAD_MODE } from "../utils/image-upload-helper";
import * as Clipboard from "expo-clipboard";
import { useNavigation } from "@react-navigation/native";
import { useDeliveryStore } from "../state/delivery-store";
import { useTipHistoryStore } from "../state/tip-history-store";
import { useVaultStore } from "../state/vault-store";
import { useMileageStore } from "../state/mileage-store";
import { resetUsageData } from "../utils/data-reset";
import { clearGeocodingCache } from "../utils/geocoding-service";
import { addDummyData, removeDummyData } from "../utils/dummy-data-manager";
import { exportMileageCSV } from "../utils/mileage-export";
import * as Haptics from "expo-haptics";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { checkAllPermissions, openDeviceSettings } from "../utils/permissions-helper";
import AlwaysLocationPrompt from "../components/AlwaysLocationPrompt";
import MonthPickerModal from "../components/MonthPickerModal";
import ProPaywallModal from "../components/ProPaywallModal";
import * as Notifications from "expo-notifications";
import { bulkDeletePhotos, PhotoCleanupTimeRange } from "../utils/photo-cleanup";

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
    notificationsEnabled,
    speakNotesEnabled,
    hapticsEnabled,
    autoStartRoute,
    autoSelectLastScreenshot,
    showReturnToStoreWidget,
    storeAddress,
    dummyDataEnabled,
    dummyRouteOnOCR,
    showTips,
    trackMileage,
    mileageRate,
    setProximityAlerts,
    setBackgroundGeofencing,
    setNotifications,
    setSpeakNotes,
    setHaptics,
    setAutoStartRoute,
    setAutoSelectLastScreenshot,
    setShowReturnToStoreWidget,
    setStoreAddress,
    setDummyDataEnabled,
    setDummyRouteOnOCR,
    setShowTips,
    setTrackMileage,
    setMileageRate,
    forceGlobalPro,
    setForceGlobalPro,
    resetFreeDailyUsage,
    marchingAntsEnabled,
    setMarchingAntsEnabled,
    gateCodePreAlertEnabled,
    setGateCodePreAlert,
    heroThemeId,
    setHeroThemeId,
  } = useSettingsStore();

  // THEME RULE:
  // All accent / interactive colors must come from HERO_THEMES (theme colors).
  // Do NOT introduce new hardcoded accent colors in screens or components.
  // Neutral surfaces and text may remain static unless explicitly promoted to theme-aware.
  // Theme integration
  const effectiveThemeId = isProActive() ? heroThemeId : "rout-blue";
  const currentTheme = HERO_THEMES.find(t => t.id === effectiveThemeId) || HERO_THEMES[0];
  const activeColor = currentTheme.colors.iconGlow;

  const { debugEnabled, setDebugEnabled, setLastError, lastError } =
    useDebugStore();
  const [isResetting, setIsResetting] = useState(false);
  const [isResettingAppState, setIsResettingAppState] = useState(false);
  const [devToolsOpen, setDevToolsOpen] = useState(false);
  const chevronRotation = useRef(new Animated.Value(0)).current;
  const [showAlwaysLocationPrompt, setShowAlwaysLocationPrompt] = useState(false);
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const [showDevOptions, setShowDevOptions] = useState(false);
  const [versionTapCount, setVersionTapCount] = useState(0);
  const [photoCleanupTimeRange, setPhotoCleanupTimeRange] = useState<PhotoCleanupTimeRange>("24h");
  const [photoCleanupLoading, setPhotoCleanupLoading] = useState(false);
  const [permissionStatus, setPermissionStatus] = useState({
    location: { granted: false, hasAlways: false },
    notifications: { granted: false },
  });
  const [mileageRateText, setMileageRateText] = useState<string>("");

  // Pan animation for swipe to close
  const panX = useRef(new Animated.Value(0)).current;

  const handleClose = () => {
    // Reset pan animation first
    panX.setValue(0);
    // Navigation will handle slide out animation automatically
    navigation.goBack();
  };

  // Pan responder for swipe right from left edge to close
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (evt) => {
        // Only respond if starting from the left edge (first 30px for better touch area)
        return evt.nativeEvent.pageX < 30;
      },
      onStartShouldSetPanResponderCapture: (evt) => {
        // Capture gesture if starting from left edge to prevent ScrollView from intercepting
        return evt.nativeEvent.pageX < 30;
      },
      onMoveShouldSetPanResponder: (_, gestureState) => {
        // Only respond to rightward horizontal swipes
        return Math.abs(gestureState.dx) > Math.abs(gestureState.dy) && gestureState.dx > 10;
      },
      onMoveShouldSetPanResponderCapture: (_, gestureState) => {
        // Capture if it's a rightward horizontal swipe from left edge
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

  // Sync dummy data on mount if enabled (only add, don't remove on mount)
  useEffect(() => {
    if (dummyDataEnabled) {
      // Check if dummy data already exists
      const deliveryStore = useDeliveryStore.getState();
      const tipStore = useTipHistoryStore.getState();
      const vaultStore = useVaultStore.getState();

      const hasDummyRoutes = deliveryStore.routeHistory.some(route => route.id.startsWith("dummy-route-"));
      const hasDummyTips = tipStore.entries.some(tip => tip.orderKey?.startsWith("dummy-tip-"));
      const hasDummyVault = vaultStore.entries.some(entry => entry.id.startsWith("dummy-vault-"));

      // Only add if missing
      if (!hasDummyRoutes || !hasDummyTips || !hasDummyVault) {
        addDummyData();
      }
    }
    // Don't remove on mount - let the toggle handler do that when user explicitly disables
  }, []); // Only run on mount

  // Sync mileageRateText with mileageRate from store
  useEffect(() => {
    if (mileageRate !== null) {
      setMileageRateText(mileageRate.toString());
    } else {
      setMileageRateText("");
    }
  }, [mileageRate]);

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

  const handleResetAppState = async () => {
    Alert.alert(
      "Reset App State",
      "This will clear ALL app data including routes, tips, vault entries, settings, and onboarding flags. Please restart the app after reset.\n\nThis cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset",
          style: "destructive",
          onPress: async () => {
            setIsResettingAppState(true);
            try {
              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

              // Clear all AsyncStorage
              await AsyncStorage.clear();

              // Clear geocoding cache (memory and AsyncStorage)
              await clearGeocodingCache();

              // Reset all Zustand stores to default state
              // Note: Clearing AsyncStorage already clears persisted state, but we'll reset in-memory state too
              deliveryStore.resetUsageData();
              useTipHistoryStore.setState({ entries: [] });
              useVaultStore.setState({ entries: [] });
              useMileageStore.getState().resetMileage();
              useSettingsStore.setState({
                proximityAlertsEnabled: false,
                backgroundGeofencingEnabled: false,
                notificationsEnabled: false,
                speakNotesEnabled: true,
                hapticsEnabled: true,
                geofenceRadius: 200,
                autoStartRoute: false,
                showReturnToStoreWidget: true,
                storeAddress: "",
                nightlyGoal: null,
                hasBeenAskedAboutStoreAddress: false,
                hasBeenAskedAboutNotifications: false,
                showTips: true,
                trackMileage: true,
              });

              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

              // Show success message - app will be fresh on next launch
              Alert.alert(
                "Reset Complete",
                "All app data has been cleared. Please close and restart the app to complete the reset.",
                [
                  {
                    text: "OK",
                    onPress: () => {
                      // State is already cleared, app will be fresh on next launch
                    },
                  },
                ]
              );

              // Reset the loading state after a delay
              setTimeout(() => {
                setIsResettingAppState(false);
              }, 1000);
            } catch (error) {
              console.error("[Settings] Failed to reset app state:", error);
              Alert.alert("Error", "Failed to reset app state. Please try again.");
              setIsResettingAppState(false);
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
        const result = await requestLocationPermissions();

        if (!result.granted) {
          // User denied foreground location
          setProximityAlerts(false);
          setBackgroundGeofencing(false);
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

    // When proximity alerts is enabled, also enable background geofencing
    setProximityAlerts(value);
    setBackgroundGeofencing(value);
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
          "Please enable notifications in Settings to receive delivery updates and app reminders.",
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

  // ProPill badge for Pro-locked features
  const ProPill = () => (
    <View className="ml-2 px-2 py-0.5 rounded-full" style={{ backgroundColor: activeColor }}>
      <Text className="text-[#0F1112] text-[10px] font-bold tracking-wide">
        PRO
      </Text>
    </View>
  );

  const SettingRow = ({
    icon,
    title,
    description,
    value,
    onValueChange,
    warningMessage,
    isLocked,
    onLockedPress,
    badge,
  }: {
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    description: string;
    value: boolean;
    onValueChange: (value: boolean) => void;
    warningMessage?: string;
    isLocked?: boolean;
    onLockedPress?: () => void;
    badge?: React.ReactNode;
  }) => (
    <View className="bg-[#1A1D20] rounded-md p-4 mb-3">
      <View className="flex-row items-start">
        <View className="w-10 h-10 rounded-full items-center justify-center mr-3" style={{ backgroundColor: activeColor }}>
          <Ionicons name={icon} size={20} color="#0F1112" />
        </View>
        <View className="flex-1 mr-3">
          <View className="flex-row items-center mb-1">
            <View className="flex-row items-center">
              <Text className="text-white text-base font-bold">{title}</Text>
              {badge}
            </View>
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
        {isLocked ? (
          <Pressable onPress={onLockedPress}>
            <Ionicons name="lock-closed" size={24} color={activeColor} />
          </Pressable>
        ) : (
          <Switch
            trackColor={{ false: "#374151", true: activeColor }}
            thumbColor={value ? "#FFFFFF" : "#9CA3AF"}
            onValueChange={onValueChange}
            value={value}
            style={{ transform: [{ scale: 0.85 }] }}
          />
        )}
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
          {(__DEV__ || debugEnabled || Constants.appOwnership === "expo") && (
            <View className="bg-[#1A1D20] rounded-md p-4 mb-6 active:opacity-70">
              <View className="flex-row items-center justify-between">
                <View className="flex-1 mr-3">
                  <Text className="text-white text-base font-bold mb-1">
                    Force Pro Mode
                  </Text>
                  <Text className="text-[#9CA3AF] text-sm leading-relaxed">
                    Enable all Pro features globally
                  </Text>
                </View>
                <Switch
                  value={forceGlobalPro}
                  onValueChange={(value) => {
                    setForceGlobalPro(value);
                  }}
                  trackColor={{ false: "#374151", true: activeColor }}
                  thumbColor={forceGlobalPro ? "#FFFFFF" : "#9CA3AF"}
                  style={{ transform: [{ scale: 0.9 }] }}
                />
              </View>
            </View>
          )}
          {/* ROUT Pro Section at Top (for non-Pro users) */}
          {!isProActive() && ( // TESTFLIGHT OVERRIDE: Use global Pro check
            <View className="mb-6">
              <Text className="text-[#9CA3AF] font-bold mb-3 uppercase tracking-wide" style={{ fontSize: 15 }}>
                ROUT Pro
              </Text>

              <Pressable
                onPress={async () => {
                  await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setShowPaywall(true);
                }}
                className="bg-[#1A1D20] rounded-md p-4 mb-3 active:opacity-70"
              >
                <View className="flex-row items-center">
                  <View className="w-10 h-10 rounded-full items-center justify-center mr-3" style={{ backgroundColor: `${activeColor}33` }}>
                    <Image
                      source={require("../../assets/R-no-border-1080.png")}
                      style={{ width: 20, height: 20 }}
                      resizeMode="contain"
                    />
                  </View>
                  <View className="flex-1">
                    <View className="flex-row items-center mb-1">
                      <Text className="text-white text-base font-bold">
                        ROUT Pro
                      </Text>
                      {isProActive() && ( // TESTFLIGHT OVERRIDE: Use global Pro check
                        <View className="ml-2 px-2 py-0.5 rounded-full" style={{ backgroundColor: activeColor }}>
                          <Text className="text-[#0F1112] text-xs font-bold">ACTIVE</Text>
                        </View>
                      )}
                    </View>
                    <Text className="text-[#9CA3AF] text-sm leading-relaxed">
                      Unlimited routes + all features
                    </Text>
                  </View>
                </View>
              </Pressable>
            </View>
          )}
          {/* General Section */}
          <View className="mb-6">
            <Text className="text-[#9CA3AF] font-bold mb-3 uppercase tracking-wide" style={{ fontSize: 15 }}>
              General
            </Text>

            {/* Store Location Field */}
            <View className="bg-[#1A1D20] rounded-md p-4 mb-3">
              <View className="flex-row items-center mb-2">
                <View className="w-10 h-10 rounded-full items-center justify-center mr-3" style={{ backgroundColor: activeColor }}>
                  <Ionicons name="storefront-outline" size={20} color="#0F1112" />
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
                      className="bg-white/10 rounded-xl px-4 py-3 text-white text-base"
                      style={{ color: "#FFFFFF" }}
                      keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
                      multiline={false}
                    />
                </View>
              </View>
            </View>

            <SettingRow
              icon="logo-usd"
              title="Show Tips"
              description="Display tip amounts on order cards and the Today's Tips header"
              value={showTips}
              onValueChange={setShowTips}
            />

            <SettingRow
              icon="car"
              title="Track Mileage"
              description="Record mileage for routes and stops automatically"
              value={trackMileage}
              onValueChange={setTrackMileage}
            />

            {/* Mileage Rate Field */}
            <Pressable
              onPress={() => {
                if (!isProActive()) {
                  setShowPaywall(true);
                }
              }}
              disabled={isProActive()}
            >
              <View className="bg-[#1A1D20] rounded-md p-4 mb-3" style={{ opacity: isProActive() ? 1 : 0.5 }}>
                <View className="flex-row items-center mb-2">
                  <View className="w-10 h-10 rounded-full items-center justify-center mr-3" style={{ backgroundColor: activeColor }}>
                    <Ionicons name="cash-outline" size={20} color="#0F1112" />
                  </View>
                  <View className="flex-1">
                    <View className="flex-row items-center mb-1">
                      <Text className="text-white text-base font-bold">
                        Mileage Rate ($ per mile)
                      </Text>
                      {!isProActive() && <ProPill />}
                    </View>
                    <Text className="text-[#9CA3AF] text-sm leading-relaxed mb-3">
                      Optional compensation rate for delivery mileage. Leave empty to disable.
                    </Text>
                    {isProActive() ? (
                      <TextInput
                        value={mileageRateText}
                        onChangeText={(text) => {
                          // Allow only numbers and decimal point
                          if (text === "" || /^\d*\.?\d*$/.test(text)) {
                            setMileageRateText(text);
                            // Update the store value when text is complete
                            const trimmed = text.trim();
                            if (trimmed === "") {
                              setMileageRate(null);
                            } else {
                              // Only parse if it's a complete number (not ending with just a decimal point)
                              if (!trimmed.endsWith(".") || trimmed.length > 1) {
                                const num = parseFloat(trimmed);
                                if (!isNaN(num) && num >= 0) {
                                  setMileageRate(num);
                                } else if (trimmed === ".") {
                                  // User just typed a decimal point, don't update store yet
                                  setMileageRate(null);
                                }
                              }
                            }
                          }
                        }}
                        onBlur={() => {
                          // When user finishes editing, ensure final value is set
                          const trimmed = mileageRateText.trim();
                          if (trimmed === "" || trimmed === ".") {
                            setMileageRate(null);
                            setMileageRateText("");
                          } else {
                            const num = parseFloat(trimmed);
                            if (!isNaN(num) && num >= 0) {
                              setMileageRate(num);
                              setMileageRateText(num.toString());
                            } else {
                              setMileageRate(null);
                              setMileageRateText("");
                            }
                          }
                        }}
                        placeholder="e.g., 0.65"
                        placeholderTextColor="#7A7F8A"
                        className="bg-white/10 rounded-xl px-4 py-3 text-white text-base"
                        style={{ color: "#FFFFFF" }}
                        keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
                        keyboardType="decimal-pad"
                        multiline={false}
                      />
                    ) : (
                      <View className="bg-white/10 rounded-xl px-4 py-3 flex-row items-center justify-between">
                        <Text className="text-[#7A7F8A] text-base">Pro feature</Text>
                        <Ionicons name="lock-closed" size={20} color={activeColor} />
                      </View>
                    )}
                  </View>
                </View>
              </View>
            </Pressable>

            <SettingRow
              icon="phone-portrait"
              title="Haptic Feedback"
              description="Feel a subtle vibration when approaching stops or completing actions"
              value={hapticsEnabled}
              onValueChange={setHaptics}
            />
          </View>

          <View className="mb-6">
            <Text className="text-[#9CA3AF] font-bold mb-3 uppercase tracking-wide" style={{ fontSize: 15 }}>
              Automation
            </Text>

            <SettingRow
              icon="storefront-outline"
              title="Return to Store Widget"
              description="Show the Return section at the top of the Home screen"
              value={showReturnToStoreWidget}
              onValueChange={setShowReturnToStoreWidget}
            />

            <Pressable
              onPress={() => {
                if (!isProActive()) {
                  setShowPaywall(true);
                }
              }}
              disabled={isProActive()}
            >
              <View style={{ opacity: isProActive() ? 1 : 0.5 }}>
                <SettingRow
                  icon="navigate"
                  title="Auto-start Route"
                  description="Skip the route preview and start navigation immediately"
                  value={autoStartRoute}
                  onValueChange={setAutoStartRoute}
                  isLocked={!isProActive()}
                  onLockedPress={() => setShowPaywall(true)}
                  badge={!isProActive() ? <ProPill /> : undefined}
                />
              </View>
            </Pressable>

            {Platform.OS !== "android" && (
              <Pressable
                onPress={() => {
                  if (!isProActive()) {
                    setShowPaywall(true);
                  }
                }}
                disabled={isProActive()}
              >
                <View style={{ opacity: isProActive() ? 1 : 0.5 }}>
                  <SettingRow
                    icon="image"
                    title="Auto-select Last Screenshot"
                    description="Automatically select the most recent screenshot when scanning"
                    value={autoSelectLastScreenshot}
                    onValueChange={setAutoSelectLastScreenshot}
                    isLocked={!isProActive()}
                    onLockedPress={() => setShowPaywall(true)}
                    badge={!isProActive() ? <ProPill /> : undefined}
                  />
                </View>
              </Pressable>
            )}
          </View>

          <View className="mb-6">
            <Text className="text-[#9CA3AF] font-bold mb-3 uppercase tracking-wide" style={{ fontSize: 15 }}>
              Appearance
            </Text>

            <Pressable
              onPress={() => {
                if (!isProActive()) {
                  setShowPaywall(true);
                }
              }}
              disabled={isProActive()}
            >
              <View style={{ opacity: isProActive() ? 1 : 0.5 }}>
                <SettingRow
                  icon="infinite"
                  title="Marching Ants Animation"
                  description="Show moving dashed border animation on the upload button"
                  value={marchingAntsEnabled}
                  onValueChange={setMarchingAntsEnabled}
                  isLocked={!isProActive()}
                  onLockedPress={() => setShowPaywall(true)}
                  badge={!isProActive() ? <ProPill /> : undefined}
                />
              </View>
            </Pressable>

            <Pressable 
              onPress={() => {
                if (!isProActive()) {
                  setShowPaywall(true);
                }
              }}
              disabled={isProActive()}
            >
              <View className="bg-[#1A1D20] rounded-md p-4 mb-3" style={{ opacity: isProActive() ? 1 : 0.5 }}>
                <View className="flex-row items-center justify-between mb-3">
                  <View className="flex-row items-center">
                    <View className="w-10 h-10 rounded-full items-center justify-center mr-3" style={{ backgroundColor: activeColor }}>
                      <Ionicons name="color-palette" size={20} color="#0F1112" />
                    </View>
                    <View>
                      <View className="flex-row items-center">
                        <Text className="text-white text-base font-bold mr-2">App Theme</Text>
                        {!isProActive() && <ProPill />}
                      </View>
                      <Text className="text-[#9CA3AF] text-sm">Customize the main action button</Text>
                    </View>
                  </View>
                  {!isProActive() && (
                    <Ionicons name="lock-closed" size={24} color={activeColor} />
                  )}
                </View>
                
                <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-2" pointerEvents={isProActive() ? "auto" : "none"}>
                  {HERO_THEMES.map((theme) => {
                    const isSelected = heroThemeId === theme.id;
                    const isLocked = !isProActive() && theme.id !== "rout-blue";
                    
                    return (
                      <Pressable
                        key={theme.id}
                        onPress={() => {
                          if (!isProActive()) {
                            setShowPaywall(true);
                            return;
                          }
                          if (isLocked) {
                            setShowPaywall(true);
                          } else {
                            setHeroThemeId(theme.id);
                            Haptics.selectionAsync();
                          }
                        }}
                        className={`mr-4 items-center ${isSelected ? 'opacity-100' : 'opacity-70'}`}
                        style={{ opacity: isLocked ? 0.5 : (isSelected ? 1 : 0.7) }}
                      >
                      <View 
                        style={{ 
                          width: 48, 
                          height: 48, 
                          borderRadius: 24, 
                          borderWidth: 2, 
                          borderColor: isSelected ? activeColor : 'transparent',
                          padding: 2,
                          marginBottom: 4,
                          position: 'relative'
                        }}
                      >
                        <LinearGradient
                          colors={theme.colors.gradient as [string, string, ...string[]]}
                          style={{ flex: 1, borderRadius: 20 }}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                        />
                        {isLocked && (
                          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
                            <Ionicons name="lock-closed" size={12} color="white" />
                          </View>
                        )}
                      </View>
                      <Text className={`text-xs ${isSelected ? 'font-bold' : 'text-[#9CA3AF]'}`} style={isSelected ? { color: activeColor } : {}}>
                        {theme.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              </View>
            </Pressable>
          </View>

          {/* Alerts & Notifications Section */}
          <View className="mb-6">
            <Text className="text-[#9CA3AF] font-bold mb-3 uppercase tracking-wide" style={{ fontSize: 15 }}>
              Alerts & Notifications
            </Text>

            <SettingRow
              icon="notifications"
              title="Notifications"
              description="Receive general alerts like delivery updates and app reminders"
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
              description="Get notified when you approach delivery stops within 60 meters. Background geofencing is automatically enabled."
              value={proximityAlertsEnabled}
              onValueChange={handleProximityAlertsToggle}
              warningMessage={
                proximityAlertsEnabled && !permissionStatus.location.hasAlways
                  ? "Requires Always Location permission. Tap to upgrade."
                  : undefined
              }
            />

            {isProActive() && (
              <SettingRow
                icon="lock-closed"
                title="Gate Code Pre-Alert"
                description="Show gate code banner when approaching a delivery"
                value={gateCodePreAlertEnabled}
                onValueChange={setGateCodePreAlert}
              />
            )}
          </View>

          {/* Data Management Section */}
          <View className="mb-6">
            <Text className="text-[#9CA3AF] font-bold mb-3 uppercase tracking-wide" style={{ fontSize: 15 }}>
              Data Management
            </Text>

            <Pressable
              onPress={handleClearTodayTips}
              disabled={isResetting}
              className="bg-[#1A1D20] rounded-md p-4 mb-3 active:opacity-70"
            >
              <View className="flex-row items-center">
                <View className="w-10 h-10 rounded-full items-center justify-center mr-3" style={{ backgroundColor: `${activeColor}33` }}>
                  <Ionicons name="calendar-outline" size={20} color={activeColor} />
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
              className="bg-[#1A1D20] rounded-md p-4 mb-3 active:opacity-70"
            >
              <View className="flex-row items-center">
                <View className="w-10 h-10 rounded-full items-center justify-center mr-3" style={{ backgroundColor: `${activeColor}33` }}>
                  <Ionicons name="trash-outline" size={20} color={activeColor} />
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
              className="bg-[#1A1D20] rounded-md p-4 mb-3 active:opacity-70"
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

          {/* ROUT Pro Section (for Pro users only) */}
          {isProActive() && ( // TESTFLIGHT OVERRIDE: Use global Pro check
            <View className="mb-6">
              <Text className="text-[#9CA3AF] font-bold mb-3 uppercase tracking-wide" style={{ fontSize: 15 }}>
                ROUT Pro
              </Text>

              <Pressable
                onPress={async () => {
                  await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setShowPaywall(true);
                }}
                className="bg-[#1A1D20] rounded-md p-4 mb-3 active:opacity-70"
              >
                <View className="flex-row items-center">
                  <View className="w-10 h-10 rounded-full items-center justify-center mr-3" style={{ backgroundColor: `${activeColor}33` }}>
                    <Image
                      source={require("../../assets/R-no-border-1080.png")}
                      style={{ width: 20, height: 20 }}
                      resizeMode="contain"
                    />
                  </View>
                  <View className="flex-1">
                    <View className="flex-row items-center mb-1">
                      <Text className="text-white text-base font-bold">
                        ROUT Pro
                      </Text>
                      {isProActive() && ( // TESTFLIGHT OVERRIDE: Use global Pro check
                        <View className="ml-2 px-2 py-0.5 rounded-full" style={{ backgroundColor: activeColor }}>
                          <Text className="text-[#0F1112] text-xs font-bold">ACTIVE</Text>
                        </View>
                      )}
                    </View>
                    <Text className="text-[#9CA3AF] text-sm leading-relaxed">
                      Unlimited routes + all features
                    </Text>
                  </View>
                </View>
              </Pressable>
            </View>
          )}

          {/* Photo Cleanup Section */}
          <View className="mb-6">
            <Text className="text-[#9CA3AF] font-bold mb-3 uppercase tracking-wide" style={{ fontSize: 15 }}>
              Storage
            </Text>

            <View className="bg-[#1A1D20] rounded-md p-4 mb-3">
              <View className="flex-row items-center mb-4">
                <View className="w-10 h-10 rounded-full items-center justify-center mr-3" style={{ backgroundColor: `${activeColor}33` }}>
                  <Ionicons name="images-outline" size={20} color={activeColor} />
                </View>
                <View className="flex-1">
                  <Text className="text-white text-base font-bold mb-1">
                    Photo Cleanup
                  </Text>
                  <Text className="text-[#9CA3AF] text-sm leading-relaxed">
                    Delete photos from routes and vault entries
                  </Text>
                </View>
              </View>

              {/* Time Range Selector */}
              <View className="mb-4">
                <View className="flex-row items-center mb-2">
                  <Text className="text-[#9CA3AF] text-xs font-bold uppercase tracking-wide">
                    Time Range
                  </Text>
                  {!isProActive() && <ProPill />}
                </View>
                <View className="flex-row flex-wrap" style={{ gap: 8 }}>
                  {([
                    { value: "24h" as PhotoCleanupTimeRange, label: "Last 24 hours", proOnly: false },
                    { value: "3d" as PhotoCleanupTimeRange, label: "Last 3 days", proOnly: true },
                    { value: "7d" as PhotoCleanupTimeRange, label: "Last 7 days", proOnly: true },
                    { value: "all" as PhotoCleanupTimeRange, label: "All", proOnly: true },
                  ]).map((option) => {
                    const isLocked = option.proOnly && !isProActive();
                    const isSelected = photoCleanupTimeRange === option.value;
                    
                    return (
                      <Pressable
                        key={option.value}
                        onPress={() => {
                          if (isLocked) {
                            setShowPaywall(true);
                            return;
                          }
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          setPhotoCleanupTimeRange(option.value);
                        }}
                        className={`rounded-md py-2 px-3 ${
                          isSelected ? "" : "bg-white/5"
                        }`}
                        style={{
                          ...(isSelected ? { backgroundColor: activeColor } : {}),
                          opacity: isLocked ? 0.5 : 1,
                        }}
                      >
                        <Text
                          className={`text-xs font-semibold ${
                            isSelected ? "text-[#0F1112]" : "text-[#9CA3AF]"
                          }`}
                        >
                          {option.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Clean Up Button */}
              <Pressable
                onPress={async () => {
                  // Check if free user is trying to use Pro-only range
                  const proOnlyRanges: PhotoCleanupTimeRange[] = ["3d", "7d", "all"];
                  if (!isProActive() && proOnlyRanges.includes(photoCleanupTimeRange)) {
                    setShowPaywall(true);
                    return;
                  }

                  const rangeLabels: Record<PhotoCleanupTimeRange, string> = {
                    "24h": "last 24 hours",
                    "3d": "last 3 days",
                    "7d": "last 7 days",
                    "all": "all photos",
                  };

                  Alert.alert(
                    "Clean Up Photos",
                    `This will permanently delete ${rangeLabels[photoCleanupTimeRange]} from routes and vault entries. Route data, shift summaries, and logs will remain intact. This action cannot be undone.`,
                    [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Clean Up",
                        style: "destructive",
                        onPress: async () => {
                          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                          setPhotoCleanupLoading(true);
                          try {
                            const result = await bulkDeletePhotos(photoCleanupTimeRange);
                            if (result.deleted > 0) {
                              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                              Alert.alert(
                                "Success",
                                `Deleted ${result.deleted} photo${result.deleted !== 1 ? "s" : ""}${result.failed > 0 ? ` (${result.failed} failed)` : ""}.`
                              );
                            } else {
                              Alert.alert("No Photos", "No photos found in the selected time range.");
                            }
                          } catch (error) {
                            console.error("[Settings] Error cleaning up photos:", error);
                            Alert.alert("Error", "Failed to clean up photos. Please try again.");
                          } finally {
                            setPhotoCleanupLoading(false);
                          }
                        },
                      },
                    ]
                  );
                }}
                disabled={photoCleanupLoading}
                className="bg-red-500/10 border border-red-500/20 rounded-md p-3 active:opacity-70"
                style={{ opacity: photoCleanupLoading ? 0.5 : 1 }}
              >
                {photoCleanupLoading ? (
                  <View className="flex-row items-center justify-center">
                    <ActivityIndicator size="small" color="#EF4444" style={{ marginRight: 8 }} />
                    <Text className="text-red-500 text-sm font-semibold">Cleaning Up...</Text>
                  </View>
                ) : (
                  <Text className="text-red-500 text-sm font-semibold text-center">
                    Clean Up Photos
                  </Text>
                )}
              </Pressable>
            </View>
          </View>

          {/* Mileage Export Section */}
          <View className="mb-6">
            <Text className="text-[#9CA3AF] font-bold mb-3 uppercase tracking-wide" style={{ fontSize: 15 }}>
              Mileage Export
            </Text>

            <Pressable
              onPress={async () => {
                await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setShowMonthPicker(true);
              }}
              className="bg-[#1A1D20] rounded-md p-4 mb-3 active:opacity-70"
            >
              <View className="flex-row items-center">
                <View className="w-10 h-10 rounded-full items-center justify-center mr-3" style={{ backgroundColor: `${activeColor}33` }}>
                  <Ionicons name="document-text-outline" size={20} color={activeColor} />
                </View>
                <View className="flex-1">
                  <Text className="text-white text-base font-bold mb-1">
                    Export Mileage (CSV)
                  </Text>
                  <Text className="text-[#9CA3AF] text-sm leading-relaxed">
                    Export mileage data as a CSV file
                  </Text>
                </View>
              </View>
            </Pressable>
          </View>

          {/* Background Location Info Section */}
          <View className="rounded-md p-4 mb-6" style={{ backgroundColor: `${activeColor}1A` }}>
            <View className="flex-row items-start">
              <Ionicons name="information-circle" size={20} color={activeColor} />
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

          {/* Developer Options Section - Visible in TestFlight and dev builds */}
          {(Constants.appOwnership === "expo" || __DEV__) && (
            <View className="mb-6">
              <Text className="text-[#9CA3AF] font-bold mb-3 uppercase tracking-wide" style={{ fontSize: 15 }}>
                Developer Options
              </Text>

              <View className="bg-[#1A1D20] rounded-md p-4 mb-3">
                <Pressable
                  onPress={async () => {
                    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    resetFreeDailyUsage();
                    Alert.alert("Success", "Free usage counter reset.");
                  }}
                  className="bg-[#1A1D20] rounded-md p-3 mb-3 active:opacity-70"
                >
                  <Text className="text-white text-base font-bold text-center">
                    Reset Free Usage Counter
                  </Text>
                </Pressable>

                <Pressable
                  onPress={async () => {
                    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setShowPaywall(true);
                  }}
                  className="bg-[#1A1D20] rounded-md p-3 active:opacity-70"
                >
                  <Text className="text-white text-base font-bold text-center">
                    Show Paywall
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Developer Tools Accordion - Collapsed by default, at bottom */}
          {/* Visible in dev, debug, and TestFlight (runtime check) */}
          {(__DEV__ || debugEnabled || Constants.appOwnership === "expo") && (
            <View className="mb-6">
              <Pressable
                onPress={toggleDevTools}
                className="bg-[#1A1D20] rounded-md p-4 mb-3 active:opacity-70"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <View className="flex-row items-center justify-between">
                  <View className="flex-row items-center flex-1">
                    <View className="w-10 h-10 rounded-full items-center justify-center mr-3" style={{ backgroundColor: activeColor }}>
                      <Ionicons name="code-slash" size={20} color="#0F1112" />
                    </View>
                    <Text className="text-white text-base font-bold">
                      Developer Tools
                    </Text>
                  </View>
                  <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
                    <Ionicons name="chevron-down" size={20} color={activeColor} />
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

                  {/* Dummy Data Toggle */}
                  <SettingRow
                    icon="cube"
                    title="Dummy Data"
                    description="Add placeholder order cards, stats, and vault addresses for testing"
                    value={dummyDataEnabled}
                    onValueChange={async (value) => {
                      setDummyDataEnabled(value);
                      if (value) {
                        // Add dummy data when enabled
                        addDummyData();
                      } else {
                        // Remove dummy data when disabled
                        removeDummyData();
                      }
                    }}
                  />

                  {/* Dummy Route on OCR Toggle */}
                  <SettingRow
                    icon="camera"
                    title="Dummy Route on OCR"
                    description="Generate a random dummy route when tapping the OCR hero button (no API key needed)"
                    value={dummyRouteOnOCR}
                    onValueChange={setDummyRouteOnOCR}
                  />

                  {/* Debug Info Card */}
                  <View className="bg-[#1A1D20] rounded-md p-4 mb-3">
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
                    className="bg-[#1A1D20] rounded-md p-4 mb-3 active:opacity-70"
                  >
                    <View className="flex-row items-center">
                      <View className="w-10 h-10 rounded-full items-center justify-center mr-3" style={{ backgroundColor: activeColor }}>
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
                      <Ionicons name="chevron-forward" size={20} color={activeColor} />
                    </View>
                  </Pressable>

                  {/* Reset App State Button */}
                  <Pressable
                    onPress={handleResetAppState}
                    disabled={isResettingAppState}
                    className="bg-[#1A1D20] rounded-md p-4 mb-3 active:opacity-70"
                  >
                    <View className="flex-row items-center">
                      <View className="bg-red-500/20 w-10 h-10 rounded-full items-center justify-center mr-3">
                        {isResettingAppState ? (
                          <ActivityIndicator size="small" color="#EF4444" />
                        ) : (
                          <Ionicons name="refresh" size={20} color="#EF4444" />
                        )}
                      </View>
                      <View className="flex-1">
                        <Text className="text-white text-base font-bold mb-1">
                          Reset App State (Fresh Install Mode)
                        </Text>
                        <Text className="text-[#9CA3AF] text-sm leading-relaxed">
                          Clear all data and restart the app
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                </>
              )}
            </View>
          )}


          {/* App Info */}
          <View className="items-center py-8">
            <View className="w-16 h-16 rounded-xl items-center justify-center mb-3" style={{ backgroundColor: activeColor }}>
              <Image
                source={require("../../assets/rout-logo-blue-png.png")}
                style={{ width: 40, height: 40, tintColor: "#0F1112" }}
                resizeMode="contain"
              />
            </View>
            <Text className="text-white text-lg font-bold mb-1">Rout</Text>
            <Text className="text-[#9CA3AF] text-sm mb-1">
              Your route, remembered
            </Text>
            <Pressable
              onPress={() => {
                const newCount = versionTapCount + 1;
                setVersionTapCount(newCount);
                if (newCount >= 5) {
                  setShowDevOptions(true);
                  setVersionTapCount(0);
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                }
              }}
            >
              <Text className="text-[#9CA3AF]/60 text-xs">Version 1.0.0</Text>
            </Pressable>
          </View>

          <View className="h-6" />
        </ScrollView>

        {/* Always Location Prompt Modal */}
        <AlwaysLocationPrompt
          visible={showAlwaysLocationPrompt}
          onDismiss={() => setShowAlwaysLocationPrompt(false)}
        />

        <MonthPickerModal
          visible={showMonthPicker}
          onClose={() => setShowMonthPicker(false)}
          onSelectMonth={async (year, month) => {
            try {
              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              await exportMileageCSV(year, month);
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            } catch (error) {
              console.error("[Settings] Failed to export mileage CSV:", error);
              Alert.alert("Error", "Failed to export mileage. Please try again.");
            }
          }}
        />

        <ProPaywallModal
          visible={showPaywall}
          onClose={() => setShowPaywall(false)}
        />
      </Animated.View>
    </SafeAreaView>
  );
}
