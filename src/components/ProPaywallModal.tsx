import React, { useRef, useEffect } from "react";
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
} from "react-native";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useSettingsStore } from "../state/settings-store";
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
  const { setProUser } = useSettingsStore();
  
  // Animation values
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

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
    // TODO: Implement actual purchase flow
    // For now, just enable Pro mode
    setProUser(true);
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onClose();
  };

  const handleRestore = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    // TODO: Implement restore purchases flow
    Alert.alert("Restore Purchases", "Restore functionality coming soon.");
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
              <View style={styles.iconContainer}>
                <View style={styles.iconInner}>
                  <Ionicons name="star" size={36} color="#6B9BD4" />
                </View>
              </View>
              <Text style={styles.title}>Unlock ROUT Pro</Text>
              <Text style={styles.subtitle}>
                Get unlimited access to all features
              </Text>
            </View>

            {/* Features List */}
            <View style={styles.featuresContainer}>
              {proFeatures.map((feature, index) => (
                <View key={index}>
                  <View style={styles.featureItem}>
                    <View style={styles.featureIconContainer}>
                      <Ionicons
                        name="checkmark-circle"
                        size={22}
                        color="#6B9BD4"
                      />
                    </View>
                    <Text style={styles.featureText}>{feature}</Text>
                  </View>
                  {index < proFeatures.length - 1 && (
                    <View style={styles.featureDivider} />
                  )}
                </View>
              ))}
            </View>

            {/* Action Buttons */}
            <View style={styles.actionsContainer}>
              <Pressable
                onPress={handleUpgrade}
                style={styles.upgradeButton}
              >
                <Text style={styles.upgradeButtonText}>Upgrade to Pro</Text>
              </Pressable>

              <Pressable
                onPress={handleRestore}
                style={styles.restoreButton}
              >
                <Text style={styles.restoreButtonText}>Restore Purchases</Text>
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
    marginBottom: 32,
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
  upgradeButton: {
    backgroundColor: "#6B9BD4",
    borderRadius: 16,
    paddingVertical: 18,
    paddingHorizontal: 24,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#6B9BD4",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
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
});

