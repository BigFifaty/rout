import React, { useEffect, useRef } from "react";
import { View, Animated, Image, Dimensions } from "react-native";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const GRID_CELL_SIZE = 26;

interface SplashScreenProps {
  onFinish: () => void;
}

export default function SplashScreen({ onFinish }: SplashScreenProps) {
  // Animation values
  const logoOpacity = useRef(new Animated.Value(0.6)).current;
  const logoScale = useRef(new Animated.Value(0.98)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const gridPanAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Grid animation (right-to-left, same as Home)
    const gridAnimation = Animated.loop(
      Animated.timing(gridPanAnim, {
        toValue: -GRID_CELL_SIZE,
        duration: 15750, // Same as Home grid
        useNativeDriver: true,
        isInteraction: false,
      })
    );
    gridAnimation.start();

    // Logo pulse animation (opacity + scale synced) - slower 1.6s cycle
    const pulseAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(logoOpacity, {
          toValue: 1.0,
          duration: 800, // 1.6s total cycle (800ms up + 800ms down)
          useNativeDriver: true,
        }),
        Animated.timing(logoOpacity, {
          toValue: 0.6,
          duration: 800,
          useNativeDriver: true,
        }),
      ])
    );

    const scaleAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(logoScale, {
          toValue: 1.02,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(logoScale, {
          toValue: 0.98,
          duration: 800,
          useNativeDriver: true,
        }),
      ])
    );

    pulseAnimation.start();
    scaleAnimation.start();

    // After 3s, fade out and finish
    const timer = setTimeout(() => {
      Animated.timing(screenOpacity, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }).start(() => {
        onFinish();
      });
    }, 3000); // Extended to 3 seconds

    return () => {
      clearTimeout(timer);
      gridAnimation.stop();
      pulseAnimation.stop();
      scaleAnimation.stop();
    };
  }, []);

  return (
    <Animated.View
      className="flex-1 bg-[#0F1112] items-center justify-center"
      style={{ opacity: screenOpacity }}
    >
      {/* Dark Grid Background (same as Home) */}
      <Animated.View
        style={{
          position: "absolute",
          top: 0,
          left: -GRID_CELL_SIZE,
          right: 0,
          bottom: 0,
          opacity: 0.08,
          transform: [{ translateX: gridPanAnim }],
        }}
        pointerEvents="none"
      >
        {/* Vertical lines */}
        {Array.from({ length: Math.ceil(SCREEN_WIDTH / GRID_CELL_SIZE) + 2 }).map(
          (_, i) => (
            <View
              key={`v-${i}`}
              style={{
                position: "absolute",
                left: i * GRID_CELL_SIZE,
                top: 0,
                bottom: 0,
                width: 1,
                backgroundColor: "#6B9BD4",
              }}
            />
          )
        )}
        {/* Horizontal lines */}
        {Array.from({ length: 50 }).map((_, i) => (
          <View
            key={`h-${i}`}
            style={{
              position: "absolute",
              top: i * GRID_CELL_SIZE,
              left: 0,
              right: 0,
              height: 1,
              backgroundColor: "#6B9BD4",
            }}
          />
        ))}
      </Animated.View>

      {/* Rout Logo with pulse animation - 25% smaller (70pt instead of 280pt) */}
      <Animated.Image
        source={require("../../assets/image-1761734622.png")}
        style={{
          width: 70,
          height: 70,
          opacity: logoOpacity,
          transform: [{ scale: logoScale }],
        }}
        resizeMode="contain"
      />
    </Animated.View>
  );
}
