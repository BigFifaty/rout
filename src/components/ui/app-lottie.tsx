import React from "react";
import { View, StyleSheet, ViewStyle } from "react-native";
import LottieView from "lottie-react-native";

interface AppLottieProps {
  source: string | { uri: string } | any; // Lottie source (require() or URI)
  size?: number; // Size in pixels (width and height)
  loop?: boolean; // Whether to loop the animation
  autoPlay?: boolean; // Whether to auto-play the animation
  style?: ViewStyle; // Additional style overrides
  colorFilters?: Array<{ keypath: string; color: string }>; // Color filters for Lottie
}

export default function AppLottie({
  source,
  size = 200,
  loop = true,
  autoPlay = true,
  style,
  colorFilters,
}: AppLottieProps) {
  return (
    <View style={[styles.container, { width: size, height: size }, style]}>
      <LottieView
        source={source}
        autoPlay={autoPlay}
        loop={loop}
        style={styles.lottie}
        colorFilters={colorFilters}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: "center",
    alignItems: "center",
  },
  lottie: {
    width: "100%",
    height: "100%",
  },
});

