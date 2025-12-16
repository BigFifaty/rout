import React from "react";
import { View, StyleSheet, Image } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import OnboardingScreen from "./OnboardingScreen";
import { ONBOARDING_SCREENS } from "./onboarding-config";
import ordersScreenImage from "../../../assets/orders-screen.png";

interface OrdersScreenProps {
  isActive?: boolean;
}

export default function OrdersScreen({ isActive }: OrdersScreenProps) {
  const screenData = ONBOARDING_SCREENS[3];

  return (
    <OnboardingScreen screenData={screenData} isActive={isActive}>
      <View style={styles.container}>
        <Image
          source={ordersScreenImage}
          style={styles.ordersImage}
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
  listContainer: {
    width: 280,
    backgroundColor: "rgba(24,27,31,0.96)",
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    marginBottom: 24,
  },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },
  listItemDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#6B9BD4",
    marginRight: 12,
  },
  listItemContent: {
    flex: 1,
  },
  listItemLine: {
    height: 8,
    backgroundColor: "rgba(156, 163, 175, 0.4)",
    borderRadius: 4,
    marginBottom: 6,
    width: "100%",
  },
  listItemLineShort: {
    width: "60%",
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "rgba(107, 155, 212, 0.15)",
    justifyContent: "center",
    alignItems: "center",
  },
  ordersImage: {
    width: 520,
    height: 400,
    marginBottom: 24,
    borderRadius: 16,
  },
});
