import React, { useEffect, useRef } from "react";
import { View, StyleSheet, Animated } from "react-native";
import AppLottie from "./app-lottie";

interface SuccessCheckmarkProps {
  visible: boolean;
  size?: number;
}

export default function SuccessCheckmark({ visible, size = 80 }: SuccessCheckmarkProps) {
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      opacity.setValue(0);
      return;
    }

    // Fade in immediately
    Animated.timing(opacity, {
      toValue: 1,
      duration: 200,
      useNativeDriver: true,
    }).start();

    // Fade out after 1 second
    const fadeOutTimeout = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
    }, 1000);

    return () => {
      clearTimeout(fadeOutTimeout);
    };
  }, [visible, opacity]);

  if (!visible) {
    return null;
  }

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity,
        },
      ]}
      pointerEvents="none"
    >
      <AppLottie
        source={require("../../../assets/lotties/checkmark.json")}
        size={size}
        loop={false}
        autoPlay={true}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    top: "50%",
    left: "50%",
    transform: [{ translateX: -40 }, { translateY: -40 }], // Center the checkmark (assuming 80px default size)
    zIndex: 9999,
    alignItems: "center",
    justifyContent: "center",
  },
});

