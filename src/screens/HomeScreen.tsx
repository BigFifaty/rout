import { requestLocationPermissions } from "../utils/permissions-helper";
import React, { useState, useRef, useEffect, useCallback } from "react";
import { View, Text, Image, Animated, Pressable, Platform, Dimensions, Modal, TextInput, Linking, Easing, KeyboardAvoidingView, AccessibilityInfo, Alert, AppState, Switch, InteractionManager } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Circle, Defs, Mask, RadialGradient, Stop, Rect } from "react-native-svg";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import MaskedView from "@react-native-masked-view/masked-view";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import * as ImagePicker from "expo-image-picker";
import * as MediaLibrary from "expo-media-library";
import * as FileSystem from "expo-file-system";
import { useDeliveryStore } from "../state/delivery-store";
import { useTipHistoryStore, TipHistoryEntry } from "../state/tip-history-store";
import { extractFullOCRData } from "../api/image-ocr";
import { DeliveryAddress, Route } from "../types/delivery";
import { generateAppleMapsUrl, startNavigation } from "../utils/maps";
import { calculateRouteETAMinutes } from "../utils/route-eta";
import { initializeRouteDistances } from "../utils/route-distances";
import { autoAssignOrderNumbers } from "../utils/order-number-assignment";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import LoadingOverlay from "../components/LoadingOverlay";
import DebugStrip from "../components/DebugStrip";
import ReturnToStoreWidget from "../components/ReturnToStoreWidget";
import PermissionBanner from "../components/PermissionBanner";
import AlwaysLocationPrompt from "../components/AlwaysLocationPrompt";
import ProPaywallModal from "../components/ProPaywallModal";
import { canCreateRoute, markFreeRouteUsed } from "../utils/pro-gating";
import { useDebugStore, showDebugUI } from "../state/debug-store";
import { checkAllPermissions, PermissionStatus, requestNotificationPermissions, openDeviceSettings } from "../utils/permissions-helper";
import { useSettingsStore, isStoreAddressSet, isProActive, HERO_THEMES } from "../state/settings-store";
import { generateDummyRoute } from "../utils/dummy-data-generator";
import { hasAlwaysLocation, startProximityTracking } from "../services/geofence-service";
import { onFirstOrderOfShift } from "../services/stats-notifications";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  getPendingDeepLinkAction,
  getPendingDeepLinkParams,
  clearPendingDeepLinkAction,
  requestCameraPermission,
  requestPhotoLibraryPermission,
} from "../utils/deep-link-handler";
import { loadSharedImage, deleteSharedImage } from "../utils/shared-image-manager";
import {
  getPendingSharedImages,
  convertSharedImagesToAssets,
} from "../utils/share-handler";
import { format } from "date-fns";
import * as Haptics from "expo-haptics";
import AppLottie from "../components/ui/app-lottie";
import LottieView from "lottie-react-native";
import { hasLeaveInstruction } from "../utils/instruction-parser";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

// Create animated component for gradient
const AnimatedLinearGradient = Animated.createAnimatedComponent(LinearGradient);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const plusButtonLottieRef = useRef<LottieView>(null);
  const bottomPlusButtonLottieRef = useRef<LottieView>(null);
  const marchingAntsLottieRef = useRef<LottieView>(null);
  const navigation = useNavigation();
  const { setCurrentRoute, currentRoute, clearCurrentRoute, completeRoute, routeHistory } = useDeliveryStore();
  const { upsertTip, entries } = useTipHistoryStore();
  const { setLastError, debugEnabled, setDebugEnabled } = useDebugStore();

  // Permission state
  const [permissions, setPermissions] = useState<PermissionStatus>({
    location: { granted: false, hasAlways: false, hasPrecise: false },
    notifications: { granted: false },
  });
  const [showLocationBanner, setShowLocationBanner] = useState(false);
  const [showNotificationBanner, setShowNotificationBanner] = useState(false);
  const [showAlwaysLocationPrompt, setShowAlwaysLocationPrompt] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const [notificationPromptPermissionStatus, setNotificationPromptPermissionStatus] = useState({
    location: { granted: false, hasAlways: false },
    notifications: { granted: false },
  });

  // Settings toggles
  const {
    proximityAlertsEnabled,
    notificationsEnabled,
    autoStartRoute,
    autoSelectLastScreenshot,
    dummyRouteOnOCR,
    showReturnToStoreWidget,
    setStoreAddress,
    hasBeenAskedAboutStoreAddress,
    setHasBeenAskedAboutStoreAddress,
    hasBeenAskedAboutNotifications,
    setHasBeenAskedAboutNotifications,
    setProximityAlerts,
    setBackgroundGeofencing,
    setNotifications,
    marchingAntsEnabled,
    heroThemeId,
  } = useSettingsStore();
  const isProUser = isProActive(); // TESTFLIGHT OVERRIDE: Use global Pro check

  // Get current theme (respecting Pro status)
  const effectiveThemeId = isProUser ? heroThemeId : "rout-blue";
  const currentTheme = HERO_THEMES.find(t => t.id === effectiveThemeId) || HERO_THEMES[0];
  const activeColor = currentTheme.colors.iconGlow;

  // Toast state for Clear Route
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const toastOpacity = useRef(new Animated.Value(0)).current;

  // Pulse animation for camera button
  const pulseAnim = useRef(new Animated.Value(0.9)).current;

  // Gradient animation for upload button border
  const gradientAnim = useRef(new Animated.Value(0)).current;

  // Background gradient animation for upload button (separate from border)
  const bgGradientAnim = useRef(new Animated.Value(0)).current;


  // Hero button press scale animation
  const heroButtonScale = useRef(new Animated.Value(1.0)).current;

  // Lottie marching ants reveal animation (clockwise wipe from 0 to 360 degrees)
  const lottieRevealRotation = useRef(new Animated.Value(0)).current;
  const hasAnimatedLottieReveal = useRef(false);

  // Pro button press animations
  const proButtonScale = useRef(new Animated.Value(1.0)).current;
  const proButtonBrightness = useRef(new Animated.Value(0)).current;


  // Fade-in animation for roads texture
  const roadsTextureOpacity = useRef(new Animated.Value(0)).current;
  const hasAnimatedTexture = useRef(false);

  // Fade-in animation for vignette overlays
  const vignetteOpacity = useRef(new Animated.Value(0)).current;
  const hasAnimatedVignette = useRef(false);

  // Fade-in animation for upload button container
  const uploadButtonOpacity = useRef(new Animated.Value(0)).current;
  const hasAnimatedUploadButton = useRef(false);

  // Fade-in animation for upload button icon
  const iconOpacity = useRef(new Animated.Value(0)).current;
  const iconTranslateY = useRef(new Animated.Value(8)).current; // Start 8px from bottom
  const hasAnimatedIcon = useRef(false);

  // Fade-in animation for description text
  const descriptionTextOpacity = useRef(new Animated.Value(0)).current;
  const hasAnimatedDescription = useRef(false);

  // Fade-in and slide animation for this week's tips section
  const weekTipsOpacity = useRef(new Animated.Value(0)).current;
  const weekTipsTranslateX = useRef(new Animated.Value(-8)).current; // Start 8px to the left
  const hasAnimatedWeekTips = useRef(false);
  const [weekTipsLabelText, setWeekTipsLabelText] = useState("");
  const [weekTipsValueText, setWeekTipsValueText] = useState("");
  const weekTipsIntervals = useRef<NodeJS.Timeout[]>([]);

  // Fade-in and slide animation for last route section
  const lastRouteOpacity = useRef(new Animated.Value(0)).current;
  const lastRouteTranslateX = useRef(new Animated.Value(-8)).current; // Start 8px to the left
  const hasAnimatedLastRoute = useRef(false);
  const [lastRouteLabelText, setLastRouteLabelText] = useState("");
  const [lastRouteValueText, setLastRouteValueText] = useState("");
  const lastRouteIntervals = useRef<NodeJS.Timeout[]>([]);

  const [reduceMotionEnabled, setReduceMotionEnabled] = useState(false);

  // Triple-tap state for debug toggle
  const [tapCount, setTapCount] = useState(0);
  const tapTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Pulse animation disabled - removed to prevent button transparency
  // useEffect(() => {
  //   const pulse = Animated.loop(
  //     Animated.sequence([
  //       Animated.timing(pulseAnim, {
  //         toValue: 1.0,
  //         duration: 1000,
  //         useNativeDriver: true,
  //       }),
  //       Animated.timing(pulseAnim, {
  //         toValue: 0.9,
  //         duration: 1000,
  //         useNativeDriver: true,
  //       }),
  //     ])
  //   );
  //   pulse.start();
  //   return () => pulse.stop();
  // }, []);

  // Start gradient animation - slow rotating movement
  useEffect(() => {
    if (reduceMotionEnabled) {
      return; // Don't animate if Reduce Motion is enabled
    }

    const gradientAnimation = Animated.loop(
      Animated.timing(gradientAnim, {
        toValue: 1,
        duration: 8000, // 8 seconds for slow movement
        useNativeDriver: false, // Can't use native driver for gradient positions
      })
    );
    gradientAnimation.start();
    return () => gradientAnimation.stop();
  }, [reduceMotionEnabled]);

  // Start background gradient animation - slow subtle movement
  useEffect(() => {
    if (reduceMotionEnabled) {
      return; // Don't animate if Reduce Motion is enabled
    }

    // Reset to 0 to ensure seamless loop
    bgGradientAnim.setValue(0);

    const bgGradientAnimation = Animated.loop(
      Animated.timing(bgGradientAnim, {
        toValue: 1,
        duration: 26000, // 26 seconds (30% slower than 20 seconds)
        useNativeDriver: false, // Can't use native driver for gradient positions
        easing: (t) => t, // Linear easing for constant speed
      }),
      { iterations: -1 } // Infinite iterations for seamless loop
    );
    bgGradientAnimation.start();
    return () => bgGradientAnimation.stop();
  }, [reduceMotionEnabled]);

  // Marching ants animation for dashed border - controlled by focus
  useFocusEffect(
    useCallback(() => {
      // Reset hero button scale on focus to fix "stuck" state
      heroButtonScale.setValue(1);

      if (reduceMotionEnabled || !marchingAntsEnabled || !isProUser) {
        // Pause Lottie animation when disabled
        marchingAntsLottieRef.current?.pause();
        return; // Don't animate if Reduce Motion is enabled, setting is off, or user is not Pro
      }

      // Play Lottie animation
      marchingAntsLottieRef.current?.play();

      return () => {
        // Pause on cleanup
        marchingAntsLottieRef.current?.pause();
      };
    }, [reduceMotionEnabled, marchingAntsEnabled, isProUser])
  );

  // Pulse animation removed - keeping static glow only

  // Check for Reduce Motion accessibility setting
  useEffect(() => {
    const checkReduceMotion = async () => {
      const isReduceMotionEnabled = await AccessibilityInfo.isReduceMotionEnabled();
      setReduceMotionEnabled(isReduceMotionEnabled);
    };
    checkReduceMotion();

    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotionEnabled
    );

    return () => {
      subscription.remove();
    };
  }, []);

  // Clockwise wipe reveal for Lottie marching ants on first launch with 1.5s delay
  useEffect(() => {
    if (hasAnimatedLottieReveal.current) return;
    hasAnimatedLottieReveal.current = true;

    setTimeout(() => {
      Animated.timing(lottieRevealRotation, {
        toValue: 360, // Rotate from 0 to 360 degrees for full reveal
        duration: 2000, // 2 seconds for full circle wipe
        useNativeDriver: false, // SVG requires JS driver
        easing: Easing.out(Easing.cubic),
      }).start();
    }, 1500); // 1.5s delay
  }, []);

  // Fade in upload button container on first load with 0.6s delay
  useEffect(() => {
    if (!hasAnimatedUploadButton.current) {
      hasAnimatedUploadButton.current = true;
      // Delay 0.6s before starting fade-in (0.1s + 0.5s)
      setTimeout(() => {
        Animated.timing(uploadButtonOpacity, {
          toValue: 1, // Full opacity
          duration: 350, // Same speed as other fade-ins
          useNativeDriver: true,
        }).start();
      }, 600); // 0.6s delay (0.1s + 0.5s)
    }
  }, []);

  // Fade in roads texture on first load with 1s delay
  useEffect(() => {
    if (!hasAnimatedTexture.current) {
      hasAnimatedTexture.current = true;
      // Delay 1s before starting fade-in (0.5s + 0.5s)
      setTimeout(() => {
        Animated.timing(roadsTextureOpacity, {
          toValue: 0.21, // Final opacity matches current value
          duration: 350, // 300-400ms fade-in
          useNativeDriver: true,
        }).start();
      }, 1000); // 1s delay (0.5s + 0.5s)
    }
  }, []);

  // Fade in vignette overlays with 1.5s delay
  useEffect(() => {
    if (hasAnimatedVignette.current) return;
    hasAnimatedVignette.current = true;

    setTimeout(() => {
      Animated.timing(vignetteOpacity, {
        toValue: 1,
        duration: 600,
        useNativeDriver: true,
      }).start();
    }, 700); // 1.5s delay
  }, []);

  // Fade in and slide up upload button icon on first load with 0.8s delay
  useEffect(() => {
    if (!hasAnimatedIcon.current) {
      hasAnimatedIcon.current = true;
      // Delay 0.8s before starting animation (0.3s + 0.5s)
      setTimeout(() => {
        Animated.parallel([
          Animated.timing(iconOpacity, {
            toValue: 1, // Full opacity
            duration: 350, // Same speed as roads texture
            useNativeDriver: true,
          }),
          Animated.timing(iconTranslateY, {
            toValue: 0, // Slide to correct position
            duration: 1750, // 5x slower, same as last route slide
            easing: Easing.out(Easing.exp), // Exponential easing
            useNativeDriver: true,
          }),
        ]).start();
      }, 800); // 0.8s delay (0.3s + 0.5s)
    }
  }, []);

  // Fade in description text on first load with 1.5s delay
  useEffect(() => {
    if (!hasAnimatedDescription.current) {
      hasAnimatedDescription.current = true;
      // Delay 1.5s before starting fade-in (1s + 0.5s)
      setTimeout(() => {
        Animated.timing(descriptionTextOpacity, {
          toValue: 1, // Full opacity
          duration: 350, // Same speed as other fade-ins
          useNativeDriver: true,
        }).start();
      }, 1500); // 1.5s delay (1s + 0.5s)
    }
  }, []);

  // Helper function for typing animation - stores interval in ref array for cleanup
  const animateTyping = (
    fullText: string,
    setText: (text: string) => void,
    intervalsRef: React.MutableRefObject<NodeJS.Timeout[]>,
    delay: number = 0,
    speed: number = 50
  ) => {
    const timeoutId = setTimeout(() => {
      let currentIndex = 0;
      const interval = setInterval(() => {
        if (currentIndex < fullText.length) {
          setText(fullText.substring(0, currentIndex + 1));
          currentIndex++;
        } else {
          clearInterval(interval);
          // Remove from ref array
          intervalsRef.current = intervalsRef.current.filter(id => id !== interval);
        }
      }, speed);
      intervalsRef.current.push(interval);
    }, delay);
    return timeoutId;
  };

  // Fade in and slide this week's tips section on first load with 2s delay (half of last route delay)
  useEffect(() => {
    if (!hasAnimatedWeekTips.current) {
      hasAnimatedWeekTips.current = true;
      let typingTimeout: NodeJS.Timeout | null = null;

      // Delay 2s before starting animation (half of last route's 4s delay)
      const slideTimeout = setTimeout(() => {
        Animated.parallel([
          Animated.timing(weekTipsOpacity, {
            toValue: 1, // Full opacity
            duration: 700, // 2x slower than 350ms
            easing: Easing.out(Easing.exp), // Exponential easing
            useNativeDriver: true,
          }),
          Animated.timing(weekTipsTranslateX, {
            toValue: 0, // Slide to correct position
            duration: 1750, // 5x slower than 350ms
            easing: Easing.out(Easing.exp), // Exponential easing
            useNativeDriver: true,
          }),
        ]).start();

        // Start typing animation after slide animation begins
        // Calculate last 7 days tips total
        const now = Date.now();
        const sevenDaysAgo = now - (7 * 24 * 60 * 60 * 1000);
        const last7DaysEntries = entries.filter((entry) => entry.timestamp >= sevenDaysAgo);
        // Group by orderKey to get unique visits
        const groupedByOrderKey = new Map<string, TipHistoryEntry>();
        for (const entry of last7DaysEntries) {
          const key = entry.orderKey || `legacy-${entry.timestamp}`;
          const existing = groupedByOrderKey.get(key);
          if (!existing || entry.timestamp > existing.timestamp) {
            groupedByOrderKey.set(key, entry);
          }
        }
        const uniqueVisits = Array.from(groupedByOrderKey.values());
        const last7DaysTotal = uniqueVisits.reduce((sum, entry) => sum + entry.tip, 0);
        if (last7DaysTotal > 0) {
          animateTyping("Last 7 Days:", setWeekTipsLabelText, weekTipsIntervals, 200, 30);
          animateTyping(`$${last7DaysTotal.toFixed(2)}`, setWeekTipsValueText, weekTipsIntervals, 800, 30);
        }
      }, 4500); // 4.5s delay (4s + 0.5s, swapped with last route)

      return () => {
        clearTimeout(slideTimeout);
        if (typingTimeout) clearTimeout(typingTimeout);
        // Clear all typing intervals
        weekTipsIntervals.current.forEach(interval => clearInterval(interval));
        weekTipsIntervals.current = [];
      };
    }
  }, []);

  // Fade in and slide last route section on first load with 4s delay
  useEffect(() => {
    if (!hasAnimatedLastRoute.current && routeHistory && routeHistory.length > 0 && routeHistory[0]) {
      hasAnimatedLastRoute.current = true;
      let typingTimeout: NodeJS.Timeout | null = null;

      // Delay 4s before starting animation
      const slideTimeout = setTimeout(() => {
        Animated.parallel([
          Animated.timing(lastRouteOpacity, {
            toValue: 1, // Full opacity
            duration: 700, // 2x slower than 350ms
            easing: Easing.out(Easing.exp), // Exponential easing
            useNativeDriver: true,
          }),
          Animated.timing(lastRouteTranslateX, {
            toValue: 0, // Slide to correct position
            duration: 1750, // 5x slower than 350ms
            easing: Easing.out(Easing.exp), // Exponential easing
            useNativeDriver: true,
          }),
        ]).start();

        // Start typing animation after slide animation begins
        const lastRoute = routeHistory[0];
        const routeText = `${lastRoute.name} • ${format(
          lastRoute.completedAt || lastRoute.createdAt,
          "MMM d, h:mm a"
        )}`;
        animateTyping("Last Route:", setLastRouteLabelText, lastRouteIntervals, 200, 30);
        animateTyping(routeText, setLastRouteValueText, lastRouteIntervals, 600, 30);
      }, 2500); // 2.5s delay (2s + 0.5s, swapped with week tips)

      return () => {
        clearTimeout(slideTimeout);
        if (typingTimeout) clearTimeout(typingTimeout);
        // Clear all typing intervals
        lastRouteIntervals.current.forEach(interval => clearInterval(interval));
        lastRouteIntervals.current = [];
      };
    }
  }, [routeHistory]);


  // Clear selected image when returning to this screen if no current route
  // Also ensure route is cleared when returning from navigation
  useFocusEffect(
    React.useCallback(() => {
      if (!currentRoute && selectedImage) {
        setSelectedImage(null);
      }
      // Ensure route is fully cleared when returning to home after navigation
      // This resets the screen to "Build Your Route" state
      if (!currentRoute) {
        setSelectedImage(null);
      }
    }, [currentRoute, selectedImage, clearCurrentRoute])
  );

  // Check for notification prompt on first launch
  useFocusEffect(
    React.useCallback(() => {
      const checkNotificationPrompt = async () => {
        // Only show if not asked before and notifications not granted
        if (hasBeenAskedAboutNotifications) {
          return;
        }

        const perms = await checkAllPermissions();
        if (!perms.notifications.granted) {
          // Show notification prompt
          setShowNotificationPrompt(true);
        }
      };

      // Small delay to ensure screen is fully loaded
      const timeoutId = setTimeout(checkNotificationPrompt, 500);
      return () => clearTimeout(timeoutId);
    }, [hasBeenAskedAboutNotifications])
  );

  // Check permissions when screen is focused - debounced to avoid flicker
  useFocusEffect(
    React.useCallback(() => {
      let timeoutId: NodeJS.Timeout;
      const checkPerms = async () => {
        const perms = await checkAllPermissions();
        setPermissions(perms);

        // Show banners only if:
        // 1. Feature toggle is ON
        // 2. Required permission is missing
        const hasAlways = await hasAlwaysLocation();
        const shouldShowLocation = proximityAlertsEnabled && !hasAlways;
        const shouldShowNotification = notificationsEnabled && !perms.notifications.granted;

        setShowLocationBanner(shouldShowLocation);
        setShowNotificationBanner(shouldShowNotification);
      };

      // Debounce permission checks
      timeoutId = setTimeout(checkPerms, 100);
      return () => {
        if (timeoutId) clearTimeout(timeoutId);
      };
    }, [proximityAlertsEnabled, notificationsEnabled])
  );

  // Handle pending deep link actions from widgets
  useFocusEffect(
    React.useCallback(() => {
      const executePendingAction = async () => {
        const pendingAction = getPendingDeepLinkAction();
        const pendingParams = getPendingDeepLinkParams();

        if (pendingAction) {
          console.log(`[DeepLink] Executing pending action: ${pendingAction}`, pendingParams);
          clearPendingDeepLinkAction();

          // Small delay to ensure screen is fully mounted
          setTimeout(async () => {
            if (pendingAction === "scan") {
              // Handle camera scan deep link
              const hasPermission = await requestCameraPermission();
              if (hasPermission) {
                handleTakePhoto();
              }
            } else if (pendingAction === "photo") {
              // Handle photo picker deep link
              const hasPermission = await requestPhotoLibraryPermission();
              if (hasPermission) {
                handlePickImage();
              }
            } else if (pendingAction === "share") {
              // Handle share deep link from iOS Share Extension
              // The shared images will be processed by the useFocusEffect hook below
              console.log("[Share] Received share deep link");
            } else if (pendingAction === "import-shared-image") {
              // Handle shared image from Share Extension
              const imageId = pendingParams.imageId;
              if (imageId) {
                console.log(`[Share] Loading shared image with ID: ${imageId}`);
                try {
                  const asset = await loadSharedImage(imageId);
                  if (asset) {
                    setSelectedImage(asset.uri);
                    processImage(asset);
                    // Clean up the shared image after processing
                    await deleteSharedImage(imageId);
                  } else {
                    Alert.alert(
                      "Image Not Found",
                      "The shared image could not be found. It may have already been processed or expired."
                    );
                  }
                } catch (error) {
                  console.error("[Share] Error loading shared image:", error);
                  Alert.alert(
                    "Error Loading Image",
                    "Failed to load the shared image. Please try sharing again."
                  );
                }
              } else {
                console.error("[Share] No imageId provided in deep link");
                Alert.alert(
                  "Invalid Share",
                  "The shared image information is missing. Please try sharing again."
                );
              }
            }
          }, 300);
        }
      };

      executePendingAction();
    }, [])
  );

  // Reset plus button animation when returning to home page
  useFocusEffect(
    React.useCallback(() => {
      // Reset Lottie to first frame when screen is focused
      plusButtonLottieRef.current?.reset();
      plusButtonLottieRef.current?.pause();
      bottomPlusButtonLottieRef.current?.reset();
      bottomPlusButtonLottieRef.current?.pause();
    }, [])
  );

  // Handle pending shared images from Share Sheet
  useFocusEffect(
    React.useCallback(() => {
      const processSharedImages = async () => {
        const sharedImages = getPendingSharedImages();

        if (sharedImages && sharedImages.length > 0) {
          console.log(`[Share] Processing ${sharedImages.length} shared image(s)`);

          try {
            // Convert shared images to ImagePickerAsset format
            const assets = await convertSharedImagesToAssets(sharedImages);

            if (assets && assets.length > 0) {
              // Use the first image (or process all if needed)
              const firstAsset = assets[0];
              setSelectedImage(firstAsset.uri);
              processImage(firstAsset);
            }
          } catch (error) {
            console.error("[Share] Error processing shared images:", error);
            Alert.alert(
              "Error Processing Image",
              "Failed to process the shared image. Please try again."
            );
          }
        }
      };

      // Small delay to ensure screen is fully mounted
      setTimeout(processSharedImages, 300);
    }, [])
  );

  const requestPermissions = async () => {
    const cameraPermission = await ImagePicker.requestCameraPermissionsAsync();
    const mediaPermission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!cameraPermission.granted || !mediaPermission.granted) {
      Alert.alert(
        "Permissions Required",
        "Camera and photo library access are needed to upload delivery lists."
      );
      return false;
    }
    return true;
  };

  const handleTakePhoto = async () => {
    const hasPermissions = await requestPermissions();
    if (!hasPermissions) return;

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: "images" as any,
      quality: 1,
      allowsEditing: false,
    });

    if (!result.canceled && result.assets[0]) {
      setSelectedImage(result.assets[0].uri);
      processImage(result.assets[0]);
    }
  };

  /**
   * Convert MediaLibrary asset to ImagePicker asset format
   */
  const convertMediaLibraryAssetToImagePicker = async (
    mediaAsset: MediaLibrary.Asset
  ): Promise<ImagePicker.ImagePickerAsset | null> => {
    try {
      if (!mediaAsset || !mediaAsset.id) {
        return null;
      }

      const assetInfo = await MediaLibrary.getAssetInfoAsync(mediaAsset.id);

      if (!assetInfo || !assetInfo.localUri || typeof assetInfo.localUri !== "string") {
        return null;
      }

      const localUriStr = String(assetInfo.localUri);
      if (!localUriStr || localUriStr.trim() === "") {
        return null;
      }

      const assetIdStr = mediaAsset.id ? String(mediaAsset.id) : undefined;
      const filenameStr =
        mediaAsset.filename && typeof mediaAsset.filename === "string"
          ? String(mediaAsset.filename)
          : "image.jpg";
      const widthNum = mediaAsset.width ? Number(mediaAsset.width) : 0;
      const heightNum = mediaAsset.height ? Number(mediaAsset.height) : 0;

      return {
        uri: localUriStr,
        width: widthNum,
        height: heightNum,
        type: "image" as any,
        assetId: assetIdStr,
        mimeType: "image/jpeg",
        fileName: filenameStr,
        fileSize: widthNum * heightNum * 3, // Approximate
        duration: 0,
        exif: null,
        base64: null,
      };
    } catch (error) {
      console.error("[HomeScreen] Error converting MediaLibrary asset:", error);
      return null;
    }
  };

  const autoSelectMostRecentImage = async (): Promise<boolean> => {
    const { status } = await MediaLibrary.requestPermissionsAsync();

    if (status !== "granted") {
      Alert.alert(
        "Permission Required",
        "Photo library access is needed to select a screenshot.",
        [{ text: "OK" }]
      );
      return false;
    }

    try {
      let selectedAsset: MediaLibrary.Asset | undefined;

      // First, try to get the most recent screenshot
      const screenshotAlbum = await MediaLibrary.getAlbumAsync("Screenshots");

      if (screenshotAlbum) {
        const screenshotAssets = await MediaLibrary.getAssetsAsync({
          album: screenshotAlbum,
          mediaType: MediaLibrary.MediaType.photo,
          sortBy: MediaLibrary.SortBy.creationTime,
          first: 1,
        });
        selectedAsset = screenshotAssets.assets[0];
      }

      // If no screenshot found, try looking for files with "screenshot" in filename
      if (!selectedAsset) {
        const recentAssets = await MediaLibrary.getAssetsAsync({
          mediaType: MediaLibrary.MediaType.photo,
          sortBy: MediaLibrary.SortBy.creationTime,
          first: 20,
        });
        selectedAsset = recentAssets.assets.find((asset) =>
          asset.filename?.toLowerCase().includes("screenshot")
        );
      }

      // If still no screenshot, fallback to most recent photo
      if (!selectedAsset) {
        const recentAssets = await MediaLibrary.getAssetsAsync({
          mediaType: MediaLibrary.MediaType.photo,
          sortBy: MediaLibrary.SortBy.creationTime,
          first: 1,
        });
        selectedAsset = recentAssets.assets[0];
      }

      if (!selectedAsset) {
        Alert.alert("No Photos", "No photos found in your library.");
        return false;
      }

      const imageAsset = await convertMediaLibraryAssetToImagePicker(selectedAsset);
      if (!imageAsset) {
        Alert.alert("Error", "Failed to process the selected image.");
        return false;
      }

      setSelectedImage(imageAsset.uri);
      await processImage(imageAsset);
      return true;
    } catch (error) {
      console.error("[HomeScreen] Error auto-selecting image:", error);
      Alert.alert("Error", "Failed to access photo library. Please try again.");
      return false;
    }
  };

  const pickImageFromLibrary = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (status !== "granted") {
      Alert.alert(
        "Permission Required",
        "Photo library access is needed to select photos.",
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
      setSelectedImage(result.assets[0].uri);
      await processImage(result.assets[0]);
    }
  };

  const handlePickImage = async () => {
    try {
      // On iOS, if auto-select is enabled, try to auto-select most recent screenshot/photo
      if (Platform.OS === "ios" && autoSelectLastScreenshot) {
        const success = await autoSelectMostRecentImage();
        if (success) {
          return; // Successfully auto-selected, exit early
        }
        // If auto-select failed, fall through to manual picker
      }

      // Default behavior: open image picker
      await pickImageFromLibrary();
    } catch (error) {
      const errorObj = error instanceof Error ? error : new Error(String(error));
      console.error("[HomeScreen] Error picking image:", errorObj);
      Alert.alert("Error", "Failed to access photo library. Please try again.");
    }
  };

  const handleCameraButtonPress = () => {
    handlePickImage();
  };

  // State for store address prompt modal
  const [showStoreAddressPrompt, setShowStoreAddressPrompt] = useState(false);
  const [storeAddressInput, setStoreAddressInput] = useState("");

  // State for notification prompt modal
  const [showNotificationPrompt, setShowNotificationPrompt] = useState(false);

  // --- Delivery Instructions Modal State ---
  // If you render a Delivery Instructions popover/bottom sheet/modal here, locate its container below.
  // --- Delivery Instructions Modal (popover/bottom sheet) ---
  // Example: If you render a Modal or View for delivery instructions, adjust its bottom offset for iOS.
  // (This is a hint for where to apply the style patch if you find such a modal in this file.)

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

  const handleSaveStoreAddress = () => {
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
  };

  // Check and request notification permission helper (same as SettingsScreen)
  const checkAndRequestNotificationPermission = async (): Promise<boolean> => {
    try {
      const { status: currentStatus } = await Notifications.getPermissionsAsync();
      if (currentStatus === "granted") {
        return true;
      }

      const { status: finalStatus } = await Notifications.requestPermissionsAsync();
      return finalStatus === "granted";
    } catch (error) {
      console.error("[HomeScreen] Error checking/requesting notification permissions:", error);
      return false;
    }
  };

  // Handle notifications toggle in prompt (same logic as SettingsScreen)
  const handleNotificationPromptToggle = async (value: boolean) => {
    if (value) {
      // When turning ON, check and request permission first
      const hasPermission = await checkAndRequestNotificationPermission();

      if (!hasPermission) {
        // Permission not granted - show alert and open settings
        setNotifications(false);
        Alert.alert(
          "Notifications Required",
          "Please enable notifications in Settings to receive delivery updates and app reminders.",
          [
            { text: "Cancel", style: "cancel" },
            {
              text: "Open Settings",
              onPress: async () => {
                await openDeviceSettings();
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

    // Update permission status
    const updatedPermissions = await checkAllPermissions();
    setNotificationPromptPermissionStatus(updatedPermissions);
    setPermissions(updatedPermissions);
  };

  // Handle proximity alerts toggle in prompt (same logic as SettingsScreen)
  const handleProximityPromptToggle = async (value: boolean) => {
    if (value) {
      // Check current permission state
      const currentPermissions = await checkAllPermissions();

      if (!currentPermissions.location.granted) {
        // First time - request foreground permission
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
        setNotificationPromptPermissionStatus(updatedPermissions);
        setPermissions(updatedPermissions);
      } else if (!currentPermissions.location.hasAlways) {
        // Has foreground but not Always - show upgrade prompt
        setShowAlwaysLocationPrompt(true);
      }
    }

    // When proximity alerts is enabled, also enable background geofencing
    setProximityAlerts(value);
    setBackgroundGeofencing(value);

    // Update permission status
    const updatedPermissions = await checkAllPermissions();
    setNotificationPromptPermissionStatus(updatedPermissions);
    setPermissions(updatedPermissions);
  };

  const handleDismissNotificationPrompt = () => {
    // Mark as asked so we don't ask again
    setHasBeenAskedAboutNotifications(true);
    setShowNotificationPrompt(false);
  };

  // Load permission status when prompt is shown
  useEffect(() => {
    if (showNotificationPrompt) {
      const loadPermissions = async () => {
        const status = await checkAllPermissions();
        setNotificationPromptPermissionStatus(status);
      };
      loadPermissions();
    }
  }, [showNotificationPrompt]);

  const processImage = async (asset: ImagePicker.ImagePickerAsset) => {
    try {
      // Check PRO gating BEFORE processing
      const { canCreate, reason } = canCreateRoute();
      if (!canCreate) {
        Alert.alert("Route Limit Reached", reason || "Upgrade to Pro for unlimited routes.", [
          { text: "Cancel", style: "cancel" },
          {
            text: "Upgrade",
            onPress: () => setShowPaywall(true),
          },
        ]);
        return;
      }

      // Check if store address is set before processing route
      // Do this BEFORE showing loading overlay so the prompt isn't covered
      if (!isStoreAddressSet()) {
        await promptForStoreAddress();
        // Continue regardless - if they don't want to set it, routes won't include return-to-store
      }

      // Now show loading overlay after store address prompt is resolved
      setIsProcessing(true);

      // Check if dummy route mode is enabled
      if (dummyRouteOnOCR) {
        // Add 3 second delay after loading overlay begins to show loading longer
        await new Promise(resolve => setTimeout(resolve, 3000));

        // Generate a dummy route instead of using OCR
        const dummyRoute = await generateDummyRoute();

        // Set the route in the store
        setCurrentRoute(dummyRoute);

        // Mark free route as used (if applicable)
        markFreeRouteUsed();

        // Initialize route distances (geocode addresses and calculate distances)
        await initializeRouteDistances(dummyRoute);

        // Navigate to RouteDetails or start navigation if autoroute enabled
        if (autoStartRoute) {
          // Track first order of shift for pace-to-goal notifications
          await onFirstOrderOfShift();

          // Save all tips from addresses to tip history before completing route
          dummyRoute.addresses.forEach((addr) => {
            if (addr.tipAmount !== undefined && addr.tipAmount !== null) {
              const orderKey = `${dummyRoute.id}:${addr.id}`;
              const paymentType = addr.isCash ? "cash" : "card";
              upsertTip(addr.address, addr.apartmentNumber, orderKey, addr.tipAmount, paymentType);
            }
          });

          // Save route to history immediately (as "in progress")
          completeRoute(null);

          // Start navigation
          const result = await startNavigation(dummyRoute.addresses);
          if (!result.success) {
            Alert.alert("Navigation Error", result.error || "Could not start navigation.");
          }
          setTimeout(() => {
            (navigation as any).navigate("HistoryTab");
          }, 2000);
        } else {
          // Navigate to root-level RouteDetails screen
          // Navigation hierarchy: HomeScreen -> HomeStack -> TabNavigator -> RootStack
          const rootNavigation = navigation.getParent()?.getParent()?.getParent();
          if (rootNavigation) {
            (rootNavigation as any).navigate("RouteDetails");
          } else {
            // Fallback: try direct navigation (React Navigation may find it automatically)
            (navigation as any).navigate("RouteDetails");
          }
        }

        setIsProcessing(false);
        setSelectedImage(null);
        return;
      }

      // Use full OCR extraction to get deliveries and order numbers
      const ocrResult = await extractFullOCRData(asset);

      if (ocrResult.deliveries.length === 0) {
        setSelectedImage(null);
        // Show toast instead of alert
        setToastMessage("First screenshot your route and try again.");
        setToastVisible(true);
        Animated.sequence([
          Animated.timing(toastOpacity, {
            toValue: 1,
            duration: 200,
            useNativeDriver: true,
          }),
          Animated.delay(2000),
          Animated.timing(toastOpacity, {
            toValue: 0,
            duration: 200,
            useNativeDriver: true,
          }),
        ]).start(() => setToastVisible(false));
        return;
      }

      // Detect photo source and get asset identifier for screenshots
      let photoSource: 'screenshot' | 'camera' | undefined;
      let photoAssetIdentifier: string | undefined;
      
      // Check if this is a screenshot from Photos library (has assetId or ph:// URI)
      const isScreenshot = asset.assetId || asset.uri.startsWith("ph://");
      
      if (isScreenshot) {
        photoSource = 'screenshot';
        try {
          // Get the asset identifier (PHAsset.localIdentifier)
          let assetId: string | undefined;
          if (asset.assetId) {
            assetId = asset.assetId;
          } else if (asset.uri.startsWith("ph://")) {
            assetId = asset.uri.replace("ph://", "").split("/")[0];
          }
          
          if (assetId) {
            // Use assetId as the identifier (MediaLibrary uses asset IDs, not localIdentifier)
            // The assetId is sufficient for deletion via MediaLibrary.deleteAssetsAsync
            photoAssetIdentifier = assetId;
          }
        } catch (assetError) {
          console.warn("Error getting asset identifier:", assetError);
          // Continue without asset identifier
        }
      } else {
        // Camera-captured photo
        photoSource = 'camera';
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

      // Helper function to parse address and extract apt/unit and gate code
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

        // Patterns for apt/unit extraction - ignore building numbers in instructions
        // Only look for apt/unit patterns, not building numbers
        const aptPatterns = [
          // Apt patterns (ignore typos like apts, aptmnt, apartmnt)
          /(?:Apt|APT|Apt\.|Apartment|APARTMENT|Apts|APTS|Aptmnt|APTMNT|Apartmnt|APARTMNT)\s*#?\s*([A-Z0-9]+)/i,
          // Unit patterns
          /(?:Unit|UNIT|Unit\.)\s*#?\s*([A-Z0-9]+)/i,
          // Room patterns
          /(?:Room|ROOM|Room\.)\s*#?\s*([A-Z0-9]+)/i,
        ];

        // Helper function to clean apt/unit value (remove #, spaces, keep only numbers/letters)
        const cleanAptUnit = (value: string): string => {
          return value.replace(/[#\s]/g, "").trim();
        };

        // First, try to extract apt/unit from the address line
        for (const pattern of aptPatterns) {
          const match = address.match(pattern);
          if (match) {
            const aptValue = match[1]?.trim();
            if (aptValue) {
              const cleaned = cleanAptUnit(aptValue);
              if (cleaned) {
                aptUnit = cleaned;
                // Remove apt/unit from street address
                streetAddress = address.substring(0, match.index).trim();
                break;
              }
            }
          }
        }

        // If apt/unit not found in address, check instructions (but ignore building numbers)
        if (!aptUnit) {
          // Remove building number patterns from instructions before searching for apt/unit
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

        // Extract gate code from instructions (keep hashtags/pound signs)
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

        // Clean up street address - remove trailing commas, #, etc.
        streetAddress = streetAddress.replace(/[,\s#]+$/, "").trim();

        return { streetAddress, aptUnit, gateCode };
      };

      // Convert to DeliveryAddress format
      const addresses: DeliveryAddress[] = ocrResult.deliveries.map((delivery, index) => {
        // Parse address to separate street, apt/unit, and gate code
        const parsed = parseAddressFields(
          delivery.address || "",
          delivery.notes,
          delivery.specialInstructions
        );

        // Use OCR-extracted values if available, otherwise use parsed values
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
          // Default intent when none provided
          intentInstruction = "Meet at door";
        }

        return {
          id: `${Date.now()}-${index}`,
          address: streetAddress, // Use cleaned street address as the main address field
          orderNumber: delivery.orderNumber,
          originalInstructions, // immutable raw instructions
          notes: delivery.notes || originalInstructions, // keep existing notes text (no canonical overwrite)
          gateCode: gateCode,
          apartmentNumber: aptUnit, // Store apt/unit in apartmentNumber field
          specialInstructions: intentInstruction, // Store intent for emoji/logic
          customerName: delivery.customerName,
          isCash: delivery.isCash,
          phone: delivery.phone, // Include phone number from OCR
          tipAmount: delivery.tip !== undefined && delivery.tip !== null ? delivery.tip : undefined, // Include tip from OCR
          total: delivery.total !== undefined && delivery.total !== null ? delivery.total : undefined, // Include total from OCR
          isCompleted: false,
        };
      });

      // Auto-assign order numbers for addresses that don't have one
      autoAssignOrderNumbers(addresses);

      // Generate route name from order numbers or use date
      const routeName = ocrResult.orderNumbers.length > 0
        ? `Orders: ${ocrResult.orderNumbers.slice(0, 6).join(" • ")}${ocrResult.orderNumbers.length > 6 ? ` +${ocrResult.orderNumbers.length - 6} more` : ""}`
        : `Route ${new Date().toLocaleDateString()}`;

      // Calculate route ETA (store → stops → store)
      const plannedDurationMinutes = await calculateRouteETAMinutes(addresses);

      // Create new route - use permanent image URI
      const newRoute: Route = {
        id: `route-${Date.now()}`,
        name: routeName,
        addresses,
        createdAt: Date.now(),
        mapUrl: generateAppleMapsUrl(addresses),
        orderNumbers: ocrResult.orderNumbers,
        imageUri: permanentImageUri, // Save the permanent image URI
        photoSource, // Mark as screenshot or camera
        photoAssetIdentifier, // Store PHAsset.localIdentifier for screenshots
        plannedDurationMinutes: plannedDurationMinutes || undefined, // Set ETA if calculated
      };

      // Set the route in the store - this must happen before completeRoute
      setCurrentRoute(newRoute);

      // Mark free route as used (if applicable)
      markFreeRouteUsed();

      // Initialize route distances (geocode addresses and calculate distances)
      await initializeRouteDistances(newRoute);

      // If auto-start is enabled, skip RouteDetails and start navigation directly
      if (autoStartRoute) {
        // Verify imageUri is set before completing route
        if (!newRoute.imageUri && selectedImage) {
          // If somehow imageUri wasn't set, update it now
          setCurrentRoute({ ...newRoute, imageUri: selectedImage });
        }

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
        // The imageUri should be preserved from newRoute above
        completeRoute(null);

        // Start proximity tracking in the background
        // This will track the current stop and send notifications when approaching
        const trackingResult = await startProximityTracking(newRoute.id, newRoute.addresses);
        if (!trackingResult.success) {
          console.warn("[HomeScreen] Failed to start proximity tracking:", trackingResult.error);
          // Continue anyway - navigation will still work
        }

        // Start navigation
        const result = await startNavigation(newRoute.addresses);
        if (!result.success) {
          Alert.alert(
            "Navigation Error",
            result.error || "Could not start navigation. Please try again."
          );
          return;
        }

        // Add 2s delay before clearing route and navigating to prevent jarring flash
        setTimeout(() => {
          // Clear the UI state to hide ActiveRouteCard on Home/Route tab
          clearCurrentRoute();

          // Navigate to Orders tab (HistoryTab)
          // The most recent order will auto-expand due to HistoryScreen's useFocusEffect
          (navigation as any).navigate("HistoryTab");
        }, 2000);
      } else {
        // Normal flow: navigate to RouteDetails screen (root level)
        // Navigation hierarchy: HomeScreen -> HomeStack -> TabNavigator -> RootStack
        const rootNavigation = navigation.getParent()?.getParent()?.getParent();
        if (rootNavigation) {
          (rootNavigation as any).navigate("RouteDetails");
        } else {
          // Fallback: try direct navigation (React Navigation may find it automatically)
          (navigation as any).navigate("RouteDetails");
        }
      }
    } catch (error) {
      const errorObj = error instanceof Error ? error : new Error(String(error));
      console.error("Error processing image:", errorObj);

      // Log error to debug store - ensure message is always a string
      const errorMessage = String(errorObj.message || "Unknown error");
      setLastError(500, errorMessage);

      // Show user-friendly error or detailed error in dev mode
      const displayMessage = __DEV__ || useDebugStore.getState().debugEnabled
        ? `Failed to extract addresses: ${errorMessage}`
        : "Failed to extract addresses from the image. Please try again.";

      Alert.alert("Processing Error", displayMessage);
    } finally {
      setIsProcessing(false);
    }
  };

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

  const handleLogoTripleTap = () => {
    const newCount = tapCount + 1;
    setTapCount(newCount);

    // Clear existing timeout
    if (tapTimeoutRef.current) {
      clearTimeout(tapTimeoutRef.current);
    }

    // Reset tap count after 1 second
    tapTimeoutRef.current = setTimeout(() => {
      setTapCount(0);
    }, 1000);

    // If triple tap detected, toggle debug
    if (newCount === 3) {
      setDebugEnabled(!debugEnabled);
      setTapCount(0);
      if (tapTimeoutRef.current) {
        clearTimeout(tapTimeoutRef.current);
      }
      showToast();
    }
  };

  const handleClearRoute = () => {
    clearCurrentRoute();
    showToast();
  };

  const handleOpenDailySummary = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    (navigation as any).navigate("DailySummary");
  };

  const handleOpenSettings = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    (navigation as any).navigate("Settings");
  };

  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <View style={{ flex: 1, width: Math.min(SCREEN_WIDTH, 480) }}>
        <SafeAreaView
          className="flex-1 bg-[#0F1112]"
          edges={["top", "bottom"]}
          style={Platform.OS === "android" ? { flex: 1, width: "100%" } : undefined}
        >
          {/* Static Grid Background */}
          <View
            style={{
              position: "absolute",
              top: 0,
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
                  opacity: 0.08, // Grid line opacity
                }}
              />
            ))}
            {/* Horizontal lines - smaller grid (26px spacing) */}
            {Array.from({ length: Math.ceil(SCREEN_HEIGHT / 26) + 2 }).map((_, i) => (
              <View
                key={`h-${i}`}
                style={{
                  position: "absolute",
                  top: i * 26,
                  left: 0,
                  right: 0,
                  height: 1,
                  backgroundColor: activeColor,
                  opacity: 0.08, // Grid line opacity
                }}
              />
            ))}
          </View>

          {/* Dark Navy Vignette - Above map, below upload button, ends at navbar */}
          {(() => {
            const navbarHeight = Platform.OS === "ios"
              ? 60 + Math.max(insets.bottom, 34) + 8
              : 60 + Math.max(insets.bottom, 24) + 8;
            const vignetteHeight = SCREEN_HEIGHT - navbarHeight; // Full height minus navbar

            return (
              <Animated.View style={{ opacity: vignetteOpacity }}>
                <View
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    height: vignetteHeight, // Explicit height to reach navbar
                    pointerEvents: "none",
                  }}
                >
                  {/* Top edge vignette - more spread out */}
                  <LinearGradient
                    colors={["rgba(8, 12, 20, 0.42)", "transparent"]}
                    locations={[0, 0.6]}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      right: 0,
                      height: vignetteHeight * 0.5, // More spread out - covers 50% of height
                    }}
                  />
                  {/* Bottom edge vignette - more spread out, extends to navbar */}
                  <LinearGradient
                    colors={["transparent", "rgba(8, 12, 20, 0.42)"]}
                    locations={[0.4, 1]}
                    style={{
                      position: "absolute",
                      bottom: 0,
                      left: 0,
                      right: 0,
                      height: vignetteHeight * 0.5, // More spread out - covers 50% of height
                    }}
                  />
                  {/* Left edge vignette - more spread out */}
                  <LinearGradient
                    colors={["rgba(8, 12, 20, 0.42)", "transparent"]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    locations={[0, 0.6]}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      bottom: 0,
                      width: SCREEN_WIDTH * 0.5, // More spread out - covers 50% of width
                      height: vignetteHeight,
                    }}
                  />
                  {/* Right edge vignette - more spread out */}
                  <LinearGradient
                    colors={["transparent", "rgba(8, 12, 20, 0.42)"]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    locations={[0.4, 1]}
                    style={{
                      position: "absolute",
                      top: 0,
                      right: 0,
                      bottom: 0,
                      width: SCREEN_WIDTH * 0.5, // More spread out - covers 50% of width
                      height: vignetteHeight,
                    }}
                  />
                </View>
              </Animated.View>
            );
          })()}

          {/* Edge-to-edge dark vignette - radial from center */}
          <Animated.View style={{ opacity: vignetteOpacity }}>
            <View
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                pointerEvents: "none",
              }}
            >
              {/* Top edge vignette */}
              <LinearGradient
                colors={["rgba(0, 0, 0, 0.07)", "transparent"]}
                locations={[0, 0.4]}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  right: 0,
                  height: SCREEN_HEIGHT * 0.3,
                }}
              />
              {/* Bottom edge vignette */}
              <LinearGradient
                colors={["transparent", "rgba(0, 0, 0, 0.07)"]}
                locations={[0.6, 1]}
                style={{
                  position: "absolute",
                  bottom: 0,
                  left: 0,
                  right: 0,
                  height: SCREEN_HEIGHT * 0.3,
                }}
              />
              {/* Left edge vignette */}
              <LinearGradient
                colors={["rgba(0, 0, 0, 0.07)", "transparent"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                locations={[0, 0.4]}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  bottom: 0,
                  width: SCREEN_WIDTH * 0.3,
                }}
              />
              {/* Right edge vignette */}
              <LinearGradient
                colors={["transparent", "rgba(0, 0, 0, 0.07)"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                locations={[0.6, 1]}
                style={{
                  position: "absolute",
                  top: 0,
                  right: 0,
                  bottom: 0,
                  width: SCREEN_WIDTH * 0.3,
                }}
              />
            </View>
          </Animated.View>

          {/* Top Linear Gradient - From top going down */}
          <LinearGradient
            colors={["rgba(0,0,0,0.9)", "transparent"]}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: 160 + insets.top, // 160px gradient + safe area
              zIndex: 98,
              pointerEvents: "none", // Allow touches to pass through to content behind
            }}
          />

          {/* Blur background behind top controls */}
          <BlurView
            intensity={20}
            tint="dark"
            style={{
              position: "absolute",
              top: insets.top + 8,
              left: 16,
              right: 16,
              height: 80, // Approximate height for controls
              borderRadius: 12,
              opacity: 0.12, // 10-15% opacity
              zIndex: 99,
              pointerEvents: "none",
            }}
          />

          {/* Top Header HUD - Return to Store + Settings */}
          <View
            style={{
              position: "absolute",
              top: insets.top + 8,
              left: 16,
              right: 16,
              zIndex: 100,
              flexDirection: "row",
              alignItems: "flex-start",
              justifyContent: "space-between",
            }}
          >
            {/* Return to Store Widget - Left */}
            <View style={{ flex: 1, marginRight: 12 }}>
              {showReturnToStoreWidget && <ReturnToStoreWidget />}
              {/* Last route text - redesigned with background (swapped position) */}
              {routeHistory && routeHistory.length > 0 && routeHistory[0] && (
                <Animated.View
                  style={{
                    marginTop: 6,
                    paddingHorizontal: 8,
                    paddingVertical: 6,
                    borderRadius: 6,
                    backgroundColor: "rgba(0, 0, 0, 0.12)", // 10-15% opacity dark background
                    alignSelf: "flex-start",
                    opacity: lastRouteOpacity, // Fade-in animation
                    transform: [{ translateX: lastRouteTranslateX }], // Slide from left
                  }}
                >
                  {Platform.OS === "ios" && (
                    <BlurView
                      intensity={10}
                      tint="dark"
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        borderRadius: 6,
                      }}
                    />
                  )}
                  <Text
                    style={{
                      fontSize: 11, // Slightly increased from 10
                      color: "#9CA3AF", // More readable
                      fontWeight: "500",
                      marginBottom: 2,
                    }}
                  >
                    {lastRouteLabelText}
                  </Text>
                  <Text
                    style={{
                      fontSize: 11, // Slightly increased from 10
                      color: "#9CA3AF", // More readable
                      fontWeight: "400",
                    }}
                  >
                    {lastRouteValueText}
                  </Text>
                </Animated.View>
              )}
              {/* Last 7 Days Tips - redesigned with background (swapped position) */}
              {(() => {
                // Calculate last 7 days tips total
                const now = Date.now();
                const sevenDaysAgo = now - (7 * 24 * 60 * 60 * 1000);
                const last7DaysEntries = entries.filter((entry) => entry.timestamp >= sevenDaysAgo);
                // Group by orderKey to get unique visits
                const groupedByOrderKey = new Map();
                for (const entry of last7DaysEntries) {
                  const key = entry.orderKey || `legacy-${entry.timestamp}`;
                  const existing = groupedByOrderKey.get(key);
                  if (!existing || entry.timestamp > existing.timestamp) {
                    groupedByOrderKey.set(key, entry);
                  }
                }
                const uniqueVisits = Array.from(groupedByOrderKey.values());
                const last7DaysTotal = uniqueVisits.reduce((sum, entry) => sum + entry.tip, 0);
                return last7DaysTotal > 0 ? (
                  <Animated.View
                    style={{
                      marginTop: 6,
                      paddingHorizontal: 8,
                      paddingVertical: 6,
                      borderRadius: 6,
                      backgroundColor: "rgba(0, 0, 0, 0.12)", // 10-15% opacity dark background
                      alignSelf: "flex-start",
                      opacity: weekTipsOpacity, // Fade-in animation
                      transform: [{ translateX: weekTipsTranslateX }], // Slide from left
                    }}
                  >
                    {Platform.OS === "ios" && (
                      <BlurView
                        intensity={10}
                        tint="dark"
                        style={{
                          position: "absolute",
                          top: 0,
                          left: 0,
                          right: 0,
                          bottom: 0,
                          borderRadius: 6,
                        }}
                      />
                    )}
                    <Text
                      style={{
                        fontSize: 11, // Slightly increased from 10
                        color: activeColor, // Theme color
                        fontWeight: "500",
                        marginBottom: 2,
                      }}
                    >
                      {weekTipsLabelText}
                    </Text>
                    <Text
                      style={{
                        fontSize: 11, // Slightly increased from 10
                        color: "#9CA3AF", // More readable
                        fontWeight: "400",
                      }}
                    >
                      {weekTipsValueText}
                    </Text>
                  </Animated.View>
                ) : null;
              })()}
            </View>

          </View>

          {/* Top Right Buttons Container - Pro & Settings stacked vertically */}
          <View
            style={{
              position: "absolute",
              top: insets.top + 8,
              right: 16,
              zIndex: 200,
              alignItems: "flex-end",
              gap: 8,
            }}
          >
            {/* Pro Upgrade Button - Free Users Only */}
            {!isProUser && (
              <Animated.View
                style={{
                  transform: [{ scale: proButtonScale }],
                }}
              >
                <Pressable
                  onPressIn={() => {
                    Animated.parallel([
                      Animated.spring(proButtonScale, {
                        toValue: 1.08,
                        useNativeDriver: true,
                        tension: 300,
                        friction: 10,
                      }),
                      Animated.timing(proButtonBrightness, {
                        toValue: 1,
                        duration: 150,
                        useNativeDriver: true,
                      }),
                    ]).start();
                  }}
                  onPressOut={() => {
                    Animated.parallel([
                      Animated.spring(proButtonScale, {
                        toValue: 1.0,
                        useNativeDriver: true,
                        tension: 300,
                        friction: 10,
                      }),
                      Animated.timing(proButtonBrightness, {
                        toValue: 0,
                        duration: 150,
                        useNativeDriver: true,
                      }),
                    ]).start();
                  }}
                  onPress={() => setShowPaywall(true)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <View
                    style={{
                      backgroundColor: "rgba(255,255,255,0.08)",
                      borderRadius: 12,
                      paddingVertical: 6,
                      paddingHorizontal: 10,
                      borderWidth: 1,
                      borderColor: "#3B82F6",
                      flexDirection: "row",
                      alignItems: "center",
                      overflow: "hidden",
                    }}
                  >
                    <Image
                      source={require("../../assets/R-no-border-1080.png")}
                      style={{ width: 16, height: 16, marginRight: 6 }}
                      resizeMode="contain"
                    />
                    <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "600" }}>
                      Pro
                    </Text>
                    {/* White overlay that fades in on press */}
                    <Animated.View
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        backgroundColor: "rgba(255, 255, 255, 0.6)",
                        borderRadius: 12,
                        opacity: proButtonBrightness.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, 0.6],
                        }),
                      }}
                      pointerEvents="none"
                    />
                  </View>
                </Pressable>
              </Animated.View>
            )}
            {/* Daily Summary and Settings Buttons Container - Horizontal */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
              }}
            >
              {/* Daily Summary Button */}
              <Pressable
                onPress={handleOpenDailySummary}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                className="active:opacity-60"
              >
                <Image
                  source={require("../../assets/summary.png")}
                  style={{ width: 28.6, height: 28.6, tintColor: "#868C98" }}
                  resizeMode="contain"
                />
              </Pressable>
              {/* Settings Button */}
              <Pressable
                onPress={handleOpenSettings}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                className="active:opacity-60"
              >
                <Ionicons name="settings-outline" size={28.8} color="#7A7F8A" /> {/* 20% larger: 24 * 1.2 = 28.8 */}
              </Pressable>
            </View>
          </View>

          {/* Permission Banners - Below top header */}
          <View
            style={{
              position: "absolute",
              top: insets.top + 56 + 10, // Header height (56) + spacing (10)
              left: 0,
              right: 0,
              zIndex: 0,
              paddingHorizontal: 16,
              gap: 10,
            }}
          >
            {showLocationBanner && (
              <PermissionBanner type="location" onDismiss={() => setShowLocationBanner(false)} />
            )}
            {showNotificationBanner && (
              <PermissionBanner type="notifications" onDismiss={() => setShowNotificationBanner(false)} />
            )}
          </View>

          {/* Content - Non-scrollable with centered layout */}
          {selectedImage ? (
            <View className="flex-1 px-6 pt-5" style={Platform.OS === "android" ? { flex: 1, width: "100%" } : undefined}>
              <Image
                source={{ uri: selectedImage }}
                className="w-full h-64 rounded-md mb-4"
                resizeMode="cover"
              />
              <Pressable
                onPress={() => setSelectedImage(null)}
                className="bg-white/10 rounded-md py-3 px-6 active:opacity-70"
              >
                <Text className="text-white text-center text-base font-semibold">
                  Cancel
                </Text>
              </Pressable>
            </View>
          ) : (
            <View className="flex-1 px-6" style={Platform.OS === "android" ? { flex: 1, width: "100%" } : undefined}>
              {/* Center Stack - Vertically centered based on full screen height */}
              <View
                className="items-center"
                style={{
                  position: "absolute",
                  top: 0,
                  left: 24,
                  right: 24,
                  bottom: 0,
                  justifyContent: "center",
                  // Account for top header (insets.top + 56 + 8) and bottom tab bar (60 + max(insets.bottom, 34/24) + 8)
                  // On Android, ensure minimum status bar height (24px) if insets.top is 0 or very small
                  paddingTop: Platform.OS === "android"
                    ? Math.max(insets.top, 24) + 64
                    : insets.top + 64,
                  paddingBottom: Platform.OS === "ios"
                    ? 60 + Math.max(insets.bottom, 34) + 8
                    : 60 + Math.max(insets.bottom, 24) + 8,
                }}
              >
                {/* Vertical stack containing hero circle and description text */}
                <View
                  style={{
                    alignItems: 'center',
                    // Device-specific vertical positioning: move down on iPhone, keep iPad unchanged
                    marginTop: Platform.OS === 'ios' && !Platform.isPad ? 50 : 0,
                  }}
                >
                  {/* Hero Circle with Action Buttons */}
                  <Animated.View
                    className="items-center justify-center"
                    style={{
                      opacity: uploadButtonOpacity, // Fade-in animation
                    }}
                  >
                    {/* Container for hero circle and action buttons */}
                    <View
                      style={{ position: 'relative', width: 315, height: 315 }}
                    >
                      {/* Marching ants Lottie animation - outside blue border, linked to hero button animation */}
                      <Animated.View
                        style={{
                          position: 'absolute',
                          width: 315,
                          height: 315,
                          top: 0,
                          left: 0,
                          opacity: 0.4,
                          transform: [
                            { scale: heroButtonScale },
                          ],
                        }}
                      >
                        <MaskedView
                          style={{ width: 315, height: 315 }}
                          maskElement={
                            <Svg width={315} height={315}>
                              {/* White circle that reveals based on rotation */}
                              <AnimatedCircle
                                cx={157.5}
                                cy={157.5}
                                r={156.25}
                                fill="none"
                                stroke="white"
                                strokeWidth={315}
                                strokeDasharray={[982, 982]}
                                strokeDashoffset={lottieRevealRotation.interpolate({
                                  inputRange: [0, 360],
                                  outputRange: [982, 0], // Animate from hidden to fully visible
                                })}
                                rotation={-90}
                                origin="157.5, 157.5"
                              />
                            </Svg>
                          }
                        >
                          <LottieView
                            ref={marchingAntsLottieRef}
                            source={require('../../assets/lotties/marchingants.json')}
                            style={{
                              width: 315,
                              height: 315,
                            }}
                            loop={true}
                            speed={0.7} // 30% slower (1 - 0.3 = 0.7)
                            colorFilters={[
                              {
                                keypath: "Shape Layer 1",
                                color: currentTheme.colors.iconGlow,
                              },
                            ]}
                          />
                        </MaskedView>
                      </Animated.View>

                      {/* Main hero button with gradient border */}
                      <View style={{ position: 'absolute', top: 12.5, left: 12.5 }}>
                        <Pressable
                          onPressIn={() => {
                            // Scale down on press (reduced by 30% for more subtle effect)
                            Animated.spring(heroButtonScale, {
                              toValue: 0.95275, // Scale down slightly (reduced from 0.9325 by 30%)
                              useNativeDriver: true,
                              tension: 300,
                              friction: 10,
                            }).start();
                          }}
                          onPressOut={() => {
                            // Reset scale and trigger press action
                            Animated.spring(heroButtonScale, {
                              toValue: 1.0,
                              useNativeDriver: true,
                              tension: 300,
                              friction: 10,
                            }).start();
                            handleCameraButtonPress();
                          }}
                          className="items-center justify-center"
                          style={{
                            width: 290, // 232 * 1.25
                            height: 290, // 232 * 1.25
                          }}
                          accessibilityLabel="Upload route screenshot"
                          accessibilityRole="button"
                        >
                          <Animated.View
                            style={{
                              width: 290,
                              height: 290,
                              transform: [{ scale: heroButtonScale }],
                            }}
                          >
                            {/* Gradient border layer with animation */}
                            {(() => {
                              // Rotate the gradient for animated movement
                              const rotate = gradientAnim.interpolate({
                                inputRange: [0, 1],
                                outputRange: ['0deg', '360deg'],
                              });

                              return (
                                <View style={{ width: 290, height: 290 }}>
                                  <Animated.View
                                    style={{
                                      width: 290,
                                      height: 290,
                                      borderRadius: 145,
                                      transform: reduceMotionEnabled ? [] : [{ rotate }],
                                      position: 'absolute',
                                    }}
                                  >
                                    <LinearGradient
                                      colors={currentTheme.colors.gradient as [string, string, ...string[]]}
                                      start={{ x: 0, y: 0 }}
                                      end={{ x: 1, y: 1 }}
                                      style={{
                                        width: 290,
                                        height: 290,
                                        borderRadius: 145,
                                        padding: 3.75, // Border width (3 * 1.25)
                                        shadowColor: currentTheme.colors.shadow,
                                        shadowOffset: { width: 0, height: 5 },
                                        shadowOpacity: 0.4,
                                        shadowRadius: 15,
                                        elevation: 8,
                                      }}
                                    >
                                      {/* Solid dark grey background - no animation */}
                                      <View
                                        style={{
                                          flex: 1,
                                          borderRadius: 141.25,
                                          backgroundColor: '#121518', // Solid dark grey
                                        }}
                                      />
                                    </LinearGradient>
                                  </Animated.View>
                                  {/* Solid dark background behind roads texture - prevents map from showing through */}
                                  <View
                                    style={{
                                      position: 'absolute',
                                      width: 282.5, // 290 - 7.5 (accounting for border padding)
                                      height: 282.5,
                                      borderRadius: 141.25,
                                      backgroundColor: '#121518', // Same dark gray as button background
                                      top: 3.75, // Match border padding
                                      left: 3.75,
                                    }}
                                  />
                                  {/* Still roads texture layer - outside rotating container, animated fade-in */}
                                  <Animated.View
                                    style={{
                                      position: 'absolute',
                                      width: 282.5, // 290 - 7.5 (accounting for border padding)
                                      height: 282.5,
                                      borderRadius: 141.25,
                                      opacity: roadsTextureOpacity, // Animated fade-in from 0 to 0.21
                                      top: 3.75, // Match border padding
                                      left: 3.75,
                                      overflow: 'hidden',
                                    }}
                                  >
                                    <Image
                                      source={require("../../assets/roads-texture-2.png")}
                                      style={{
                                        width: '100%',
                                        height: '100%',
                                      }}
                                      resizeMode="cover"
                                    />
                                    {/* Contrast enhancement overlay - darken shadows to increase contrast */}
                                    <View
                                      style={{
                                        position: 'absolute',
                                        top: 0,
                                        left: 0,
                                        right: 0,
                                        bottom: 0,
                                        backgroundColor: '#000000',
                                        opacity: 0.12, // Dark overlay to deepen shadows and increase contrast
                                      }}
                                    />
                                    {/* Theme color tint overlay */}
                                    <View
                                      style={{
                                        position: 'absolute',
                                        top: 0,
                                        left: 0,
                                        right: 0,
                                        bottom: 0,
                                        backgroundColor: activeColor,
                                        opacity: 0.15, // Adjust opacity to control tint intensity
                                      }}
                                    />
                                  </Animated.View>

                                  {/* Radial Vignette Overlay */}
                                  <Animated.View
                                    style={{
                                      position: 'absolute',
                                      width: 282.5,
                                      height: 282.5,
                                      borderRadius: 141.25,
                                      opacity: vignetteOpacity,
                                      top: 3.75,
                                      left: 3.75,
                                      overflow: 'hidden',
                                      pointerEvents: 'none',
                                    }}
                                  >
                                    <Svg height="100%" width="100%">
                                      <Defs>
                                        <RadialGradient
                                          id="heroVignette"
                                          cx="50%"
                                          cy="50%"
                                          rx="50%"
                                          ry="50%"
                                          fx="50%"
                                          fy="50%"
                                          gradientUnits="userSpaceOnUse"
                                        >
                                          <Stop offset="0.6" stopColor="#000000" stopOpacity="0" />
                                          <Stop offset="1" stopColor="#000000" stopOpacity="0.4" />
                                        </RadialGradient>
                                      </Defs>
                                      <Rect x="0" y="0" width="100%" height="100%" fill="url(#heroVignette)" />
                                    </Svg>
                                  </Animated.View>
                                  {/* Icon - outside rotating container to keep it stable */}
                                  <Animated.View
                                    style={{
                                      width: 290,
                                      height: 290,
                                      position: 'absolute',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      opacity: iconOpacity, // Fade-in animation
                                      transform: [
                                        {
                                          translateY: iconTranslateY, // Slide up from bottom
                                        },
                                      ],
                                      shadowColor: currentTheme.colors.iconGlow,
                                      shadowOffset: { width: 0, height: 0 },
                                      shadowOpacity: 0.3, // Static glow opacity
                                      shadowRadius: 25,
                                      elevation: 10,
                                    }}
                                  >
                                    <Image
                                      source={require("../../assets/maps-arrow2.png")}
                                      style={{
                                        width: 127.5,
                                        height: 127.5,
                                      }}
                                      resizeMode="contain"
                                    />
                                  </Animated.View>
                                </View>
                              );
                            })()}
                          </Animated.View>
                        </Pressable>
                      </View>

                      {/* Plus Button (Lottie) - Bottom Left */}
                      <Pressable
                        onPress={async () => {
                          // Play animation when pressed (iOS only - Android uses static icon)
                          if (Platform.OS === "ios") {
                            bottomPlusButtonLottieRef.current?.play();
                            // Add 0.3s delay to haptic feedback (2 vibrations) - iOS only
                            setTimeout(async () => {
                              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                              // Second vibration after short delay
                              setTimeout(async () => {
                                await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                              }, 50);
                            }, 300);
                            // Add 0.5s delay before navigating to custom route screen (iOS only - needed for Lottie animation)
                            setTimeout(() => {
                              (navigation as any).navigate("ManualAddStop");
                              // Reset animation after navigation
                              setTimeout(() => {
                                bottomPlusButtonLottieRef.current?.reset();
                                bottomPlusButtonLottieRef.current?.pause();
                              }, 200);
                            }, 500);
                          } else {
                            // Android: Navigate immediately (no delay needed for static image)
                            await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                            (navigation as any).navigate("ManualAddStop");
                          }
                        }}
                        style={{
                          position: 'absolute',
                          bottom: -33.75,
                          left: 24.375,
                          width: 51,
                          height: 51,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                        accessibilityLabel="Create custom route"
                        accessibilityRole="button"
                      >
                        {/* Android: Use static icon since Lottie colorFilters don't work reliably */}
                        {/* iOS: Use Lottie with colorFilters */}
                        {Platform.OS === "android" ? (
                          <Image
                            source={require("../../assets/plus.png")}
                            style={{
                              width: 32.88065625, // 25% smaller: 43.840875 * 0.75 = 32.88065625
                              height: 32.88065625, // 25% smaller: 43.840875 * 0.75 = 32.88065625
                              tintColor: "#7A7F8A",
                            }}
                            resizeMode="contain"
                          />
                        ) : (
                          <AppLottie
                            ref={bottomPlusButtonLottieRef}
                            source={require("../../assets/lotties/plus.json")}
                            size={33.72375}
                            loop={false}
                            autoPlay={false}
                            progress={0}
                            colorFilters={[
                              { keypath: "**", color: "#7A7F8A" }
                            ]}
                          />
                        )}
                      </Pressable>

                      {/* Camera Button - Bottom Right */}
                      <Pressable
                        onPress={async () => {
                          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          handleTakePhoto();
                        }}
                        style={{
                          position: 'absolute',
                          bottom: -33.75,
                          right: 27.375,
                          width: 51,
                          height: 51,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                        accessibilityLabel="Take photo"
                        accessibilityRole="button"
                      >
                        <Ionicons name="camera" size={33.72375} color="#7A7F8A" />
                      </Pressable>
                    </View>
                  </Animated.View>
                </View>
              </View>

              {/* Active Route Card - Removed to prevent brief appearance during navigation */}
            </View>
          )}

          {/* Loading Overlay */}
          <LoadingOverlay visible={isProcessing} />

          {/* Toast Notification */}
          {toastVisible && (
            <Animated.View
              style={{
                position: "absolute",
                top: 60,
                left: 20,
                right: 20,
                opacity: toastOpacity,
              }}
              className="bg-[#6B9BD4] rounded-md px-4 py-3 flex-row items-center shadow-lg"
            >
              <Ionicons name="checkmark-circle" size={20} color="#0F1112" />
              <Text className="text-[#0F1112] text-sm font-bold ml-2">
                {toastMessage || (currentRoute ? "Route cleared" : `Debug mode ${debugEnabled ? "enabled" : "disabled"}`)}
              </Text>
            </Animated.View>
          )}

          {/* Debug Strip - Only in DEV mode when showDebugUI() is true */}
          {showDebugUI() && <DebugStrip />}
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
                      backgroundColor: storeAddressInput.trim() ? "#6B9BD4" : "rgba(107, 155, 212, 0.3)",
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

        {/* Notification Prompt Modal */}
        <Modal
          visible={showNotificationPrompt}
          transparent={true}
          animationType="fade"
          onRequestClose={handleDismissNotificationPrompt}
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
              onPress={handleDismissNotificationPrompt}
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
              {/* Icon */}
              <View
                style={{
                  backgroundColor: "#6B9BD4",
                  width: 64,
                  height: 64,
                  borderRadius: 32,
                  alignItems: "center",
                  justifyContent: "center",
                  alignSelf: "center",
                  marginBottom: 20,
                }}
              >
                <Ionicons name="notifications-outline" size={32} color="#0F1112" />
              </View>

              {/* Title */}
              <Text
                style={{
                  color: "#FFFFFF",
                  fontSize: 22,
                  fontWeight: "700",
                  textAlign: "center",
                  marginBottom: 12,
                }}
              >
                Enable Alerts
              </Text>

              {/* Description */}
              <Text
                style={{
                  color: "#9CA3AF",
                  fontSize: 15,
                  lineHeight: 22,
                  textAlign: "center",
                  marginBottom: 24,
                }}
              >
                Enable notifications and proximity alerts to get customer notes when close to your stops.
              </Text>

              {/* Notifications Toggle */}
              <View
                style={{
                  backgroundColor: "rgba(255, 255, 255, 0.05)",
                  borderRadius: 12,
                  padding: 16,
                  marginBottom: 12,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <View style={{ flex: 1, marginRight: 12 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 4 }}>
                      <Ionicons name="notifications-outline" size={20} color="#6B9BD4" style={{ marginRight: 8 }} />
                      <Text
                        style={{
                          color: "#FFFFFF",
                          fontSize: 16,
                          fontWeight: "700",
                        }}
                      >
                        Notifications
                      </Text>
                    </View>
                    <Text
                      style={{
                        color: "#9CA3AF",
                        fontSize: 13,
                        lineHeight: 18,
                        marginLeft: 28,
                      }}
                    >
                      Receive general alerts like delivery updates and app reminders
                    </Text>
                    {notificationsEnabled && !notificationPromptPermissionStatus.notifications.granted && (
                      <Pressable
                        onPress={async () => {
                          await openDeviceSettings();
                        }}
                        style={{ marginTop: 8, marginLeft: 28, flexDirection: "row", alignItems: "center" }}
                        className="active:opacity-70"
                      >
                        <Ionicons name="information-circle" size={14} color="#F59E0B" style={{ marginRight: 6 }} />
                        <Text
                          style={{
                            color: "#F59E0B",
                            fontSize: 12,
                          }}
                        >
                          Tap to enable in Settings
                        </Text>
                      </Pressable>
                    )}
                  </View>
                  <Switch
                    value={notificationsEnabled}
                    onValueChange={handleNotificationPromptToggle}
                    trackColor={{ false: "#374151", true: "#6B9BD4" }}
                    thumbColor="#FFFFFF"
                    ios_backgroundColor="#374151"
                  />
                </View>
              </View>

              {/* Proximity Alerts Toggle */}
              <View
                style={{
                  backgroundColor: "rgba(255, 255, 255, 0.05)",
                  borderRadius: 12,
                  padding: 16,
                  marginBottom: 24,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <View style={{ flex: 1, marginRight: 12 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 4 }}>
                      <Ionicons name="location-outline" size={20} color="#6B9BD4" style={{ marginRight: 8 }} />
                      <Text
                        style={{
                          color: "#FFFFFF",
                          fontSize: 16,
                          fontWeight: "700",
                        }}
                      >
                        Proximity Alerts
                      </Text>
                    </View>
                    <Text
                      style={{
                        color: "#9CA3AF",
                        fontSize: 13,
                        lineHeight: 18,
                        marginLeft: 28,
                      }}
                    >
                      Get notified when you approach delivery stops within 60 meters
                    </Text>
                    {proximityAlertsEnabled && !notificationPromptPermissionStatus.location.hasAlways && (
                      <Pressable
                        onPress={() => setShowAlwaysLocationPrompt(true)}
                        style={{ marginTop: 8, marginLeft: 28, flexDirection: "row", alignItems: "center" }}
                        className="active:opacity-70"
                      >
                        <Ionicons name="information-circle" size={14} color="#F59E0B" style={{ marginRight: 6 }} />
                        <Text
                          style={{
                            color: "#F59E0B",
                            fontSize: 12,
                          }}
                        >
                          Requires Always Location permission
                        </Text>
                      </Pressable>
                    )}
                  </View>
                  <Switch
                    value={proximityAlertsEnabled}
                    onValueChange={handleProximityPromptToggle}
                    trackColor={{ false: "#374151", true: "#6B9BD4" }}
                    thumbColor="#FFFFFF"
                    ios_backgroundColor="#374151"
                  />
                </View>
              </View>

              {/* Dismiss Button */}
              <Pressable
                onPress={handleDismissNotificationPrompt}
                style={{
                  paddingVertical: 12,
                  alignItems: "center",
                }}
                className="active:opacity-60"
              >
                <Text
                  style={{
                    color: "#9CA3AF",
                    fontSize: 15,
                    fontWeight: "600",
                  }}
                >
                  Done
                </Text>
              </Pressable>
            </View>
          </View>
        </Modal>

        {/* Always Location Prompt Modal */}
        <AlwaysLocationPrompt
          visible={showAlwaysLocationPrompt}
          onDismiss={() => setShowAlwaysLocationPrompt(false)}
        />

        <ProPaywallModal
          visible={showPaywall}
          onClose={() => setShowPaywall(false)}
        />
      </View>
    </View>
  );
}

/**
 * QA:
 * - Delete app from device, install new TestFlight (buildNumber should show 17).
 * - Launch app:
 *   - If "Proximity" toggle ON and background not granted -> proximity banner shows.
 *   - If toggle OFF -> no proximity banner.
 *   - Tapping "Open Settings" goes to app settings.
 * - After granting "While Using", reopen app, try enabling proximity again:
 *   - App requests Background permission.
 *   - If iOS still shows only "While Using", open Settings and confirm "Always" appears.
 * - Banners sit below header, not overlapping the top-right buttons.
 */

        {/* --- Delivery Instructions Modal Example (style adjustment) --- */}
        {/* 
        If you render your Delivery Instructions popover/bottom sheet here, adjust its style as follows:
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            // Change this:
            // bottom: 0,
            // To this for iOS only:
            bottom: Platform.OS === "ios" ? 16 : 0,
            // Or, if using paddingBottom: insets.bottom:
            // paddingBottom: Platform.OS === "ios" ? insets.bottom + 16 : insets.bottom,
            ...
          }}
        >
          ...modal content...
        </View>
        */}