import React from "react";
import { View, StyleSheet, ViewStyle } from "react-native";
import LottieView, { LottieViewProps } from "lottie-react-native";

interface AppLottieProps {
  source: string | { uri: string } | any; // Lottie source (require() or URI)
  size?: number; // Size in pixels (width and height)
  loop?: boolean; // Whether to loop the animation
  autoPlay?: boolean; // Whether to auto-play the animation
  style?: ViewStyle; // Additional style overrides
  colorFilters?: Array<{ keypath: string; color: string }>; // Color filters for Lottie
  progress?: number; // Initial progress (0-1) to show specific frame
}

const AppLottie = React.forwardRef<LottieView, AppLottieProps>(({
  source,
  size = 200,
  loop = true,
  autoPlay = true,
  style,
  colorFilters,
  progress,
}, ref) => {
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
      />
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
});

