import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  Alert,
  Platform,
  Modal,
  Animated,
  Dimensions,
} from "react-native";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useScheduleStore, ScheduleEntry } from "../state/schedule-store";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useSettingsStore } from "../state/settings-store";
import { rescheduleShiftReminders } from "../services/schedule-notifications";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

const DAYS_OF_WEEK = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

interface ScheduleConfirmationScreenProps {
  visible: boolean;
  onClose: () => void;
  parsedEntries: { dayOfWeek: number; startTime: string }[];
}

export default function ScheduleConfirmationScreen({
  visible,
  onClose,
  parsedEntries,
}: ScheduleConfirmationScreenProps) {
  const insets = useSafeAreaInsets();
  const scheduleStore = useScheduleStore();
  const { entries, addEntry, removeEntry, updateEntry, clearSchedule, notificationMinutesBefore } = scheduleStore;
  const settingsStore = useSettingsStore();
  const scheduleNotificationMinutesBefore = settingsStore.scheduleNotificationMinutesBefore || notificationMinutesBefore || 30;
  const [localEntries, setLocalEntries] = useState<ScheduleEntry[]>([]);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editingTime, setEditingTime] = useState<Date | null>(null);
  const [editingDay, setEditingDay] = useState<number | null>(null);
  const [showEditModal, setShowEditModal] = useState<string | null>(null);
  const [showAndroidTimePicker, setShowAndroidTimePicker] = useState(false);
  const [showDayDropdown, setShowDayDropdown] = useState(false);

  // Initialize local entries from parsed entries
  useEffect(() => {
    if (visible && parsedEntries.length > 0) {
      const newEntries: ScheduleEntry[] = parsedEntries.map((entry) => ({
        id: `temp-${Date.now()}-${Math.random()}`,
        dayOfWeek: entry.dayOfWeek,
        startTime: entry.startTime,
      }));
      setLocalEntries(newEntries);
    }
  }, [visible, parsedEntries]);

  // Animation values
  const backdropOpacity = React.useRef(new Animated.Value(0)).current;
  const sheetTranslateY = React.useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  // Animate backdrop and sheet
  React.useEffect(() => {
    if (visible) {
      backdropOpacity.setValue(0);
      sheetTranslateY.setValue(SCREEN_HEIGHT);

      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }).start();

      Animated.timing(sheetTranslateY, {
        toValue: 0,
        duration: 300,
        easing: (t) => 1 - Math.pow(1 - t, 3),
        useNativeDriver: true,
      }).start();
    } else {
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
      ]).start();
    }
  }, [visible]);

  const formatTime = (timeString: string): string => {
    const [hours, minutes] = timeString.split(":").map(Number);
    const date = new Date();
    date.setHours(hours, minutes, 0, 0);
    const ampm = hours >= 12 ? "PM" : "AM";
    const displayHours = hours % 12 || 12;
    return `${displayHours}:${minutes.toString().padStart(2, "0")} ${ampm}`;
  };

  const handleSave = async () => {
    try {
      if (localEntries.length === 0) {
        Alert.alert("No Entries", "Please add at least one schedule entry.");
        return;
      }

      // Validate all entries
      for (const entry of localEntries) {
        if (entry.dayOfWeek < 0 || entry.dayOfWeek > 6) {
          Alert.alert("Invalid Entry", "Please ensure all days are valid.");
          return;
        }
        if (!/^([0-1][0-9]|2[0-3]):[0-5][0-9]$/.test(entry.startTime)) {
          Alert.alert("Invalid Entry", "Please ensure all times are in valid format (HH:MM).");
          return;
        }
      }

      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      // Clear existing schedule entries (but keep image URI - it's already set in ScheduleScannerModal)
      // Only clear entries, not the image
      const currentEntries = [...scheduleStore.entries];
      currentEntries.forEach((entry) => {
        removeEntry(entry.id);
      });

      const savedEntries: ScheduleEntry[] = [];
      for (const entry of localEntries) {
        const savedEntry = {
          ...entry,
          id: `schedule-${Date.now()}-${Math.random()}`,
        };
        addEntry(savedEntry);
        savedEntries.push(savedEntry);
      }

      // Reschedule notifications after saving
      await rescheduleShiftReminders();

      // Close modal first, then show success alert
      onClose();
      
      // Small delay to ensure modal closes before showing alert
      setTimeout(() => {
        Alert.alert("Schedule Saved", "Your schedule has been saved and notifications have been set up.");
      }, 300);
    } catch (error) {
      console.error("[ScheduleConfirmation] Error saving schedule:", error);
      Alert.alert("Error", "Failed to save schedule. Please try again.");
    }
  };

  const handleAddEntry = () => {
    const newEntry: ScheduleEntry = {
      id: `temp-${Date.now()}-${Math.random()}`,
      dayOfWeek: 1, // Default to Monday
      startTime: "17:00", // Default to 5:00 PM
    };
    setLocalEntries([...localEntries, newEntry]);
  };

  const handleRemoveEntry = (id: string) => {
    setLocalEntries(localEntries.filter((entry) => entry.id !== id));
  };

  const handleEditEntry = (id: string) => {
    const entry = localEntries.find((e) => e.id === id);
    if (entry) {
      const [hours, minutes] = entry.startTime.split(":").map(Number);
      const date = new Date();
      date.setHours(hours, minutes, 0, 0);
      setEditingTime(date);
      setEditingDay(entry.dayOfWeek);
      setEditingEntryId(id);
      setShowEditModal(id);
    }
  };

  const handleSaveEdit = () => {
    if (editingEntryId && editingDay !== null && editingTime) {
      const hours = editingTime.getHours().toString().padStart(2, "0");
      const minutes = editingTime.getMinutes().toString().padStart(2, "0");
      const timeString = `${hours}:${minutes}`;
      
      setLocalEntries(
        localEntries.map((entry) =>
          entry.id === editingEntryId
            ? { ...entry, dayOfWeek: editingDay, startTime: timeString }
            : entry
        )
      );
      
      setShowEditModal(null);
      setEditingEntryId(null);
      setEditingTime(null);
      setEditingDay(null);
    }
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      {/* Backdrop */}
      <Animated.View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "#000",
          opacity: backdropOpacity.interpolate({
            inputRange: [0, 1],
            outputRange: [0, 0.5],
          }),
        }}
      >
        <Pressable style={{ flex: 1 }} onPress={onClose} />
      </Animated.View>

      {/* Sheet */}
      <Animated.View
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          maxHeight: SCREEN_HEIGHT * 0.9,
          transform: [{ translateY: sheetTranslateY }],
        }}
        pointerEvents="box-none"
      >
        <BlurView intensity={20} tint="dark" style={{ borderRadius: 24, overflow: "hidden" }}>
          <View
            style={{
              backgroundColor: "rgba(26, 29, 32, 0.95)",
              paddingTop: 20,
              paddingBottom: insets.bottom + 20,
              paddingHorizontal: 24,
            }}
          >
            {/* Header */}
            <View className="flex-row items-center justify-between mb-4">
              <Text className="text-white text-xl font-bold">Review Schedule</Text>
              <Pressable
                onPress={onClose}
                className="p-2 -mr-2 active:opacity-70"
              >
                <Ionicons name="close" size={24} color="#9CA3AF" />
              </Pressable>
            </View>

            <Text className="text-[#9CA3AF] text-sm mb-6">
              Review and edit your schedule entries before saving.
            </Text>

            {/* Entries List */}
            <ScrollView
              style={{ maxHeight: SCREEN_HEIGHT * 0.5 }}
              showsVerticalScrollIndicator={false}
            >
              {localEntries.length === 0 ? (
                <View className="items-center justify-center py-12">
                  <Ionicons name="calendar-outline" size={48} color="#9CA3AF" />
                  <Text className="text-[#9CA3AF] text-sm mt-4">No entries yet</Text>
                </View>
              ) : (
                <View style={{ gap: 12 }}>
                  {localEntries.map((entry) => (
                    <View
                      key={entry.id}
                      className="bg-white/5 rounded-2xl p-4 flex-row items-center justify-between"
                    >
                      <View className="flex-1">
                        {/* Day Display */}
                        <Text className="text-white text-base font-semibold mb-2">
                          {DAYS_OF_WEEK[entry.dayOfWeek]}
                        </Text>

                        {/* Time Display */}
                        <Text className="text-[#9CA3AF] text-sm">
                          {formatTime(entry.startTime)}
                        </Text>
                      </View>

                      {/* Action Buttons */}
                      <View className="flex-row items-center" style={{ gap: 8 }}>
                        {/* Edit Button */}
                        <Pressable
                          onPress={() => handleEditEntry(entry.id)}
                          className="p-2 active:opacity-70"
                        >
                          <Ionicons name="pencil-outline" size={20} color="#9CA3AF" />
                        </Pressable>

                        {/* Remove Button */}
                        <Pressable
                          onPress={() => handleRemoveEntry(entry.id)}
                          className="p-2 active:opacity-70"
                        >
                          <Ionicons name="trash-outline" size={20} color="#9CA3AF" />
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </ScrollView>

            {/* Add Entry Button */}
            <Pressable
              onPress={handleAddEntry}
              className="bg-white/10 rounded-2xl p-4 flex-row items-center justify-center mt-4 active:opacity-70"
            >
              <Ionicons name="add" size={20} color="#3B82F6" />
              <Text className="text-[#3B82F6] text-base font-semibold ml-2">
                Add Entry
              </Text>
            </Pressable>

            {/* Action Buttons */}
            <View className="flex-row mt-6" style={{ gap: 12 }}>
              <Pressable
                onPress={onClose}
                className="flex-1 bg-white/10 rounded-2xl p-4 items-center active:opacity-70"
              >
                <Text className="text-white text-base font-semibold">Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleSave}
                className="flex-1 bg-[#3B82F6] rounded-2xl p-4 items-center active:opacity-70"
              >
                <Text className="text-white text-base font-semibold">Save Schedule</Text>
              </Pressable>
            </View>

            {/* Edit Modal - Combined Day and Time Picker */}
            {showEditModal && editingEntryId && editingDay !== null && editingTime && (
              <Modal
                visible={true}
                transparent
                animationType="fade"
                onRequestClose={() => {
                  setShowEditModal(null);
                  setEditingEntryId(null);
                  setEditingTime(null);
                  setEditingDay(null);
                }}
              >
                <Pressable
                  style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", paddingHorizontal: 24 }}
                  onPress={() => {
                    setShowDayDropdown(false);
                    setShowEditModal(null);
                    setEditingEntryId(null);
                    setEditingTime(null);
                    setEditingDay(null);
                  }}
                >
                  <Pressable onPress={(e) => e.stopPropagation()}>
                    <View className="bg-[#1A1D20] rounded-2xl p-6">
                      <Text className="text-white text-lg font-bold mb-4">Edit Schedule Entry</Text>
                      
                      {/* Day Dropdown */}
                      <Text className="text-[#9CA3AF] text-sm font-semibold mb-3 uppercase tracking-wide">Day</Text>
                      <Pressable
                        onPress={() => setShowDayDropdown(!showDayDropdown)}
                        className="bg-white/5 rounded-xl p-4 mb-6 flex-row items-center justify-between active:opacity-70"
                      >
                        <Text className="text-white text-base">
                          {DAYS_OF_WEEK[editingDay]}
                        </Text>
                        <Ionicons 
                          name={showDayDropdown ? "chevron-up" : "chevron-down"} 
                          size={20} 
                          color="#9CA3AF" 
                        />
                      </Pressable>
                      
                      {/* Day Dropdown Options */}
                      {showDayDropdown && (
                        <View className="bg-white/5 rounded-xl mb-6" style={{ marginTop: -24, marginBottom: 24 }}>
                          {DAYS_OF_WEEK.map((day, index) => {
                            const isSelected = editingDay === index;
                            return (
                              <Pressable
                                key={index}
                                onPress={() => {
                                  setEditingDay(index);
                                  setShowDayDropdown(false);
                                }}
                                className={`p-3 ${index !== DAYS_OF_WEEK.length - 1 ? "border-b" : ""} active:opacity-70`}
                                style={{ borderBottomColor: "rgba(255, 255, 255, 0.1)" }}
                              >
                                <View className="flex-row items-center justify-between">
                                  <Text className={`text-base ${isSelected ? "text-[#3B82F6] font-semibold" : "text-white"}`}>
                                    {day}
                                  </Text>
                                  {isSelected && (
                                    <Ionicons name="checkmark" size={20} color="#3B82F6" />
                                  )}
                                </View>
                              </Pressable>
                            );
                          })}
                        </View>
                      )}

                      {/* Time Picker */}
                      <Text className="text-[#9CA3AF] text-sm font-semibold mb-3 uppercase tracking-wide">Time</Text>
                      {Platform.OS === "ios" ? (
                        <View className="bg-white/5 rounded-xl p-4 mb-6">
                          <DateTimePicker
                            value={editingTime}
                            mode="time"
                            is24Hour={false}
                            display="spinner"
                            onChange={(event, selectedTime) => {
                              if (selectedTime) {
                                setEditingTime(selectedTime);
                              }
                            }}
                            textColor="#FFFFFF"
                            style={{ backgroundColor: "transparent" }}
                          />
                        </View>
                      ) : (
                        <Pressable
                          onPress={() => {
                            // Android will show native picker
                          }}
                          className="bg-white/5 rounded-xl p-4 mb-6"
                        >
                          <Text className="text-white text-base">
                            {formatTime(`${editingTime.getHours().toString().padStart(2, "0")}:${editingTime.getMinutes().toString().padStart(2, "0")}`)}
                          </Text>
                        </Pressable>
                      )}

                      {/* Action Buttons */}
                      <View className="flex-row" style={{ gap: 12 }}>
                        <Pressable
                          onPress={() => {
                            setShowDayDropdown(false);
                            setShowEditModal(null);
                            setEditingEntryId(null);
                            setEditingTime(null);
                            setEditingDay(null);
                          }}
                          className="flex-1 bg-white/10 rounded-xl p-3 items-center active:opacity-70"
                        >
                          <Text className="text-white text-base font-semibold">Cancel</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            setShowDayDropdown(false);
                            handleSaveEdit();
                          }}
                          className="flex-1 bg-[#3B82F6] rounded-xl p-3 items-center active:opacity-70"
                        >
                          <Text className="text-white text-base font-semibold">Save</Text>
                        </Pressable>
                      </View>
                    </View>
                  </Pressable>
                </Pressable>
              </Modal>
            )}

            {/* Android Time Picker */}
            {showAndroidTimePicker && Platform.OS === "android" && editingTime && (
              <DateTimePicker
                value={editingTime}
                mode="time"
                is24Hour={false}
                display="default"
                onChange={(event, selectedTime) => {
                  setShowAndroidTimePicker(false);
                  if (selectedTime) {
                    setEditingTime(selectedTime);
                  }
                }}
              />
            )}
          </View>
        </BlurView>
      </Animated.View>
    </Modal>
  );
}
