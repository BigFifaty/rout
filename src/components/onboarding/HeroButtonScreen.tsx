import React from "react";
import { View, StyleSheet, Image } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import OnboardingScreen from "./OnboardingScreen";
import { ONBOARDING_SCREENS } from "./onboarding-config";
import heroButtonGlow from "../../../assets/hero-button-glow.png";

interface HeroButtonScreenProps {
  isActive?: boolean;
}

export default function HeroButtonScreen({ isActive }: HeroButtonScreenProps) {
  const screenData = ONBOARDING_SCREENS[1];

  return (
    <OnboardingScreen screenData={screenData} isActive={isActive}>
      <View style={styles.buttonContainer}>
        <Image
          source={heroButtonGlow}
          style={styles.heroImage}
          resizeMode="contain"
        />
      </View>
    </OnboardingScreen>
  );
}

const styles = StyleSheet.create({
  buttonContainer: {
    width: 280,
    height: 280,
    justifyContent: "center",
    alignItems: "center",
  },
  heroButton: {
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: "rgba(24,27,31,0.96)",
    borderWidth: 2,
    borderColor: "#6B9BD4",
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
  },
  buttonInner: {
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: "rgba(107, 155, 212, 0.1)",
    justifyContent: "center",
    alignItems: "center",
  },
  buttonGlow: {
    position: "absolute",
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: "rgba(107, 155, 212, 0.05)",
  },
  heroImage: {
    width: 440,
    height: 440,
  },
});
