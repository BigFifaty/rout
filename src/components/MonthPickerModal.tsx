import React, { useState, useEffect, useRef } from "react";
import {
  Modal,
  View,
  Text,
  Pressable,
  StyleSheet,
  Platform,
  ScrollView,
  Animated,
  Dimensions,
} from "react-native";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useDeliveryStore } from "../state/delivery-store";
import { useSettingsStore, isProActive } from "../state/settings-store";
import { canExportMonth } from "../utils/pro-gating";
import ProPaywallModal from "./ProPaywallModal";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

interface MonthPickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectMonth: (year: number, month: number) => void;
}

interface MonthOption {
  label: string;
  year: number;
  month: number;
}

export default function MonthPickerModal({
  visible,
  onClose,
  onSelectMonth,
}: MonthPickerModalProps) {
  const insets = useSafeAreaInsets();
  const [availableMonths, setAvailableMonths] = useState<MonthOption[]>([]);
  const [showCustomPicker, setShowCustomPicker] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const isPro = isProActive(); // TESTFLIGHT OVERRIDE: Use global Pro check
  
  // Animation values
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  // Get all months that have mileage data
  useEffect(() => {
    if (!visible) return;

    const deliveryStore = useDeliveryStore.getState();
    const routes = deliveryStore.routeHistory;

    // Extract unique months from routes
    const monthSet = new Set<string>();
    routes.forEach((route) => {
      const date = new Date(route.completedAt || route.createdAt);
      const year = date.getFullYear();
      const month = date.getMonth() + 1; // 1-12
      monthSet.add(`${year}-${month}`);
    });

    // Convert to MonthOption array
    const months: MonthOption[] = Array.from(monthSet)
      .map((key) => {
        const [year, month] = key.split("-").map(Number);
        return { label: formatMonthLabel(year, month), year, month };
      })
      .sort((a, b) => {
        // Sort by year, then month (newest first)
        if (a.year !== b.year) return b.year - a.year;
        return b.month - a.month;
      });

    // Add "This Month" and "Last Month" options
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;

    const thisMonth: MonthOption = {
      label: "This Month",
      year: currentYear,
      month: currentMonth,
    };

    let lastMonthYear = currentYear;
    let lastMonth = currentMonth - 1;
    if (lastMonth < 1) {
      lastMonth = 12;
      lastMonthYear = currentYear - 1;
    }

    const lastMonthOption: MonthOption = {
      label: "Last Month",
      year: lastMonthYear,
      month: lastMonth,
    };

    // Combine options
    const allOptions: MonthOption[] = [thisMonth, lastMonthOption];
    
    // Add other months if they're not already included
    months.forEach((month) => {
      const isThisMonth = month.year === currentYear && month.month === currentMonth;
      const isLastMonth = month.year === lastMonthYear && month.month === lastMonth;
      if (!isThisMonth && !isLastMonth) {
        allOptions.push(month);
      }
    });

    setAvailableMonths(allOptions);
  }, [visible]);

  // Animate backdrop and sheet
  useEffect(() => {
    if (visible) {
      // Reset values
      backdropOpacity.setValue(0);
      sheetTranslateY.setValue(SCREEN_HEIGHT);
      
      // Animate backdrop fade in (150ms)
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }).start();
      
      // Animate sheet slide up
      Animated.spring(sheetTranslateY, {
        toValue: 0,
        useNativeDriver: true,
        tension: 65,
        friction: 11,
      }).start();
    } else {
      // Animate out
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: SCREEN_HEIGHT,
          duration: 250,
          useNativeDriver: true,
        }),
      ]).start(() => {
        // Reset after animation completes
        backdropOpacity.setValue(0);
        sheetTranslateY.setValue(SCREEN_HEIGHT);
      });
    }
  }, [visible, backdropOpacity, sheetTranslateY]);

  const formatMonthLabel = (year: number, month: number): string => {
    const monthNames = [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ];
    return `${monthNames[month - 1]} ${year}`;
  };

  const handleSelectMonth = (year: number, month: number) => {
    // Check if user can export this month
    const { canExport, reason } = canExportMonth(year, month);
    
    if (!canExport) {
      // Show paywall instead
      setShowPaywall(true);
      return;
    }

    // Allow export
    onSelectMonth(year, month);
    onClose();
  };

  const handleCustomMonth = () => {
    setShowCustomPicker(true);
  };

  const renderCustomMonthPicker = () => {
    const currentYear = new Date().getFullYear();
    const years = Array.from({ length: 5 }, (_, i) => currentYear - i);
    const months = Array.from({ length: 12 }, (_, i) => i + 1);
    const monthNames = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ];

    return (
      <View style={styles.customPickerContainer}>
        <View style={styles.customPickerHeader}>
          <Pressable
            onPress={() => setShowCustomPicker(false)}
            style={styles.backButton}
          >
            <Ionicons name="chevron-back" size={24} color="#6B9BD4" />
            <Text style={styles.backButtonText}>Back</Text>
          </Pressable>
        </View>
        <ScrollView style={styles.customPickerScroll}>
          {years.map((year) => (
            <View key={year} style={styles.yearSection}>
              <Text style={styles.yearLabel}>{year}</Text>
              <View style={styles.monthsGrid}>
                {months.map((month) => (
                  <Pressable
                    key={`${year}-${month}`}
                    onPress={() => handleSelectMonth(year, month)}
                    style={styles.monthButton}
                  >
                    <Text style={styles.monthButtonText}>
                      {monthNames[month - 1]}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent={true}
    >
      <View style={styles.modalContainer} pointerEvents="box-none">
        {/* Backdrop - fades in, covers entire screen */}
        <Animated.View
          style={[
            styles.backdrop,
            {
              opacity: backdropOpacity,
            },
          ]}
          pointerEvents="auto"
        >
          {Platform.OS === "ios" ? (
            <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />
          ) : null}
          <View style={styles.backdropOverlay} />
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            pointerEvents="auto"
          />
        </Animated.View>

        {/* Bottom Sheet - slides up from bottom */}
        <Animated.View
          style={[
            styles.sheetContainer,
            {
              transform: [{ translateY: sheetTranslateY }],
              paddingBottom: Math.max(insets.bottom, 20),
              maxHeight: SCREEN_HEIGHT * 0.5, // 50% of screen height
            },
          ]}
          pointerEvents="auto"
        >
            {showCustomPicker ? (
              renderCustomMonthPicker()
            ) : (
              <>
                <View style={styles.header}>
                  <Text style={styles.title}>Select Month</Text>
                  <Pressable onPress={onClose} style={styles.closeButton}>
                    <Ionicons name="close" size={24} color="#9CA3AF" />
                  </Pressable>
                </View>

                <ScrollView style={styles.optionsList}>
                  {availableMonths.map((option, index) => (
                    <Pressable
                      key={`${option.year}-${option.month}`}
                      onPress={() => handleSelectMonth(option.year, option.month)}
                      style={[
                        styles.optionItem,
                        index === availableMonths.length - 1 && styles.lastOption,
                      ]}
                    >
                      <Text style={styles.optionText}>{option.label}</Text>
                      <Ionicons name="chevron-forward" size={20} color="#9CA3AF" />
                    </Pressable>
                  ))}

                  <Pressable
                    onPress={handleCustomMonth}
                    style={[styles.optionItem, styles.customOption]}
                  >
                    <Text style={styles.customOptionText}>Custom Month…</Text>
                    <Ionicons name="chevron-forward" size={20} color="#6B9BD4" />
                  </Pressable>
                </ScrollView>
              </>
            )}
        </Animated.View>

        {/* Paywall Modal */}
        <ProPaywallModal
          visible={showPaywall}
          onClose={() => setShowPaywall(false)}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalContainer: {
    flex: 1,
  },
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: "100%",
    height: "100%",
  },
  backdropOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
  },
  sheetContainer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    width: "100%",
    backgroundColor: "#1A1B1D",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(107, 155, 212, 0.2)",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.1)",
  },
  title: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "700",
  },
  closeButton: {
    padding: 4,
  },
  optionsList: {
    maxHeight: SCREEN_HEIGHT * 0.4, // Limit scrollable area
  },
  optionItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
  },
  lastOption: {
    borderBottomWidth: 0,
  },
  optionText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "500",
  },
  customOption: {
    borderTopWidth: 1,
    borderTopColor: "rgba(107, 155, 212, 0.2)",
    marginTop: 8,
  },
  customOptionText: {
    color: "#6B9BD4",
    fontSize: 16,
    fontWeight: "600",
  },
  customPickerContainer: {
    maxHeight: SCREEN_HEIGHT * 0.4, // Limit height
  },
  customPickerHeader: {
    flexDirection: "row",
    alignItems: "center",
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.1)",
  },
  backButton: {
    flexDirection: "row",
    alignItems: "center",
  },
  backButtonText: {
    color: "#6B9BD4",
    fontSize: 16,
    fontWeight: "600",
    marginLeft: 4,
  },
  customPickerScroll: {
    padding: 20,
    maxHeight: SCREEN_HEIGHT * 0.35, // Limit scrollable area
  },
  yearSection: {
    marginBottom: 24,
  },
  yearLabel: {
    color: "#9CA3AF",
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 12,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  monthsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  monthButton: {
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    minWidth: 80,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  monthButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "500",
  },
});

