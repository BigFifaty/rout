import React, { useEffect, useRef } from "react";
import { View, Text, StyleSheet, Modal, Animated, Easing } from "react-native";
import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";
import AppLottie from "./ui/app-lottie";
import { useSettingsStore, isProActive, HERO_THEMES } from "../state/settings-store";

interface LoadingOverlayProps {
  visible: boolean;
}

export default function LoadingOverlay({ visible }: LoadingOverlayProps) {
  // Animation values
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const textTranslateX = useRef(new Animated.Value(-8)).current; // Start 8px to the left
  const scanningOpacity = useRef(new Animated.Value(0)).current;
  const scanningScale = useRef(new Animated.Value(0.85)).current; // Start at 85% scale (-15%)

  useEffect(() => {
    if (!visible) {
      // Reset animations when hidden
      overlayOpacity.setValue(0);
      textOpacity.setValue(0);
      textTranslateX.setValue(-8);
      scanningOpacity.setValue(0);
      scanningScale.setValue(0.85);
      return;
    }

    // Haptic feedback on entry
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    // Fade in overlay immediately
    Animated.timing(overlayOpacity, {
      toValue: 1,
      duration: 300,
      easing: Easing.out(Easing.exp),
      useNativeDriver: true,
    }).start();

    // Animate scanning.json lottie: fade in and scale up from 85% to 100%
    Animated.parallel([
      Animated.timing(scanningOpacity, {
        toValue: 1,
        duration: 500,
        easing: Easing.out(Easing.exp),
        useNativeDriver: true,
      }),
      Animated.timing(scanningScale, {
        toValue: 1,
        duration: 500,
        easing: Easing.out(Easing.exp),
        useNativeDriver: true,
      }),
    ]).start();

    // Delay text animation by 0.2 seconds (200ms)
    const textDelayTimeout = setTimeout(() => {
      Animated.parallel([
        Animated.timing(textOpacity, {
          toValue: 1,
          duration: 700,
          easing: Easing.out(Easing.exp),
          useNativeDriver: true,
        }),
        Animated.timing(textTranslateX, {
          toValue: 0,
          duration: 1750,
          easing: Easing.out(Easing.exp),
          useNativeDriver: true,
        }),
      ]).start();
    }, 200);

    return () => {
      clearTimeout(textDelayTimeout);
    };
  }, [visible]);

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="none"
      statusBarTranslucent={true}
    >
      <Animated.View style={[styles.overlay, { opacity: overlayOpacity }]} pointerEvents="none">
        <BlurView
          intensity={80}
          tint="dark"
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.darkOverlay} />
        <View style={styles.content}>
          <View style={styles.centeredColumn}>
            <View style={styles.spinnerContainer}>
              {/* Background scanning.json lottie */}
              <Animated.View 
                style={[
                  styles.backgroundLottie,
                  {
                    opacity: scanningOpacity,
                    transform: [{ scale: scanningScale }],
                    zIndex: 1,
                  }
                ]}
              >
                <View style={{ opacity: 0.6 }}>
                  <AppLottie
                    source={require("../../assets/lotties/scanning.json")}
                    size={300}
                    loop={true}
                    autoPlay={true}
                  />
                </View>
              </Animated.View>
              {/* Foreground loading-scan.json lottie - on top */}
              <View style={{ opacity: 1.0, zIndex: 2, position: "relative" }}>
                <AppLottie
                  source={require("../../assets/lotties/loading-scan.json")}
                  size={300}
                  loop={true}
                  autoPlay={true}
                />
              </View>
            </View>
            <Animated.View
              style={[
                styles.textContainer,
                {
                  opacity: textOpacity,
                  transform: [{ translateX: textTranslateX }, { translateY: -10 }],
                }
              ]}
            >
              <Text style={styles.text}>
                Building your route
              </Text>
            </Animated.View>
          </View>
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 1000,
  },
  darkOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0, 0, 0, 0.525)", // 25% more transparent: 0.7 * 0.75 = 0.525
  },
  content: {
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
  },
  centeredColumn: {
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
  },
  spinnerContainer: {
    marginBottom: 12, // Explicit gap between lottie and text
    transform: [{ scale: 0.6 }], // Scale down 40% (60% of original size)
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
  },
  backgroundLottie: {
    position: "absolute",
    width: 300,
    height: 300,
    alignItems: "center",
    justifyContent: "center",
  },
  textContainer: {
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    color: "#9CA3AF",
    fontSize: 18,
    fontWeight: "600",
  },
});
