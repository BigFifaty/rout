import React, { useState, useEffect } from "react";
import { View, Text, Pressable, Linking, Platform, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import * as Location from "expo-location";
import { getStoreAddress } from "../state/settings-store";
import { geocodeAddress } from "../utils/geocoding-service";
import { useNavigation } from "@react-navigation/native";

interface StoreData {
  distance: number | null; // in miles
  duration: number | null; // in minutes
  arrivalTime: string | null; // formatted time
  error: string | null;
}

export default function ReturnToStoreWidget() {
  const navigation = useNavigation();

  const [storeData, setStoreData] = useState<StoreData>({
    distance: null,
    duration: null,
    arrivalTime: null,
    error: null,
  });
  const [hasLocationPermission, setHasLocationPermission] = useState<boolean | null>(null);

  const storeAddress = getStoreAddress();
  const hasStore = !!storeAddress && storeAddress.trim().length > 0;

  // Check location permission and calculate distance/ETA
  const updateStoreData = async () => {
    try {
      // Check permission
      const { status } = await Location.getForegroundPermissionsAsync();
      setHasLocationPermission(status === "granted");

      if (status !== "granted") {
        setStoreData({
          distance: null,
          duration: null,
          arrivalTime: null,
          error: "Location permission needed",
        });
        return;
      }

      // Get store address from settings and geocode it
      const storeCoords = await geocodeAddress(storeAddress);
      
      if (!storeCoords) {
        setStoreData({
          distance: null,
          duration: null,
          arrivalTime: null,
          error: "Could not geocode store address",
        });
        return;
      }

      // Get current location
      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const userCoords = {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
      };

      // Calculate haversine distance
      const distance = calculateDistance(
        userCoords.latitude,
        userCoords.longitude,
        storeCoords.latitude,
        storeCoords.longitude
      );

      // Estimate duration: assume 30 mph average speed
      const duration = Math.round((distance / 30) * 60); // minutes

      // Calculate arrival time
      let arrivalTime: string | null = null;
      if (duration !== null) {
        const now = new Date();
        const arrival = new Date(now.getTime() + duration * 60000);
        arrivalTime = arrival.toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        });
      }

      setStoreData({
        distance: parseFloat(distance.toFixed(2)),
        duration,
        arrivalTime,
        error: null,
      });
    } catch (error) {
      console.error("[ReturnToStore] Error updating store data:", error);
      setStoreData({
        distance: null,
        duration: null,
        arrivalTime: null,
        error: "Unable to calculate",
      });
    }
  };

  // Haversine distance formula
  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 3959; // Earth radius in miles
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  const toRad = (degrees: number): number => {
    return (degrees * Math.PI) / 180;
  };

  // Auto-refresh every 30 seconds
  useEffect(() => {
    updateStoreData(); // Initial load

    const interval = setInterval(() => {
      updateStoreData();
    }, 30000); // 30 seconds

    return () => clearInterval(interval);
  }, []);

  // Recalculate immediately when store address changes
  useEffect(() => {
    if (hasStore) {
      updateStoreData();
    }
  }, [storeAddress]);

  // Handle navigation button press
  const handleNavigate = async () => {
    const appleMapsUrl = `maps://?daddr=${encodeURIComponent(storeAddress)}&dirflg=d`;
    const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(storeAddress)}&travelmode=driving`;

    try {
      if (Platform.OS === "ios") {
        const canOpenAppleMaps = await Linking.canOpenURL(appleMapsUrl);
        if (canOpenAppleMaps) {
          await Linking.openURL(appleMapsUrl);
        } else {
          await Linking.openURL(googleMapsUrl);
        }
      } else {
        await Linking.openURL(googleMapsUrl);
      }
    } catch (error) {
      console.error("[ReturnToStore] Failed to open maps:", error);
      Alert.alert("Error", "Could not open maps");
    }
  };

  // Handle permission grant
  const handleGrantPermission = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === "granted") {
        setHasLocationPermission(true);
        updateStoreData();
      } else {
        Alert.alert(
          "Permission Denied",
          "Location permission is required to show distance and ETA to the store."
        );
      }
    } catch (error) {
      console.error("[ReturnToStore] Failed to request permission:", error);
    }
  };

  // If no store is set, render nothing (must be AFTER hooks to avoid breaking hook order)
  if (!hasStore) {
    return null;
  }
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
      }}
    >
      {/* Return Chip - Actionable */}
      <Pressable
        onPress={() => {
          if (!storeAddress || storeAddress.trim().length === 0) return;
          handleNavigate();
        }}
        className="active:opacity-70"
      >
        {Platform.OS === "ios" ? (
          <BlurView intensity={60} tint="dark" style={{ borderRadius: 8, overflow: "hidden" }}>
            <View
              style={{
                backgroundColor: "#1A1B1D",
                borderWidth: 1,
                borderColor: "#6B9BD4",
                borderRadius: 8,
                paddingHorizontal: 8,
                paddingVertical: 6,
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              <Ionicons name="storefront-outline" size={14} color="#9CA3AF" style={{ marginRight: 4 }} />
              <Text style={{ color: "#9CA3AF", fontSize: 11, fontWeight: "600" }}>Return</Text>
            </View>
          </BlurView>
        ) : (
          <View
            style={{
              backgroundColor: "#1A1B1D",
              borderWidth: 1,
              borderColor: "#6B9BD4",
              borderRadius: 8,
              paddingHorizontal: 8,
              paddingVertical: 6,
              flexDirection: "row",
              alignItems: "center",
            }}
          >
            <Ionicons name="storefront-outline" size={14} color="#9CA3AF" style={{ marginRight: 4 }} />
            <Text style={{ color: "#9CA3AF", fontSize: 11, fontWeight: "600" }}>Return</Text>
          </View>
        )}
      </Pressable>

      {/* Permission Message */}
      {hasLocationPermission !== true ? (
        <Pressable onPress={handleGrantPermission} className="active:opacity-70">
          <Text style={{ color: "#9CA3AF", fontSize: 10, fontWeight: "600" }}>Grant Location</Text>
        </Pressable>
      ) : (
        <>
          {/* Distance Chip */}
          {storeData.distance !== null && (
            Platform.OS === "ios" ? (
              <BlurView intensity={60} tint="dark" style={{ borderRadius: 8, overflow: "hidden" }}>
                <View
                  style={{
                    backgroundColor: "rgba(18, 24, 18, 0.5)",
                    borderWidth: 1,
                    borderColor: "rgba(107, 155, 212, 0.12)",
                    borderRadius: 8,
                    paddingHorizontal: 6,
                    paddingVertical: 4,
                  }}
                >
                  <Text style={{ color: "#9CA3AF", fontSize: 10, fontWeight: "700" }}>
                    {storeData.distance} mi
                  </Text>
                </View>
              </BlurView>
            ) : (
              <View
                style={{
                  backgroundColor: "rgba(18, 24, 18, 0.7)",
                  borderWidth: 1,
                  borderColor: "rgba(107, 155, 212, 0.12)",
                  borderRadius: 8,
                  paddingHorizontal: 6,
                  paddingVertical: 4,
                }}
              >
                <Text style={{ color: "#6B9BD4", fontSize: 10, fontWeight: "700" }}>
                  {storeData.distance} mi
                </Text>
              </View>
            )
          )}

          {/* Duration Chip */}
          {storeData.duration !== null && (
            Platform.OS === "ios" ? (
              <BlurView intensity={60} tint="dark" style={{ borderRadius: 8, overflow: "hidden" }}>
                <View
                  style={{
                    backgroundColor: "rgba(18, 24, 18, 0.5)",
                    borderWidth: 1,
                    borderColor: "rgba(107, 155, 212, 0.12)",
                    borderRadius: 8,
                    paddingHorizontal: 6,
                    paddingVertical: 4,
                  }}
                >
                  <Text style={{ color: "#9CA3AF", fontSize: 10, fontWeight: "700" }}>
                    {storeData.duration} min
                  </Text>
                </View>
              </BlurView>
            ) : (
              <View
                style={{
                  backgroundColor: "rgba(18, 24, 18, 0.7)",
                  borderWidth: 1,
                  borderColor: "rgba(107, 155, 212, 0.12)",
                  borderRadius: 8,
                  paddingHorizontal: 6,
                  paddingVertical: 4,
                }}
              >
                <Text style={{ color: "#6B9BD4", fontSize: 10, fontWeight: "700" }}>
                  {storeData.duration} min
                </Text>
              </View>
            )
          )}

          {/* Arrival Time Chip */}
          {storeData.arrivalTime !== null && (
            Platform.OS === "ios" ? (
              <BlurView intensity={60} tint="dark" style={{ borderRadius: 8, overflow: "hidden" }}>
                <View
                  style={{
                    backgroundColor: "rgba(18, 24, 18, 0.5)",
                    borderWidth: 1,
                    borderColor: "rgba(107, 155, 212, 0.12)",
                    borderRadius: 8,
                    paddingHorizontal: 6,
                    paddingVertical: 4,
                  }}
                >
                  <Text style={{ color: "#9CA3AF", fontSize: 10, fontWeight: "700" }}>
                    {storeData.arrivalTime}
                  </Text>
                </View>
              </BlurView>
            ) : (
              <View
                style={{
                  backgroundColor: "rgba(18, 24, 18, 0.7)",
                  borderWidth: 1,
                  borderColor: "rgba(107, 155, 212, 0.12)",
                  borderRadius: 8,
                  paddingHorizontal: 6,
                  paddingVertical: 4,
                }}
              >
                <Text style={{ color: "#6B9BD4", fontSize: 10, fontWeight: "700" }}>
                  {storeData.arrivalTime}
                </Text>
              </View>
            )
          )}
        </>
      )}
    </View>
  );
}
