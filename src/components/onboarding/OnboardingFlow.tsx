import React, { useState, useRef, useEffect } from "react";
import { View, Text, StyleSheet, Pressable, Animated } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import PagerView from "react-native-pager-view";
import { ONBOARDING_SCREENS } from "./onboarding-config";
import WelcomeScreen from "./WelcomeScreen";
import HeroButtonScreen from "./HeroButtonScreen";
import RouteCreationScreen from "./RouteCreationScreen";
import OrdersScreen from "./OrdersScreen";
import VaultScreen from "./VaultScreen";
import * as Haptics from "expo-haptics";

interface OnboardingFlowProps {
  onComplete: () => void;
}

const SCREENS = [
  WelcomeScreen,
  HeroButtonScreen,
  RouteCreationScreen,
  OrdersScreen,
  VaultScreen,
];

export default function OnboardingFlow({ onComplete }: OnboardingFlowProps) {
  const [currentPage, setCurrentPage] = useState(0);
  const pagerRef = useRef<PagerView>(null);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const buttonScale = useRef(new Animated.Value(1)).current;
  const finalCtaAnim = useRef(new Animated.Value(0)).current;

  const isLastPage = currentPage === ONBOARDING_SCREENS.length - 1;

  useEffect(() => {
    // Fade in animation on mount
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    }).start();
  }, []);

  useEffect(() => {
    if (currentPage === ONBOARDING_SCREENS.length - 1) {
      finalCtaAnim.setValue(0);
      Animated.sequence([
        Animated.timing(finalCtaAnim, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.timing(finalCtaAnim, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [currentPage]);

  const handlePageChange = (event: any) => {
    const page = event.nativeEvent.position;
    setCurrentPage(page);
  };

  const handleNext = () => {
    if (isLastPage) {
      // Complete onboarding
      handleComplete();
    } else {
      // Go to next page
      const nextPage = currentPage + 1;
      pagerRef.current?.setPage(nextPage);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  };

  const handleComplete = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Animated.timing(fadeAnim, {
      toValue: 0,
      duration: 200,
      useNativeDriver: true,
    }).start(() => {
      onComplete();
    });
  };

  const handleButtonPressIn = () => {
    Animated.spring(buttonScale, {
      toValue: 0.95,
      useNativeDriver: true,
      tension: 300,
      friction: 10,
    }).start();
  };

  const handleButtonPressOut = () => {
    Animated.spring(buttonScale, {
      toValue: 1,
      useNativeDriver: true,
      tension: 300,
      friction: 10,
    }).start();
  };

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity: fadeAnim,
        },
      ]}
    >
      <SafeAreaView style={styles.safeArea}>
        {/* Skip button (top right) */}
        <View style={styles.skipContainer}>
          {!isLastPage && (
            <Pressable
              onPress={handleComplete}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.skipText}>Skip</Text>
            </Pressable>
          )}
        </View>

        {/* PagerView with screens */}
        <PagerView
          ref={pagerRef}
          style={styles.pager}
          initialPage={0}
          onPageSelected={handlePageChange}
        >
          {SCREENS.map((ScreenComponent, index) => (
            <View key={index} style={styles.page}>
              <ScreenComponent isActive={currentPage === index} />
            </View>
          ))}
        </PagerView>

        {/* Page indicators */}
        <View style={styles.indicatorsContainer}>
          {ONBOARDING_SCREENS.map((_, index) => (
            <View
              key={index}
              style={[
                styles.indicator,
                index === currentPage && styles.indicatorActive,
              ]}
            />
          ))}
        </View>

        {/* Next/Get Started button */}
        <View style={styles.buttonContainer}>
          <Animated.View
            style={{
              opacity: 1,
              transform: [
                { scale: buttonScale },
                {
                  scale: finalCtaAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1, 1.04],
                  }),
                },
              ],
            }}
          >
            <Pressable
              onPress={handleNext}
              onPressIn={handleButtonPressIn}
              onPressOut={handleButtonPressOut}
              style={styles.button}
            >
              <Text style={styles.buttonText}>
                {isLastPage ? "Get Started" : "Next"}
              </Text>
            </Pressable>
          </Animated.View>
        </View>
      </SafeAreaView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0F1112",
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 99999,
    elevation: 99999,
  },
  safeArea: {
    flex: 1,
  },
  skipContainer: {
    position: "absolute",
    top: 0,
    right: 0,
    paddingTop: 16,
    paddingRight: 24,
    zIndex: 1000,
  },
  skipText: {
    color: "#9CA3AF",
    fontSize: 16,
    fontWeight: "500",
  },
  pager: {
    flex: 1,
  },
  page: {
    flex: 1,
  },
  indicatorsContainer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 24,
    gap: 8,
  },
  indicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(156, 163, 175, 0.3)",
  },
  indicatorActive: {
    backgroundColor: "#6B9BD4",
    width: 24,
  },
  buttonContainer: {
    paddingHorizontal: 32,
    paddingBottom: 32,
  },
  button: {
    backgroundColor: "#6B9BD4",
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
  },
});
