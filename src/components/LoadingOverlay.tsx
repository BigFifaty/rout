import React, { useEffect, useState, useRef } from "react";
import { View, Text, StyleSheet, ActivityIndicator, Modal, Animated, Easing } from "react-native";
import { BlurView } from "expo-blur";

interface LoadingOverlayProps {
  visible: boolean;
}

export default function LoadingOverlay({ visible }: LoadingOverlayProps) {
  const [dotCount, setDotCount] = useState(0);
  
  // Animation values
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const textTranslateX = useRef(new Animated.Value(-8)).current; // Start 8px to the left

  useEffect(() => {
    if (!visible) {
      setDotCount(0);
      // Reset animations when hidden
      overlayOpacity.setValue(0);
      textOpacity.setValue(0);
      textTranslateX.setValue(-8);
      return;
    }

    // Fade in overlay immediately
    Animated.timing(overlayOpacity, {
      toValue: 1,
      duration: 300,
      easing: Easing.out(Easing.exp),
      useNativeDriver: true,
    }).start();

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

    const interval = setInterval(() => {
      setDotCount((prev) => {
        if (prev >= 3) {
          return 0; // Reset to 0 so first dot appears again
        }
        return prev + 1;
      });
    }, 500); // Change dots every 500ms

    return () => {
      clearInterval(interval);
      clearTimeout(textDelayTimeout);
    };
  }, [visible]);

  const dots = ".".repeat(dotCount);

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
          <View style={styles.spinnerContainer}>
            <ActivityIndicator
              size="large"
              color="#6B9BD4"
            />
          </View>
          <Animated.View
            style={[
              styles.textContainer,
              {
                opacity: textOpacity,
                transform: [{ translateX: textTranslateX }],
              }
            ]}
          >
            <View style={styles.textWrapper}>
              <Text style={styles.text}>
                Building your route
              </Text>
              <View style={styles.dotsContainer}>
                <Text style={styles.dots}>
                  {dots}
                </Text>
              </View>
            </View>
          </Animated.View>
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
  spinnerContainer: {
    marginBottom: 12,
    transform: [{ scale: 0.6 }], // Scale down 40% (60% of original size)
  },
  textContainer: {
    alignItems: "center",
    justifyContent: "center",
  },
  textWrapper: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  text: {
    color: "#9CA3AF",
    fontSize: 18,
    fontWeight: "600",
  },
  dotsContainer: {
    position: "absolute",
    left: "50%",
    marginLeft: 90, // Approximate half-width of "Building your route" text
  },
  dots: {
    color: "#9CA3AF",
    fontSize: 18,
    fontWeight: "600",
  },
});
