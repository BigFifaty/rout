import React from "react";
import { View, Text, StyleSheet, Dimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { OnboardingScreenData } from "./onboarding-config";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

interface OnboardingScreenProps {
  screenData: OnboardingScreenData;
  children?: React.ReactNode; // Allow custom content per screen
}

export default function OnboardingScreen({ screenData, children }: OnboardingScreenProps) {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        {/* Image placeholder area */}
        <View style={styles.imageContainer}>
          {children || (
            <View style={styles.placeholderBox}>
              <View style={styles.placeholderInner} />
            </View>
          )}
        </View>

        {/* Text content */}
        <View style={styles.textContainer}>
          <Text style={styles.headline}>{screenData.headline}</Text>
          <Text style={styles.description}>{screenData.description}</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0F1112",
    width: SCREEN_WIDTH,
  },
  content: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
    paddingTop: 60,
    paddingBottom: 120, // Space for page indicators and buttons
  },
  imageContainer: {
    width: "100%",
    height: SCREEN_HEIGHT * 0.4,
    marginBottom: 48,
    justifyContent: "center",
    alignItems: "center",
  },
  placeholderBox: {
    width: 280,
    height: 280,
    borderRadius: 20,
    backgroundColor: "rgba(24,27,31,0.96)",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  placeholderInner: {
    width: 200,
    height: 200,
    borderRadius: 12,
    backgroundColor: "rgba(107, 155, 212, 0.15)",
  },
  textContainer: {
    alignItems: "center",
    maxWidth: 320,
  },
  headline: {
    fontSize: 24,
    fontWeight: "600",
    color: "#FFFFFF",
    textAlign: "center",
    marginBottom: 16,
    lineHeight: 32,
  },
  description: {
    fontSize: 16,
    color: "#9CA3AF",
    textAlign: "center",
    lineHeight: 24,
  },
});
