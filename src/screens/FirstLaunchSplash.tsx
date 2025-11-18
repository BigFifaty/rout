import React, { useEffect, useRef } from "react";
import { View, Image, StyleSheet, Animated } from "react-native";

export default function FirstLaunchSplash() {
  const scaleAnim = useRef(new Animated.Value(0.94)).current; // Start slightly smaller (reduced zoom by 60%)

  useEffect(() => {
    // Subtle zoom-in animation on entry
    Animated.timing(scaleAnim, {
      toValue: 1.0,
      duration: 1000, // Match the splash duration
      useNativeDriver: true,
    }).start();
  }, []);

  return (
    <View style={styles.container}>
      <Animated.View
        style={{
          transform: [{ scale: scaleAnim }],
        }}
      >
        <Image
          source={require("../../assets/rout-logo-blue-png.png")}
          style={styles.icon}
          resizeMode="contain"
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#0B0C0D", // 30% darker grey background
    alignItems: "center",
    justifyContent: "center",
    zIndex: 99999, // Very high zIndex to ensure it's on top of everything
    elevation: 99999, // Android elevation
  },
  icon: {
    width: 120,
    height: 120,
  },
});

