// @ts-nocheck - react-native-maps has React 19 compatibility issues in node_modules
import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  Platform,
  ActivityIndicator,
  Alert as RNAlert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import MapView, { Marker, Polyline, PROVIDER_DEFAULT } from "react-native-maps";
import * as Location from "expo-location";
import { useDeliveryStore } from "../state/delivery-store";
import { startNavigation, openSingleAddressInMaps } from "../utils/maps";
import { isGeofencingActive } from "../services/geofence-service";
import { checkAndTriggerPreAlert, clearPreAlertState } from "../services/gate-code-pre-alert";
import GateCodePreAlertBanner from "../components/GateCodePreAlertBanner";

interface MarkerData {
  id: string;
  address: string;
  latitude: number;
  longitude: number;
  notes?: string;
  gateCode?: string;
  index: number;
}

export default function MapScreen() {
  const { currentRoute } = useDeliveryStore();
  const [markers, setMarkers] = useState<MarkerData[]>([]);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [locationGranted, setLocationGranted] = useState(false);
  const [selectedMarkerIndex, setSelectedMarkerIndex] = useState<number | null>(null);
  const [geocodeErrors, setGeocodeErrors] = useState<string[]>([]);
  const mapRef = useRef<MapView>(null);

  // Gate code pre-alert state
  const [showGateCodeBanner, setShowGateCodeBanner] = useState(false);
  const [gateCode, setGateCode] = useState<string | null>(null);
  const [geofencingEnabled, setGeofencingEnabled] = useState(false);
  const preAlertCheckInterval = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    requestLocationPermission();
  }, []);

  // Check if geofencing is active
  useEffect(() => {
    const checkGeofencing = async () => {
      const isActive = await isGeofencingActive();
      setGeofencingEnabled(isActive);
    };
    checkGeofencing();
    
    // Check periodically
    const interval = setInterval(checkGeofencing, 5000);
    return () => clearInterval(interval);
  }, []);

  // Monitor for gate code pre-alerts when geofencing is active
  useEffect(() => {
    if (!geofencingEnabled || !currentRoute) {
      // Clear interval if geofencing is not active
      if (preAlertCheckInterval.current) {
        clearInterval(preAlertCheckInterval.current);
        preAlertCheckInterval.current = null;
      }
      return;
    }

    // Check every 10 seconds for pre-alert triggers
    preAlertCheckInterval.current = setInterval(() => {
      const gateCodeToShow = checkAndTriggerPreAlert();
      if (gateCodeToShow) {
        setGateCode(gateCodeToShow);
        setShowGateCodeBanner(true);
      }
    }, 10000); // Check every 10 seconds

    return () => {
      if (preAlertCheckInterval.current) {
        clearInterval(preAlertCheckInterval.current);
        preAlertCheckInterval.current = null;
      }
    };
  }, [geofencingEnabled, currentRoute?.id]);

  // Clear pre-alert state when route changes
  useEffect(() => {
    if (!currentRoute) {
      clearPreAlertState();
      setShowGateCodeBanner(false);
      setGateCode(null);
    }
  }, [currentRoute?.id]);

  useEffect(() => {
    if (currentRoute && currentRoute.addresses.length > 0) {
      geocodeAddresses();
    } else {
      setMarkers([]);
    }
  }, [currentRoute]);

  const requestLocationPermission = async () => {
    try {
      const { granted } = await Location.requestForegroundPermissionsAsync();
      setLocationGranted(granted);
    } catch (error) {
      console.error("Error requesting location permission:", error);
    }
  };

  const geocodeAddresses = async () => {
    if (!currentRoute || currentRoute.addresses.length === 0) return;

    setIsGeocoding(true);
    setGeocodeErrors([]);
    const geocodedMarkers: MarkerData[] = [];
    const errors: string[] = [];

    try {
      for (let i = 0; i < currentRoute.addresses.length; i++) {
        const address = currentRoute.addresses[i];
        try {
          const results = await Location.geocodeAsync(address.address);
          if (results.length > 0) {
            geocodedMarkers.push({
              id: address.id,
              address: address.address,
              latitude: results[0].latitude,
              longitude: results[0].longitude,
              notes: address.notes,
              gateCode: address.gateCode,
              index: i,
            });
          } else {
            errors.push(address.address.split(",")[0]);
          }
        } catch (error) {
          console.error(`Failed to geocode: ${address.address}`, error);
          errors.push(address.address.split(",")[0]);
        }
      }

      setMarkers(geocodedMarkers);
      setGeocodeErrors(errors);

      // Show toast if some pins failed
      if (errors.length > 0 && geocodedMarkers.length > 0) {
        RNAlert.alert(
          "Some Pins Could Not Be Placed",
          `${errors.length} location${errors.length > 1 ? "s" : ""} could not be geocoded.`,
          [{ text: "OK" }]
        );
      }

      // Fit map to show all markers
      if (geocodedMarkers.length > 0 && mapRef.current) {
        setTimeout(() => {
          mapRef.current?.fitToCoordinates(
            geocodedMarkers.map((m) => ({
              latitude: m.latitude,
              longitude: m.longitude,
            })),
            {
              edgePadding: { top: 120, right: 50, bottom: 250, left: 50 },
              animated: true,
            }
          );
        }, 500);
      }
    } catch (error) {
      console.error("Error geocoding addresses:", error);
    } finally {
      setIsGeocoding(false);
    }
  };

  const handleStartNavigation = async () => {
    if (!currentRoute) return;

    const result = await startNavigation(currentRoute.addresses);

    if (!result.success) {
      RNAlert.alert(
        "Navigation Error",
        result.error || "Could not start navigation. Please try again."
      );
    }
  };

  const handleMarkerPress = (index: number) => {
    setSelectedMarkerIndex(index);
    const marker = markers.find((m) => m.index === index);
    if (marker && mapRef.current) {
      mapRef.current.animateToRegion(
        {
          latitude: marker.latitude,
          longitude: marker.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        },
        300
      );
    }
  };

  // If no route, navigate back to Home
  useEffect(() => {
    if (!currentRoute) {
      navigation.goBack();
    }
  }, [currentRoute, navigation]);
  
  if (!currentRoute) {
    return null; // Return null while navigating back
  }

  const polylineCoordinates = markers.map((m) => ({
    latitude: m.latitude,
    longitude: m.longitude,
  }));

  // Calculate center point for initial region
  const avgLat = markers.length > 0
    ? markers.reduce((sum, m) => sum + m.latitude, 0) / markers.length
    : 37.78;
  const avgLng = markers.length > 0
    ? markers.reduce((sum, m) => sum + m.longitude, 0) / markers.length
    : -122.43;

  return (
    <View className="flex-1 bg-[#0F1112]">
      {/* Gate Code Pre-Alert Banner */}
      {showGateCodeBanner && gateCode && (
        <GateCodePreAlertBanner
          gateCode={gateCode}
          onDismiss={() => {
            setShowGateCodeBanner(false);
            setGateCode(null);
          }}
        />
      )}

      {/* Floating Header */}
      <View className="absolute top-0 left-0 right-0 z-20 bg-[#0F1112]/95 pt-16 pb-3 px-6 border-b border-[#6B9BD4]/20">
        <Text className="text-white text-2xl font-bold mb-1">Map View</Text>
        <Text className="text-[#9CA3AF] text-sm">
          {markers.length} of {currentRoute.addresses.length} location
          {currentRoute.addresses.length !== 1 ? "s" : ""} mapped
        </Text>
      </View>

      {/* Map View */}
      <View className="flex-1">
        {isGeocoding ? (
          <View className="flex-1 items-center justify-center bg-[#0F1112]">
            <ActivityIndicator size="large" color="#6B9BD4" />
            <Text className="text-[#9CA3AF] text-base mt-4">
              Loading map...
            </Text>
          </View>
        ) : markers.length > 0 ? (
          <MapView
            ref={mapRef}
            provider={Platform.OS === "ios" ? PROVIDER_DEFAULT : undefined}
            style={{ flex: 1 }}
            showsUserLocation={locationGranted}
            showsMyLocationButton={false}
            initialRegion={{
              latitude: avgLat,
              longitude: avgLng,
              latitudeDelta: 0.1,
              longitudeDelta: 0.1,
            }}
          >
            {/* Route Polyline */}
            {polylineCoordinates.length > 1 && (
              <Polyline
                coordinates={polylineCoordinates}
                strokeColor="#6B9BD4"
                strokeWidth={4}
              />
            )}

            {/* Markers for each stop */}
            {markers.map((marker) => (
              <Marker
                key={marker.id}
                coordinate={{
                  latitude: marker.latitude,
                  longitude: marker.longitude,
                }}
                title={`Stop ${marker.index + 1}`}
                description={marker.address}
                pinColor="#6B9BD4"
                onPress={() => handleMarkerPress(marker.index)}
              />
            ))}
          </MapView>
        ) : (
          <View className="flex-1 items-center justify-center bg-[#0F1112]">
            <Ionicons name="location-outline" size={64} color="#6B9BD4" />
            <Text className="text-[#9CA3AF] text-lg mt-4 text-center px-6">
              Unable to load map
            </Text>
            <Text className="text-[#9CA3AF]/60 text-sm mt-2 text-center px-6">
              Could not geocode any addresses
            </Text>
          </View>
        )}
      </View>

      {/* Bottom Control Panel */}
      <View className="absolute bottom-0 left-0 right-0 z-10 bg-[#0F1112] border-t border-[#6B9BD4]/20 pb-8">
        {/* Start Route Button */}
        <View className="px-6 pt-4 pb-3">
          <Pressable
            onPress={handleStartNavigation}
            className="bg-[#6B9BD4] rounded-md py-4 flex-row items-center justify-center active:opacity-90"
          >
            <Ionicons name="navigate-circle" size={26} color="#0F1112" />
            <Text className="text-[#0F1112] text-lg font-bold ml-3">
              Start Route
            </Text>
          </Pressable>
        </View>

        {/* Scrollable Stop Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="px-6"
          contentContainerStyle={{ gap: 10 }}
        >
          {currentRoute.addresses.map((address, index) => (
            <Pressable
              key={address.id}
              onPress={() => handleMarkerPress(index)}
              className={`rounded-md px-4 py-3 flex-row items-center ${
                selectedMarkerIndex === index
                  ? "bg-[#6B9BD4] border-2 border-[#6B9BD4]"
                  : "bg-white/5 border border-[#6B9BD4]/20"
              } active:opacity-70`}
            >
              <View
                className={`w-7 h-7 rounded-full items-center justify-center mr-2 ${
                  selectedMarkerIndex === index ? "bg-[#0F1112]" : "bg-[#6B9BD4]"
                }`}
              >
                <Text
                  className={`text-xs font-bold ${
                    selectedMarkerIndex === index ? "text-[#6B9BD4]" : "text-[#0F1112]"
                  }`}
                >
                  {index + 1}
                </Text>
              </View>
              <View className="max-w-[140px]">
                <Text
                  className={`text-sm font-bold ${
                    selectedMarkerIndex === index ? "text-[#0F1112]" : "text-white"
                  }`}
                  numberOfLines={1}
                >
                  {address.address.split(",")[0]}
                </Text>
                {address.gateCode && (
                  <Text
                    className={`text-xs font-medium ${
                      selectedMarkerIndex === index
                        ? "text-[#0F1112]/70"
                        : "text-[#6B9BD4]"
                    }`}
                  >
                    🔐 {address.gateCode}
                  </Text>
                )}
              </View>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}
