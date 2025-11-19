import React, { useEffect, useState, useRef } from "react";
import { View, Text, StyleSheet, Modal, Animated, Easing } from "react-native";
import { BlurView } from "expo-blur";
import Svg, { Circle } from "react-native-svg";

// Create animated Circle component
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface LoadingOverlayProps {
  visible: boolean;
}

export default function LoadingOverlay({ visible }: LoadingOverlayProps) {
  const [dotCount, setDotCount] = useState(0);
  
  // Animation values
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const textTranslateX = useRef(new Animated.Value(-8)).current; // Start 8px to the left
  const clockwipeProgress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      setDotCount(0);
      // Reset animations when hidden
      overlayOpacity.setValue(0);
      textOpacity.setValue(0);
      textTranslateX.setValue(-8);
      clockwipeProgress.setValue(0);
      return;
    }

    // Fade in overlay immediately
    Animated.timing(overlayOpacity, {
      toValue: 1,
      duration: 300,
      easing: Easing.out(Easing.exp),
      useNativeDriver: true,
    }).start();

    // Start clockwipe animation (continuous loop)
    // Note: useNativeDriver: false for SVG strokeDashoffset animation
    const clockwipeAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(clockwipeProgress, {
          toValue: 1,
          duration: 2000,
          easing: Easing.linear,
          useNativeDriver: false, // SVG properties don't work with native driver
        }),
        Animated.timing(clockwipeProgress, {
          toValue: 0,
          duration: 0,
          useNativeDriver: false,
        }),
      ])
    );
    clockwipeAnimation.start();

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
      clockwipeAnimation.stop();
      clearInterval(interval);
      clearTimeout(textDelayTimeout);
    };
  }, [visible]);

  const dots = ".".repeat(dotCount);

  // Calculate circle parameters for clockwipe
  const CIRCLE_SIZE = 60;
  const CIRCLE_RADIUS = CIRCLE_SIZE / 2 - 4; // Account for stroke width
  const CIRCUMFERENCE = 2 * Math.PI * CIRCLE_RADIUS;
  
  // Animated strokeDashoffset for clockwipe effect
  const strokeDashoffset = clockwipeProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [CIRCUMFERENCE, 0],
  });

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
            <Svg width={CIRCLE_SIZE} height={CIRCLE_SIZE} viewBox={`0 0 ${CIRCLE_SIZE} ${CIRCLE_SIZE}`}>
              {/* Background circle (subtle) */}
              <Circle
                cx={CIRCLE_SIZE / 2}
                cy={CIRCLE_SIZE / 2}
                r={CIRCLE_RADIUS}
                stroke="#6B9BD4"
                strokeWidth={4}
                fill="none"
                opacity={0.2}
              />
              {/* Animated clockwipe circle */}
              <AnimatedCircle
                cx={CIRCLE_SIZE / 2}
                cy={CIRCLE_SIZE / 2}
                r={CIRCLE_RADIUS}
                stroke="#6B9BD4"
                strokeWidth={4}
                fill="none"
                strokeDasharray={CIRCUMFERENCE}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                transform={`rotate(-90 ${CIRCLE_SIZE / 2} ${CIRCLE_SIZE / 2})`}
              />
            </Svg>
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
