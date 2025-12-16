import React from "react";
import { View, Image, StyleSheet } from "react-native";
import OnboardingScreen from "./OnboardingScreen";
import { ONBOARDING_SCREENS } from "./onboarding-config";

interface WelcomeScreenProps {
  isActive?: boolean;
}

export default function WelcomeScreen({ isActive }: WelcomeScreenProps) {
  const screenData = ONBOARDING_SCREENS[0];

  return (
    <OnboardingScreen screenData={screenData} isActive={isActive}>
      <View style={styles.logoContainer}>
        <Image
          source={require("../../../assets/rout-logo-blue-png.png")}
          style={styles.logo}
          resizeMode="contain"
        />
      </View>
    </OnboardingScreen>
  );
}

const styles = StyleSheet.create({
  logoContainer: {
    width: 200,
    height: 200,
    justifyContent: "center",
    alignItems: "center",
  },
  logo: {
    width: 280,
    height: 280,
  },
});
