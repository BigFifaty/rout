import React from "react";
import { View, StyleSheet, Image } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import OnboardingScreen from "./OnboardingScreen";
import { ONBOARDING_SCREENS } from "./onboarding-config";
import vaultScreenImage from "../../../assets/vaultscreen.png";

interface VaultScreenProps {
  isActive?: boolean;
}

export default function VaultScreen({ isActive }: VaultScreenProps) {
  const screenData = ONBOARDING_SCREENS[4];

  return (
    <OnboardingScreen screenData={screenData} isActive={isActive}>
      <View style={styles.container}>
        <Image
          source={vaultScreenImage}
          style={styles.vaultImage}
          resizeMode="contain"
        />
      </View>
    </OnboardingScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    alignItems: "center",
  },
  vaultIcon: {
    width: 160,
    height: 160,
    borderRadius: 20,
    backgroundColor: "rgba(24,27,31,0.96)",
    borderWidth: 2,
    borderColor: "rgba(107, 155, 212, 0.3)",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 32,
  },
  cardsContainer: {
    width: 280,
    gap: 12,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(24,27,31,0.96)",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  cardText: {
    flex: 1,
    marginLeft: 12,
  },
  cardLine: {
    height: 6,
    backgroundColor: "rgba(156, 163, 175, 0.3)",
    borderRadius: 3,
    marginBottom: 6,
    width: "100%",
  },
  cardLineShort: {
    width: "70%",
  },
  vaultImage: {
    width: 540,
    height: 420,
    marginBottom: 32,
    borderRadius: 16,
  },
});
