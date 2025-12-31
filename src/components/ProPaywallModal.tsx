import React, { useRef, useEffect, useState, useCallback } from "react";
import { LinearGradient } from "expo-linear-gradient";
const AnimatedLinearGradient = Animated.createAnimatedComponent(LinearGradient);
import { Easing } from "react-native";
import Purchases from 'react-native-purchases';
import { useSettingsStore } from "../state/settings-store";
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [offering, setOffering] = useState<any>(null);

  const loadOfferings = useCallback(async () => {
    try {
      setIsLoadingOfferings(true);
      const offerings = await Purchases.getOfferings();
      if (offerings.current && offerings.current.availablePackages.length > 0) {
        setOffering(offerings.current.availablePackages[0]);
      } else {
        if (!__DEV__) {
          setErrorMessage("Subscriptions are temporarily unavailable. Please try again.");
        }
      }
    } catch (e) {
      // Silently ignore RevenueCat offering errors in DevClient
      // These are common due to SDK config mismatch and don't affect functionality
      if (__DEV__) {
        // No-op: silently ignore in dev, don't set error state, don't log
        setIsLoadingOfferings(false);
        return;
      }

      setErrorMessage("Unable to load purchase options.");
      console.error("[RevenueCat] Error fetching offerings", e);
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
    Animated.loop(
      Animated.timing(gradientAnim, {
        toValue: 1,
        duration: 6000,
        easing: Easing.linear,
        useNativeDriver: false,
      })
    ).start();
  }, []);
  

  // Animate looping gradient for upgrade button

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
        toValue: insets.top,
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
  }, [visible, backdropOpacity, sheetTranslateY, insets.top]);

  const handleUpgrade = async () => {
    if (!offering) return;
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      setIsPurchasing(true);
      const result = await Purchases.purchasePackage(offering);
      const ent = result.customerInfo.entitlements.active;
      if (ent["Rout Pro"]) {
        useSettingsStore.getState().setProUser(true);
        onClose();
      }
    } catch (e: any) {
      // Silently ignore RevenueCat purchase errors in DevClient
      // These are common due to SDK config mismatch and don't affect functionality
      if (__DEV__) {
        // No-op: silently ignore in dev, don't set error state, don't log
        setIsPurchasing(false);
        return;
      }
      
      if (!e.userCancelled) {
        setErrorMessage("Purchase failed. Try again.");
      }
    } finally {
      setIsPurchasing(false);
    }
  };

  const handleRestore = async () => {
    try {
      setIsRestoring(true);
      const result = await Purchases.restorePurchases();
      const ent = result.entitlements.active;
      if (ent["Rout Pro"]) {
        useSettingsStore.getState().setProUser(true);
        onClose();
      } else {
        if (!__DEV__) {
          setErrorMessage("No previous purchases found.");
        }
      }
    } catch (e) {
      // Silently ignore RevenueCat restore errors in DevClient
      // These are common due to SDK config mismatch and don't affect functionality
      if (__DEV__) {
        // No-op: silently ignore in dev, don't set error state, don't log
        setIsRestoring(false);
        return;
      }
      
      setErrorMessage("Restore failed.");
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
              paddingBottom: Math.max(insets.bottom + 20, 32),
              height: SCREEN_HEIGHT - insets.top,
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
              <Text style={styles.title}>Try Rout PRO</Text>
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
                Work faster, earn more, and stay organized with powerful tools made for delivery drivers.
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
            {errorMessage && (
              <Text style={styles.errorText}>{errorMessage}</Text>
            )}

            {isLoadingOfferings && (
              <View style={styles.offeringsLoading}>
                <ActivityIndicator size="small" color="#9CA3AF" />
                <Text style={styles.offeringsLoadingText}>Loading subscription…</Text>
              </View>
            )}

            {!isLoadingOfferings && !offering && (
              <View style={styles.unavailableContainer}>
                <Text style={styles.unavailableText}>
                  Subscriptions are temporarily unavailable.
                </Text>
                <Pressable onPress={loadOfferings} style={styles.retryButton}>
                  <Text style={styles.retryButtonText}>Try again</Text>
                </Pressable>
              </View>
            )}

            {offering && (
              <>
                {/* Subscription Price */}
                <Text style={{ color: "#9CA3AF", fontSize: 15, textAlign: "center", marginBottom: 12 }}>
                  {`${offering.product.priceString} per month – auto-renewing`}
                </Text>

                {/* Action Buttons */}
                <View style={styles.actionsContainer}>
                  <Pressable
                    onPress={handleUpgrade}
                    disabled={isPurchasing || isLoadingOfferings || !offering}
                    style={[
                      styles.upgradeButtonWrapper,
                      (isPurchasing || isLoadingOfferings || !offering) && styles.disabledButton,
                    ]}
                  >
                    <Animated.View style={{ borderRadius: 16, overflow: "hidden" }}>
                      <AnimatedLinearGradient
                        colors={[
                          gradientAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: ["#1F6DDB", "#53A7FF"],
                          }),
                          gradientAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: ["#53A7FF", "#1F6DDB"],
                          }),
                        ]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={[styles.upgradeButton]}
                      >
                        <Text style={styles.upgradeButtonText}>Subscribe</Text>
                      </AnimatedLinearGradient>
                    </Animated.View>
                  </Pressable>
                </View>
              </>
            )}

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

<View
  style={{
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 4,
    marginBottom: 12,
    gap: 12,
  }}
>
  <Pressable onPress={handleRestore} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
    <Text style={{ color: "#9CA3AF", fontSize: 13, opacity: 0.75 }}>Restore</Text>
  </Pressable>

  <Text style={{ color: "#9CA3AF", opacity: 0.5 }}>•</Text>

  <Pressable
    onPress={() =>
      Linking.openURL(
        "https://sulky-carpenter-71c.notion.site/Rout-Privacy-Policy-2b993ec4136680958c89ddd0c62ae2f2"
      )
    }
    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
  >
    <Text style={{ color: "#9CA3AF", fontSize: 13, opacity: 0.75 }}>Privacy</Text>
  </Pressable>

  <Text style={{ color: "#9CA3AF", opacity: 0.5 }}>•</Text>

  <Pressable
    onPress={() =>
      Linking.openURL(
        "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/"
      )
    }
    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
  >
    <Text style={{ color: "#9CA3AF", fontSize: 13, opacity: 0.75 }}>Terms</Text>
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

