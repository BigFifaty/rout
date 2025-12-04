import React, { useRef, useEffect, useState, useCallback } from "react";
import { LinearGradient } from "expo-linear-gradient";
import { Easing } from "react-native";
import {
  Modal,
  View,
  Text,
  Pressable,
  StyleSheet,
  Platform,
  ScrollView,
  Animated,
  Dimensions,
  Alert,
  ActivityIndicator,
  Linking,
  Image,
} from "react-native";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import {
  getOfferings,
  hasActiveProEntitlement,
  purchaseMonthly,
  restorePurchases,
} from "../lib/revenuecat";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

interface ProPaywallModalProps {
  visible: boolean;
  onClose: () => void;
}

export default function ProPaywallModal({
  visible,
  onClose,
}: ProPaywallModalProps) {
  const insets = useSafeAreaInsets();
  const [isPurchasing, setIsPurchasing] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isLoadingOfferings, setIsLoadingOfferings] = useState(false);
  const [offeringsAvailable, setOfferingsAvailable] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  
  const loadOfferings = useCallback(async () => {
    setIsLoadingOfferings(true);
    try {
      const offerings = await getOfferings();
      setOfferingsAvailable(Boolean(offerings));
    } catch (error) {
      console.error("[Paywall] Failed to load offerings:", error);
      setOfferingsAvailable(false);
    } finally {
      setIsLoadingOfferings(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      setErrorMessage(null);
      loadOfferings();
    }
  }, [visible, loadOfferings]);

  // Animation values
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  const gradientAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loopAnimation = Animated.timing(gradientAnim, {
      toValue: 1,
      duration: 6000,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    Animated.loop(loopAnimation).start();
  }, []);

  // Animate backdrop and sheet
  useEffect(() => {
    if (visible) {
      // Reset values
      backdropOpacity.setValue(0);
      sheetTranslateY.setValue(SCREEN_HEIGHT);
      
      // Animate backdrop fade in (150ms)
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }).start();
      
      // Animate sheet slide up
      Animated.spring(sheetTranslateY, {
        toValue: 0,
        useNativeDriver: true,
        tension: 65,
        friction: 11,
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
      ]).start(() => {
        // Reset after animation completes
        backdropOpacity.setValue(0);
        sheetTranslateY.setValue(SCREEN_HEIGHT);
      });
    }
  }, [visible, backdropOpacity, sheetTranslateY]);

  const handleUpgrade = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    if (isPurchasing || isRestoring) {
      return;
    }

    if (!offeringsAvailable && !isLoadingOfferings) {
      Alert.alert(
        "Unavailable",
        "We couldn't load purchase options. Please try again shortly."
      );
      return;
    }

    setIsPurchasing(true);
    setErrorMessage(null);

    try {
      const customerInfo = await purchaseMonthly();

      if (!customerInfo) {
        return; // user cancelled or offering missing
      }

      if (hasActiveProEntitlement(customerInfo)) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert("Welcome to ROUT Pro", "You're all set!", [
          { text: "Awesome", onPress: onClose },
        ]);
      } else {
        Alert.alert(
          "Purchase Complete",
          "We processed your purchase but couldn't verify ROUT Pro yet. Please try again or contact support."
        );
      }
    } catch (error: any) {
      const message =
        error?.message ||
        "We couldn't complete the purchase. Please double-check your App Store account and try again.";
      setErrorMessage(message);
      Alert.alert("Purchase Failed", message);
    } finally {
      setIsPurchasing(false);
    }
  };

  const handleRestore = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    if (isPurchasing || isRestoring) {
      return;
    }

    setIsRestoring(true);
    setErrorMessage(null);

    try {
      const customerInfo = await restorePurchases();

      if (customerInfo && hasActiveProEntitlement(customerInfo)) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert("Purchases Restored", "Your Pro access is active!", [
          { text: "Great", onPress: onClose },
        ]);
      } else {
        Alert.alert(
          "No Purchases Found",
          "We couldn't find an active subscription for this App Store account."
        );
      }
    } catch (error: any) {
      const message =
        error?.message ||
        "We couldn't restore purchases right now. Please try again later.";
      setErrorMessage(message);
      Alert.alert("Restore Failed", message);
    } finally {
      setIsRestoring(false);
    }
  };

  const proFeatures = [
    "Unlimited routes",
    "Unlimited Vault locations",
    "Unlimited OCR scans",
    "Unlimited screenshot imports",
    "Export mileage for any month",
    "Custom date ranges",
    "Advanced routing upgrades (future)",
    "Extended statistics (unlock all Stats)",
  ];

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent={true}
    >
      <View style={styles.modalContainer} pointerEvents="box-none">
        {/* Backdrop - fades in, covers entire screen */}
        <Animated.View
          style={[
            styles.backdrop,
            {
              opacity: backdropOpacity,
            },
          ]}
          pointerEvents="auto"
        >
          {Platform.OS === "ios" ? (
            <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />
          ) : null}
          <View style={styles.backdropOverlay} />
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            pointerEvents="auto"
          />
        </Animated.View>

        {/* Bottom Sheet - slides up from bottom */}
        <Animated.View
          style={[
            styles.sheetContainer,
            {
              transform: [{ translateY: sheetTranslateY }],
              paddingBottom: Math.max(insets.bottom, 20),
              maxHeight: SCREEN_HEIGHT * 0.7,
            },
          ]}
          pointerEvents="auto"
        >
          <ScrollView
            style={styles.scrollContent}
            contentContainerStyle={styles.scrollContentContainer}
            showsVerticalScrollIndicator={false}
          >
            {/* Header */}
            <View style={styles.header}>
              <Pressable onPress={onClose} style={styles.closeButton}>
                <Ionicons name="close" size={22} color="#9CA3AF" />
              </Pressable>
            </View>

            {/* Icon & Title Section */}
            <View style={styles.headerContent}>
              <Image
                source={require("../../assets/R-no-border-1080.png")}
                style={{ width: 64, height: 64, marginBottom: 20 }}
                resizeMode="contain"
              />
              <Text style={styles.title}>Unlock ROUT Pro</Text>
              <Text style={styles.subtitle}>
                Get unlimited access to all features
              </Text>
              <Text
                style={{
                  color: "#9CA3AF",
                  fontSize: 15,
                  textAlign: "center",
                  marginTop: 12,
                  marginBottom: 10,
                  lineHeight: 20,
                }}
              >
                Save time, earn more, and make every shift smoother. ROUT Pro unlocks the full power of routing, mileage, vault, and stats — built for real delivery drivers.
              </Text>
            </View>

            {/* Premium Feature Grid */}
            <View
              style={{
                backgroundColor: "rgba(255,255,255,0.03)",
                borderRadius: 16,
                paddingVertical: 18,
                paddingHorizontal: 14,
                marginBottom: 32,
                borderWidth: 1,
                borderColor: "rgba(107,155,212,0.1)",
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                }}
              >
                {[
                  { label: "Unlimited routes", icon: "navigate-circle" },
                  { label: "Vault locations", icon: "folder" },
                  { label: "OCR scans", icon: "scan" },
                  { label: "Screenshot imports", icon: "image" },
                  { label: "Mileage exports", icon: "car" },
                  { label: "Custom date ranges", icon: "calendar" },
                  { label: "Routing upgrades (future)", icon: "git-branch" },
                  { label: "Extended statistics", icon: "stats-chart" },
                ].map((item, index) => (
                  <View
                    key={index}
                    style={{
                      width: "48%",
                      flexDirection: "row",
                      alignItems: "center",
                      marginBottom: 16,
                    }}
                  >
                    <Ionicons
                      name={item.icon as any}
                      size={20}
                      color="#6B9BD4"
                      style={{ marginRight: 10 }}
                    />
                    <Text
                      style={{
                        color: "#FFFFFF",
                        fontSize: 15,
                        fontWeight: "500",
                        flexShrink: 1,
                        letterSpacing: -0.2,
                      }}
                    >
                      {item.label}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            {/* Offerings status */}
            {isLoadingOfferings && (
              <View style={styles.offeringsLoading}>
                <ActivityIndicator size="small" color="#9CA3AF" />
                <Text style={styles.offeringsLoadingText}>Loading purchase options…</Text>
              </View>
            )}

            {errorMessage && (
              <Text style={styles.errorText}>{errorMessage}</Text>
            )}

            {!offeringsAvailable && !isLoadingOfferings && (
              <View style={styles.unavailableContainer}>
                <Text style={styles.unavailableText}>
                  In-app purchases are currently unavailable. Please check your internet connection
                  or try again in a moment.
                </Text>
                <Pressable onPress={loadOfferings} style={styles.retryButton}>
                  <Text style={styles.retryButtonText}>Try Again</Text>
                </Pressable>
              </View>
            )}

            {/* Subscription Price */}
            <Text
              style={{
                color: "#9CA3AF",
                fontSize: 15,
                textAlign: "center",
                marginBottom: 12,
              }}
            >
              $4.99 per month – auto-renewing
            </Text>
            {/* Action Buttons */}
            <View style={styles.actionsContainer}>
              <Pressable
                onPress={handleUpgrade}
                disabled={
                  isPurchasing ||
                  isRestoring ||
                  (!offeringsAvailable && !isLoadingOfferings)
                }
                style={[
                  styles.upgradeButtonWrapper,
                  (isPurchasing ||
                    isRestoring ||
                    (!offeringsAvailable && !isLoadingOfferings)) &&
                    styles.disabledButton,
                ]}
              >
                <Animated.View
                  style={{
                    borderRadius: 16,
                    overflow: "hidden",
                  }}
                >
                  <LinearGradient
                    colors={["#1F6DDB", "#53A7FF"]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.upgradeButton}
                  >
                    {isPurchasing ? (
                      <ActivityIndicator size="small" color="#0F1112" />
                    ) : (
                      <Text style={styles.upgradeButtonText}>Upgrade to Pro</Text>
                    )}
                  </LinearGradient>
                </Animated.View>
              </Pressable>

              <Pressable
                onPress={handleRestore}
                disabled={isPurchasing || isRestoring}
                style={[
                  styles.restoreButton,
                  (isPurchasing || isRestoring) && styles.disabledButton,
                ]}
              >
                {isRestoring ? (
                  <ActivityIndicator size="small" color="#6B9BD4" />
                ) : (
                  <Text style={styles.restoreButtonText}>Restore Purchases</Text>
                )}
              </Pressable>
            </View>

            {/* Reassurance Footer */}
            <Text
              style={{
                color: "#9CA3AF",
                fontSize: 12,
                textAlign: "center",
                marginTop: 4,
                marginBottom: 12,
                opacity: 0.75,
              }}
            >
              Secure billing through Apple • Cancel anytime
            </Text>

            {/* Legal links */}
            <View style={styles.linksContainer}>
              <Pressable
                onPress={() =>
                  Linking.openURL(
                    "https://sulky-carpenter-71c.notion.site/Rout-Privacy-Policy-2b993ec4136680958c89ddd0c62ae2f2"
                  )
                }
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={styles.linkText}>Privacy Policy</Text>
              </Pressable>
              <Text style={styles.linkSeparator}>•</Text>
              <Pressable
                onPress={() =>
                  Linking.openURL(
                    "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/"
                  )
                }
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={styles.linkText}>Terms of Use</Text>
              </Pressable>
            </View>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalContainer: {
    flex: 1,
  },
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: "100%",
    height: "100%",
  },
  backdropOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
  },
  sheetContainer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    width: "100%",
    backgroundColor: "#1A1B1D",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(107, 155, 212, 0.15)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 16,
  },
  scrollContent: {
    flex: 1,
  },
  scrollContentContainer: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 8,
  },
  header: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    marginBottom: 8,
    paddingTop: 8,
  },
  headerContent: {
    alignItems: "center",
    marginBottom: 16,
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "rgba(107, 155, 212, 0.15)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
    shadowColor: "#6B9BD4",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  iconInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(107, 155, 212, 0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    color: "#FFFFFF",
    fontSize: 32,
    fontWeight: "700",
    marginBottom: 10,
    textAlign: "center",
    letterSpacing: -0.5,
  },
  subtitle: {
    color: "#9CA3AF",
    fontSize: 17,
    textAlign: "center",
    lineHeight: 22,
  },
  closeButton: {
    padding: 8,
    borderRadius: 20,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
  },
  featuresContainer: {
    backgroundColor: "rgba(255, 255, 255, 0.03)",
    borderRadius: 16,
    paddingVertical: 8,
    paddingHorizontal: 4,
    marginBottom: 32,
    borderWidth: 1,
    borderColor: "rgba(107, 155, 212, 0.1)",
  },
  featureItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  featureIconContainer: {
    width: 28,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  featureText: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "500",
    flex: 1,
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  featureDivider: {
    height: 1,
    backgroundColor: "rgba(107, 155, 212, 0.1)",
    marginLeft: 42,
    marginRight: 12,
  },
  actionsContainer: {
    gap: 14,
    marginBottom: 8,
  },
  upgradeButtonWrapper: {
    borderRadius: 16,
  },
  upgradeButton: {
    borderRadius: 16,
    paddingVertical: 18,
    paddingHorizontal: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  upgradeButtonText: {
    color: "#0F1112",
    fontSize: 19,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  restoreButton: {
    backgroundColor: "transparent",
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 24,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "rgba(107, 155, 212, 0.4)",
  },
  restoreButtonText: {
    color: "#6B9BD4",
    fontSize: 16,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  offeringsLoading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
    paddingHorizontal: 8,
  },
  offeringsLoadingText: {
    color: "#9CA3AF",
    fontSize: 13,
    marginLeft: 8,
  },
  errorText: {
    color: "#F87171",
    textAlign: "center",
    marginBottom: 12,
    fontSize: 13,
  },
  unavailableContainer: {
    backgroundColor: "rgba(248, 113, 113, 0.08)",
    borderColor: "rgba(248, 113, 113, 0.3)",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  unavailableText: {
    color: "#FCA5A5",
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
  },
  retryButton: {
    marginTop: 10,
    alignSelf: "center",
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(248, 113, 113, 0.6)",
  },
  retryButtonText: {
    color: "#FCA5A5",
    fontSize: 12,
    fontWeight: "600",
  },
  disabledButton: {
    opacity: 0.6,
  },
  linksContainer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 12,
    marginBottom: 4,
  },
  linkText: {
    color: "#9CA3AF",
    fontSize: 12,
    opacity: 0.7,
  },
  linkSeparator: {
    color: "#9CA3AF",
    fontSize: 12,
    opacity: 0.5,
    marginHorizontal: 8,
  },
});

