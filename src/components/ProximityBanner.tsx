import React, { useState, useEffect } from "react";
import { View, Text, Pressable, Alert, Platform, ActionSheetIOS } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import * as Linking from "expo-linking";
import { GeofenceStop } from "../services/geofence-service";
import { speakDeliveryNotes } from "../services/voice-service";
import { useSettingsStore } from "../state/settings-store";

interface ProximityBannerProps {
  stop: GeofenceStop | null;
  onDismiss?: () => void;
}

export default function ProximityBanner({ stop, onDismiss }: ProximityBannerProps) {
  const [showLargeCode, setShowLargeCode] = useState(false);
  const { speakNotesEnabled, hapticsEnabled } = useSettingsStore();

  useEffect(() => {
    if (stop) {
      // Trigger haptics on new stop
      if (hapticsEnabled) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }

      // Speak notes if enabled
      if (speakNotesEnabled) {
        speakDeliveryNotes(stop, true);
      }
    }
  }, [stop?.id]);

  if (!stop) return null;

  const handleCopyCode = async () => {
    if (stop.gateCode) {
      await Clipboard.setStringAsync(stop.gateCode);
      if (hapticsEnabled) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      }
      Alert.alert("Copied", "Gate code copied to clipboard");
    }
  };

  const handleContact = () => {
    if (!stop.phone) {
      Alert.alert("No Phone Number", "Phone number not available for this stop");
      return;
    }

    // Clean phone number (remove dashes, spaces, parentheses)
    const cleanPhone = stop.phone.replace(/\D/g, "");

    // Show action sheet for call/text choice
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: ["Cancel", "Call", "Text"],
          cancelButtonIndex: 0,
        },
        async (buttonIndex) => {
          if (buttonIndex === 1) {
            // Call
            const phoneUrl = `tel:${cleanPhone}`;
            try {
              const canOpen = await Linking.canOpenURL(phoneUrl);
              if (canOpen) {
                await Linking.openURL(phoneUrl);
              } else {
                Alert.alert("Error", "Cannot make phone call");
              }
            } catch (error) {
              Alert.alert("Error", "Failed to make phone call");
            }
          } else if (buttonIndex === 2) {
            // Text
            const smsUrl = `sms:${cleanPhone}`;
            try {
              const canOpen = await Linking.canOpenURL(smsUrl);
              if (canOpen) {
                await Linking.openURL(smsUrl);
              } else {
                Alert.alert("Error", "Cannot send text message");
              }
            } catch (error) {
              Alert.alert("Error", "Failed to send text message");
            }
          }
        }
      );
    } else {
      // Android/fallback: Use Alert
      Alert.alert(
        "Contact Customer",
        "Choose an option",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Call",
            onPress: async () => {
              const phoneUrl = `tel:${cleanPhone}`;
              try {
                const canOpen = await Linking.canOpenURL(phoneUrl);
                if (canOpen) {
                  await Linking.openURL(phoneUrl);
                } else {
                  Alert.alert("Error", "Cannot make phone call");
                }
              } catch (error) {
                Alert.alert("Error", "Failed to make phone call");
              }
            },
          },
          {
            text: "Text",
            onPress: async () => {
              const smsUrl = `sms:${cleanPhone}`;
              try {
                const canOpen = await Linking.canOpenURL(smsUrl);
                if (canOpen) {
                  await Linking.openURL(smsUrl);
                } else {
                  Alert.alert("Error", "Cannot send text message");
                }
              } catch (error) {
                Alert.alert("Error", "Failed to send text message");
              }
            },
          },
        ]
      );
    }
  };

  const tags: string[] = [];
  if (stop.gateCode) tags.push(`Gate ${stop.gateCode}`);
  if (stop.specialInstructions) tags.push(stop.specialInstructions);
  if (stop.apartmentNumber) tags.push(stop.apartmentNumber);

  return (
    <View className="absolute top-0 left-0 right-0 z-50">
      {/* Main Banner */}
      <View className="bg-[#6B9BD4] border-b-2 border-[#0F1112] px-4 pt-14 pb-4">
        <View className="flex-row items-start justify-between mb-2">
          <View className="flex-1">
            <Text className="text-[#0F1112] text-lg font-bold mb-1">
              {stop.address.split(",")[0]}
            </Text>
            {stop.apartmentNumber && (
              <Text className="text-[#0F1112]/70 text-sm font-medium">
                {stop.apartmentNumber}
              </Text>
            )}
          </View>
          {onDismiss && (
            <Pressable
              onPress={onDismiss}
              className="p-1 -mt-1 -mr-1 active:opacity-60"
            >
              <Ionicons name="close-circle" size={24} color="#0F1112" />
            </Pressable>
          )}
        </View>

        {/* Tags */}
        {tags.length > 0 && (
          <View className="flex-row flex-wrap mb-3">
            {tags.map((tag, index) => (
              <View
                key={index}
                className="bg-[#0F1112]/10 rounded-full px-3 py-1 mr-2 mb-2"
              >
                <Text className="text-[#0F1112] text-xs font-bold">{tag}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Notes */}
        {stop.notes && (
          <View className="bg-[#0F1112]/10 rounded-md p-3 mb-3">
            <Text className="text-[#0F1112] text-sm font-medium">
              {stop.notes}
            </Text>
          </View>
        )}

        {/* Action Buttons */}
        <View className="flex-row space-x-2">
          {stop.gateCode && (
            <Pressable
              onPress={handleCopyCode}
              className="bg-[#0F1112] rounded-md py-2.5 px-4 flex-row items-center active:opacity-90"
            >
              <Ionicons name="copy-outline" size={16} color="#6B9BD4" />
              <Text className="text-[#6B9BD4] text-sm font-bold ml-2">
                Copy Code
              </Text>
            </Pressable>
          )}
          {stop.phone && (
            <Pressable
              onPress={handleContact}
              className="bg-[#0F1112] rounded-md py-2.5 px-4 flex-row items-center active:opacity-90"
            >
              <Ionicons name="call-outline" size={16} color="#6B9BD4" />
              <Text className="text-[#6B9BD4] text-sm font-bold ml-2">Contact</Text>
            </Pressable>
          )}
          {stop.gateCode && (
            <Pressable
              onPress={() => setShowLargeCode(!showLargeCode)}
              className="bg-[#0F1112] rounded-md py-2.5 px-3 active:opacity-90"
            >
              <Ionicons
                name={showLargeCode ? "contract" : "expand"}
                size={16}
                color="#6B9BD4"
              />
            </Pressable>
          )}
        </View>
      </View>

      {/* Large Code Card */}
      {showLargeCode && stop.gateCode && (
        <View className="bg-[#0F1112] border-b-2 border-[#6B9BD4] px-6 py-8">
          <Text className="text-[#9CA3AF] text-sm font-bold mb-2 text-center">
            GATE CODE
          </Text>
          <Text className="text-[#6B9BD4] text-6xl font-bold text-center tracking-widest">
            {stop.gateCode}
          </Text>
          <Pressable
            onPress={handleCopyCode}
            className="bg-[#6B9BD4] rounded-md py-3 mt-6 active:opacity-90"
          >
            <Text className="text-[#0F1112] text-base font-bold text-center">
              Copy to Clipboard
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
