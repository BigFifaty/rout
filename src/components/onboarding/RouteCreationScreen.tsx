import React from "react";
import { View, StyleSheet, Image } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import OnboardingScreen from "./OnboardingScreen";
import { ONBOARDING_SCREENS } from "./onboarding-config";
import routeButtons from "../../../assets/route-buttons.png";

interface RouteCreationScreenProps {
  isActive?: boolean;
}

export default function RouteCreationScreen({ isActive }: RouteCreationScreenProps) {
  const screenData = ONBOARDING_SCREENS[2];

  return (
    <OnboardingScreen screenData={screenData} isActive={isActive}>
      <View style={styles.container}>
        <Image
          source={routeButtons}
          style={styles.routeButtonsImage}
          resizeMode="contain"
        />
      </View>
    </OnboardingScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    paddingHorizontal: 40,
  },
  cameraIcon: {
    width: 120,
    height: 120,
    borderRadius: 16,
    backgroundColor: "rgba(24,27,31,0.96)",
    borderWidth: 1,
    borderColor: "rgba(107, 155, 212, 0.3)",
    justifyContent: "center",
    alignItems: "center",
  },
  arrowContainer: {
    marginHorizontal: 24,
    justifyContent: "center",
    alignItems: "center",
  },
  routeIcon: {
    width: 120,
    height: 120,
    borderRadius: 16,
    backgroundColor: "rgba(24,27,31,0.96)",
    borderWidth: 1,
    borderColor: "rgba(107, 155, 212, 0.3)",
    justifyContent: "center",
    alignItems: "center",
  },
  routeButtonsImage: {
    width: 308,
    height: 154,
  },
});
