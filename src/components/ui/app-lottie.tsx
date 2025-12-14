import React from "react";
import { View, StyleSheet, ViewStyle, Platform } from "react-native";
import LottieView, { LottieViewProps } from "lottie-react-native";

interface AppLottieProps {
  source: string | { uri: string } | any; // Lottie source (require() or URI)
  size?: number; // Size in pixels (width and height)
  loop?: boolean; // Whether to loop the animation
  autoPlay?: boolean; // Whether to auto-play the animation
  style?: ViewStyle; // Additional style overrides
  colorFilters?: Array<{ keypath: string; color: string }>; // Color filters for Lottie
  progress?: number; // Initial progress (0-1) to show specific frame
  renderMode?: "AUTOMATIC" | "HARDWARE" | "SOFTWARE"; // Render mode for Android color filter support
}

const AppLottie = React.forwardRef<LottieView, AppLottieProps>(({
  source,
  size = 200,
  loop = true,
  autoPlay = true,
  style,
  colorFilters,
  progress,
  renderMode,
}, ref) => {
  // On Android, use SOFTWARE render mode when colorFilters are present to ensure they work correctly
  const effectiveRenderMode = Platform.OS === "android" && colorFilters && colorFilters.length > 0
    ? (renderMode || "SOFTWARE")
    : renderMode;

  // Extract color from colorFilters for Android overlay workaround
  const androidTintColor = Platform.OS === "android" && colorFilters && colorFilters.length > 0
    ? colorFilters[0].color
    : null;

  return (
    <View style={[styles.container, { width: size, height: size }, style]}>
      <LottieView
        ref={ref}
        source={source}
        autoPlay={autoPlay}
        loop={loop}
        style={styles.lottie}
        colorFilters={colorFilters}
        progress={progress !== undefined ? progress : undefined}
        renderMode={effectiveRenderMode}
      />
      {/* Android workaround: Since colorFilters don't work, use a colored overlay */}
      {/* This creates a gray tint by overlaying the target color over the black Lottie */}
      {Platform.OS === "android" && androidTintColor && (
        <View
          style={[
            StyleSheet.absoluteFill,
            styles.androidTintOverlay,
            { backgroundColor: androidTintColor },
          ]}
          pointerEvents="none"
        />
      )}
    </View>
  );
});

AppLottie.displayName = "AppLottie";

export default AppLottie;

const styles = StyleSheet.create({
  container: {
    justifyContent: "center",
    alignItems: "center",
  },
  lottie: {
    width: "100%",
    height: "100%",
  },
  androidTintOverlay: {
    // Use opacity to blend gray color over black Lottie
    // This creates the gray appearance by partially covering the black with gray
    opacity: 0.5,
  },
});

