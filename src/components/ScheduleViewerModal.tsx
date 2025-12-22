import React, { useState } from "react";
import {
  Modal,
  View,
  Text,
  Pressable,
  ScrollView,
  Image,
  Alert,
  Platform,
  Animated,
  Dimensions,
} from "react-native";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useScheduleStore, ScheduleEntry } from "../state/schedule-store";
import { rescheduleShiftReminders } from "../services/schedule-notifications";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useSettingsStore } from "../state/settings-store";

const { height: SCREEN_HEIGHT, width: SCREEN_WIDTH } = Dimensions.get("window");

interface ScheduleViewerModalProps {
  visible: boolean;
  onClose: () => void;
  onReplaceSchedule: () => void;
}

export default function ScheduleViewerModal({
  visible,
  onClose,
  onReplaceSchedule,
}: ScheduleViewerModalProps) {
  const insets = useSafeAreaInsets();
  const scheduleStore = useScheduleStore();
  const { scheduleImageUri, entries, clearSchedule, updateEntry } = scheduleStore;
  
  // Editing state
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editingTime, setEditingTime] = useState<Date | null>(null);
  const [editingDay, setEditingDay] = useState<number | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDayDropdown, setShowDayDropdown] = useState(false);
  const [showAndroidTimePicker, setShowAndroidTimePicker] = useState(false);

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

  const handleDelete = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    Alert.alert(
      "Delete Schedule",
      "This will delete your schedule and cancel all shift reminder notifications. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              // Cancel all notifications
              await cancelAllShiftReminders();
              
              // Clear schedule (image + entries)
              clearSchedule();
              
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              onClose();
            } catch (error) {
              console.error("[ScheduleViewer] Error deleting schedule:", error);
              Alert.alert("Error", "Failed to delete schedule. Please try again.");
            }
          },
        },
      ]
    );
  };

  const formatTime = (timeString: string): string => {
    const [hours, minutes] = timeString.split(":").map(Number);
    const ampm = hours >= 12 ? "PM" : "AM";
    const displayHours = hours % 12 || 12;
    return `${displayHours}:${minutes.toString().padStart(2, "0")} ${ampm}`;
  };

  const DAYS_OF_WEEK = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];

  const handleEditEntry = (entry: ScheduleEntry) => {
    const [hours, minutes] = entry.startTime.split(":").map(Number);
    const date = new Date();
    date.setHours(hours, minutes, 0, 0);
    setEditingTime(date);
    setEditingDay(entry.dayOfWeek);
    setEditingEntryId(entry.id);
    setShowEditModal(true);
  };

  const handleSaveEdit = async () => {
    if (editingEntryId && editingDay !== null && editingTime) {
      try {
        const hours = editingTime.getHours().toString().padStart(2, "0");
        const minutes = editingTime.getMinutes().toString().padStart(2, "0");
        const timeString = `${hours}:${minutes}`;
        
        // Update entry in store
        updateEntry(editingEntryId, {
          dayOfWeek: editingDay,
          startTime: timeString,
        });
        
        // Reschedule notifications after update
        await rescheduleShiftReminders();
        
        setShowEditModal(false);
        setShowDayDropdown(false);
        setEditingEntryId(null);
        setEditingTime(null);
        setEditingDay(null);
        
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert("Schedule Updated", "Your schedule entry has been updated.");
      } catch (error) {
        console.error("[ScheduleViewer] Error saving edit:", error);
        Alert.alert("Error", "Failed to update schedule entry. Please try again.");
      }
    }
  };

  const handleRemoveEntry = async (entryId: string) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    
    Alert.alert(
      "Remove Entry",
      "Remove this schedule entry?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            scheduleStore.removeEntry(entryId);
            // Reschedule notifications after removal
            await rescheduleShiftReminders();
            await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ]
    );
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
          maxHeight: SCREEN_HEIGHT * 0.95,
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
              <Text className="text-white text-xl font-bold">Current Schedule</Text>
              <Pressable
                onPress={onClose}
                className="p-2 -mr-2 active:opacity-70"
              >
                <Ionicons name="close" size={24} color="#9CA3AF" />
              </Pressable>
            </View>

            {/* Schedule Image */}
            {scheduleImageUri && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                className="mb-4"
                style={{ maxHeight: SCREEN_HEIGHT * 0.5 }}
              >
                <Image
                  source={{ uri: scheduleImageUri }}
                  style={{
                    width: SCREEN_WIDTH - 48,
                    height: SCREEN_HEIGHT * 0.5,
                  }}
                  resizeMode="contain"
                />
              </ScrollView>
            )}

            {/* Schedule Entries List */}
            {entries.length > 0 && (
              <View className="mb-4">
                <Text className="text-[#9CA3AF] text-sm font-semibold mb-3 uppercase tracking-wide">
                  Shift Times
                </Text>
                <ScrollView
                  style={{ maxHeight: 200 }}
                  showsVerticalScrollIndicator={false}
                >
                  <View style={{ gap: 8 }}>
                    {entries.map((entry) => (
                      <View
                        key={entry.id}
                        className="bg-white/5 rounded-xl p-3 flex-row items-center justify-between"
                      >
                        <View className="flex-1">
                          <Text className="text-white text-base font-semibold">
                            {DAYS_OF_WEEK[entry.dayOfWeek]}
                          </Text>
                          <Text className="text-[#9CA3AF] text-sm">
                            {formatTime(entry.startTime)}
                          </Text>
                        </View>
                        <View className="flex-row items-center" style={{ gap: 8 }}>
                          {/* Edit Button */}
                          <Pressable
                            onPress={() => handleEditEntry(entry)}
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
                </ScrollView>
              </View>
            )}

            {/* Action Buttons */}
            <View className="flex-row" style={{ gap: 12 }}>
              <Pressable
                onPress={onReplaceSchedule}
                className="flex-1 bg-white/10 rounded-2xl p-4 flex-row items-center justify-center active:opacity-70"
              >
                <Ionicons name="camera-outline" size={20} color="#9CA3AF" />
                <Text className="text-[#9CA3AF] text-base font-semibold ml-2">
                  Replace
                </Text>
              </Pressable>

              <Pressable
                onPress={handleDelete}
                className="flex-1 bg-red-500/20 rounded-2xl p-4 flex-row items-center justify-center active:opacity-70"
              >
                <Ionicons name="trash-outline" size={20} color="#EF4444" />
                <Text className="text-[#EF4444] text-base font-semibold ml-2">
                  Delete
                </Text>
              </Pressable>
            </View>
          </View>
        </BlurView>
      </Animated.View>

      {/* Edit Modal - Combined Day and Time Picker */}
      {showEditModal && editingEntryId && editingDay !== null && editingTime && (
        <Modal
          visible={true}
          transparent
          animationType="fade"
          onRequestClose={() => {
            setShowDayDropdown(false);
            setShowEditModal(false);
            setEditingEntryId(null);
            setEditingTime(null);
            setEditingDay(null);
          }}
        >
          <Pressable
            style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", paddingHorizontal: 24 }}
            onPress={() => {
              setShowDayDropdown(false);
              setShowEditModal(false);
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
                    onPress={() => setShowAndroidTimePicker(true)}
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
                      setShowEditModal(false);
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
    </Modal>
  );
}

