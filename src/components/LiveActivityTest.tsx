import React, { useState } from "react";
import { View, Text, TextInput, Pressable, Platform, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  startRouteLiveActivity,
  updateRouteLiveActivity,
  endRouteLiveActivity,
} from "../utils/liveActivity";

export default function LiveActivityTest() {
  const [apartmentLabel, setApartmentLabel] = useState("APT 713");
  const [gateCode, setGateCode] = useState("1480");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleStart = async () => {
    if (!apartmentLabel.trim()) {
      Alert.alert("Error", "Apartment Label is required");
      return;
    }

    setIsLoading(true);
    try {
      await startRouteLiveActivity({
        stopId: `test-${Date.now()}`,
        apartmentLabel: apartmentLabel.trim(),
        gateCode: gateCode.trim() || undefined,
        phoneNumber: phoneNumber.trim() || undefined,
      });
      Alert.alert("Success", "Live Activity started");
    } catch (error) {
      Alert.alert("Error", "Failed to start Live Activity");
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdate = async () => {
    setIsLoading(true);
    try {
      await updateRouteLiveActivity({
        apartmentLabel: apartmentLabel.trim() || undefined,
        gateCode: gateCode.trim() || undefined,
        phoneNumber: phoneNumber.trim() || undefined,
      });
      Alert.alert("Success", "Live Activity updated");
    } catch (error) {
      Alert.alert("Error", "Failed to update Live Activity");
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleEnd = async () => {
    setIsLoading(true);
    try {
      await endRouteLiveActivity();
      Alert.alert("Success", "Live Activity ended");
    } catch (error) {
      Alert.alert("Error", "Failed to end Live Activity");
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  if (Platform.OS !== "ios") {
    return (
      <View className="bg-white/5 border border-[#6B9BD4]/20 rounded-md p-4 mb-3">
        <Text className="text-[#9CA3AF] text-xs mb-1 uppercase tracking-wide">
          Live Activity Test
        </Text>
        <Text className="text-white text-sm">
          Live Activities are only available on iOS 16.1+
        </Text>
      </View>
    );
  }

  return (
    <View className="mb-6">
      <Text className="text-[#6B9BD4] text-xs font-bold mb-3 uppercase tracking-wide">
        Live Activity Test
      </Text>

      <View className="bg-white/5 border border-[#6B9BD4]/20 rounded-md p-4 mb-3">
        <Text className="text-[#9CA3AF] text-xs mb-3 uppercase tracking-wide">
          Test Parameters
        </Text>

        <View className="mb-3">
          <Text className="text-[#9CA3AF] text-xs mb-1">Apartment Label *</Text>
          <TextInput
            value={apartmentLabel}
            onChangeText={setApartmentLabel}
            placeholder="APT 713"
            placeholderTextColor="#6B7280"
            className="bg-white/5 border border-[#6B9BD4]/20 rounded-md px-3 py-2 text-white"
            editable={!isLoading}
          />
        </View>

        <View className="mb-3">
          <Text className="text-[#9CA3AF] text-xs mb-1">Gate Code (optional)</Text>
          <TextInput
            value={gateCode}
            onChangeText={setGateCode}
            placeholder="1480"
            placeholderTextColor="#6B7280"
            className="bg-white/5 border border-[#6B9BD4]/20 rounded-md px-3 py-2 text-white"
            editable={!isLoading}
          />
        </View>

        <View className="mb-3">
          <Text className="text-[#9CA3AF] text-xs mb-1">Phone Number (optional)</Text>
          <TextInput
            value={phoneNumber}
            onChangeText={setPhoneNumber}
            placeholder="1234567890"
            placeholderTextColor="#6B7280"
            keyboardType="phone-pad"
            className="bg-white/5 border border-[#6B9BD4]/20 rounded-md px-3 py-2 text-white"
            editable={!isLoading}
          />
        </View>
      </View>

      <View className="gap-3">
        <Pressable
          onPress={handleStart}
          disabled={isLoading}
          className="bg-white/5 border border-[#6B9BD4]/20 rounded-md p-4 active:opacity-70"
          style={{ opacity: isLoading ? 0.5 : 1 }}
        >
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center flex-1">
              <View className="bg-[#6B9BD4] w-10 h-10 rounded-full items-center justify-center mr-3">
                <Ionicons name="play" size={20} color="#0F1112" />
              </View>
              <View className="flex-1">
                <Text className="text-white text-base font-bold mb-1">
                  Start Live Activity
                </Text>
                <Text className="text-[#9CA3AF] text-sm leading-relaxed">
                  Start a new Live Activity with the current values
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#6B9BD4" />
          </View>
        </Pressable>

        <Pressable
          onPress={handleUpdate}
          disabled={isLoading}
          className="bg-white/5 border border-[#6B9BD4]/20 rounded-md p-4 active:opacity-70"
          style={{ opacity: isLoading ? 0.5 : 1 }}
        >
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center flex-1">
              <View className="bg-[#6B9BD4] w-10 h-10 rounded-full items-center justify-center mr-3">
                <Ionicons name="refresh" size={20} color="#0F1112" />
              </View>
              <View className="flex-1">
                <Text className="text-white text-base font-bold mb-1">
                  Update Live Activity
                </Text>
                <Text className="text-[#9CA3AF] text-sm leading-relaxed">
                  Update the active Live Activity with new values
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#6B9BD4" />
          </View>
        </Pressable>

        <Pressable
          onPress={handleEnd}
          disabled={isLoading}
          className="bg-white/5 border border-[#6B9BD4]/20 rounded-md p-4 active:opacity-70"
          style={{ opacity: isLoading ? 0.5 : 1 }}
        >
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center flex-1">
              <View className="bg-[#6B9BD4] w-10 h-10 rounded-full items-center justify-center mr-3">
                <Ionicons name="stop" size={20} color="#0F1112" />
              </View>
              <View className="flex-1">
                <Text className="text-white text-base font-bold mb-1">
                  End Live Activity
                </Text>
                <Text className="text-[#9CA3AF] text-sm leading-relaxed">
                  End and dismiss the current Live Activity
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#6B9BD4" />
          </View>
        </Pressable>
      </View>

      <View className="bg-[#6B9BD4]/10 border-l-4 border-[#6B9BD4] rounded-md p-4 mt-3">
        <View className="flex-row items-start">
          <Ionicons name="information-circle" size={20} color="#6B9BD4" />
          <View className="flex-1 ml-3">
            <Text className="text-white text-sm font-bold mb-1">Testing Live Activities</Text>
            <Text className="text-[#9CA3AF] text-xs leading-relaxed">
              Start a Live Activity to see it in the Dynamic Island (iPhone 14 Pro+) or Lock Screen.
              Expand the Dynamic Island to see the gate code and Call button. Requires iOS 16.1+ and
              a physical device with Dynamic Island support.
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

