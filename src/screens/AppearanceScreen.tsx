import React, { useRef } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  Animated,
  PanResponder,
  Dimensions,
  Switch,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useSettingsStore, isProActive, HERO_THEMES } from "../state/settings-store";
import ProPaywallModal from "../components/ProPaywallModal";
import { openDeviceSettings } from "../utils/permissions-helper";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

export default function AppearanceScreen() {
  const navigation = useNavigation();
  const [showPaywall, setShowPaywall] = React.useState(false);
  const {
    heroThemeId,
    setHeroThemeId,
    marchingAntsEnabled,
    setMarchingAntsEnabled,
  } = useSettingsStore();

  // Theme integration
  const effectiveThemeId = isProActive() ? heroThemeId : "rout-blue";
  const currentTheme = HERO_THEMES.find(t => t.id === effectiveThemeId) || HERO_THEMES[0];
  const activeColor = currentTheme.colors.iconGlow;

  // Pan responder for swipe right from left edge to close
  const panX = useRef(new Animated.Value(0)).current;
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (evt) => {
        return evt.nativeEvent.pageX < 30;
      },
      onStartShouldSetPanResponderCapture: (evt) => {
        return evt.nativeEvent.pageX < 30;
      },
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dx) > Math.abs(gestureState.dy) && gestureState.dx > 10;
      },
      onMoveShouldSetPanResponderCapture: (_, gestureState) => {
        return Math.abs(gestureState.dx) > Math.abs(gestureState.dy) && gestureState.dx > 10;
      },
      onPanResponderGrant: () => {
        panX.stopAnimation(() => {
          panX.setValue(0);
        });
      },
      onPanResponderMove: (_, gestureState) => {
        if (gestureState.dx > 0) {
          panX.setValue(gestureState.dx);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dx > 100) {
          navigation.goBack();
        } else {
          Animated.spring(panX, {
            toValue: 0,
            useNativeDriver: true,
            tension: 100,
            friction: 8,
          }).start();
        }
      },
    })
  ).current;

  const handleClose = () => {
    navigation.goBack();
  };

  // ProPill badge for Pro-locked features
  const ProPill = () => (
    <View className="ml-2 px-2 py-0.5 rounded-full" style={{ backgroundColor: activeColor }}>
      <Text className="text-[#0F1112] text-[10px] font-bold tracking-wide">
        PRO
      </Text>
    </View>
  );

  const SettingRow = ({
    icon,
    title,
    description,
    value,
    onValueChange,
    warningMessage,
    isLocked,
    onLockedPress,
    badge,
    noIconBackground,
  }: {
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    description: string;
    value: boolean;
    onValueChange: (value: boolean) => void;
    warningMessage?: string;
    isLocked?: boolean;
    onLockedPress?: () => void;
    badge?: React.ReactNode;
    noIconBackground?: boolean;
  }) => (
    <View className="bg-[#1A1D20] rounded-md p-4 mb-3">
      <View className="flex-row items-start">
        {noIconBackground ? (
          <Ionicons name={icon} size={17} color="#9CA3AF" style={{ marginRight: 12 }} />
        ) : (
          <View className="w-10 h-10 rounded-lg items-center justify-center mr-3" style={{ backgroundColor: activeColor }}>
            <Ionicons name={icon} size={20} color="#0F1112" />
          </View>
        )}
        <View className="flex-1 mr-3">
          <View className="flex-row items-center mb-1">
            <View className="flex-row items-center">
              <Text className="text-white text-base font-bold">{title}</Text>
              {badge}
            </View>
            {warningMessage && (
              <View className="ml-2">
                <Ionicons name="warning" size={16} color="#F59E0B" />
              </View>
            )}
          </View>
          <Text className="text-[#9CA3AF] text-sm leading-relaxed">
            {description}
          </Text>
          {warningMessage && (
            <Pressable
              onPress={() => openDeviceSettings()}
              className="mt-2 flex-row items-start active:opacity-70"
            >
              <Ionicons name="information-circle" size={14} color="#F59E0B" style={{ marginTop: 2, marginRight: 6 }} />
              <Text className="text-[#F59E0B] text-xs leading-relaxed flex-1">
                {warningMessage}
              </Text>
            </Pressable>
          )}
        </View>
        {isLocked ? (
          <Pressable onPress={onLockedPress}>
            <Ionicons name="lock-closed" size={24} color={activeColor} />
          </Pressable>
        ) : (
          <Switch
            trackColor={{ false: "#374151", true: activeColor }}
            thumbColor={value ? "#FFFFFF" : "#9CA3AF"}
            onValueChange={onValueChange}
            value={value}
            style={{ transform: [{ scale: 0.85 }] }}
          />
        )}
      </View>
    </View>
  );

  return (
    <SafeAreaView className="flex-1 bg-[#0F1112]" edges={["top"]}>
      <Animated.View
        style={{
          flex: 1,
          transform: [{ translateX: panX }],
        }}
        {...panResponder.panHandlers}
      >
        {/* Header */}
        <View className="bg-[#0F1112] pt-8 pb-5 px-6">
          <View className="flex-row items-center mb-1">
            <Pressable
              onPress={handleClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              className="active:opacity-60 mr-4"
            >
              <Ionicons name="chevron-back" size={28} color="#FFFFFF" />
            </Pressable>
            <Text className="text-white text-3xl font-bold">Appearance</Text>
          </View>
        </View>

        {/* Content */}
        <ScrollView className="flex-1 px-6 pt-5" showsVerticalScrollIndicator={false}>
          <Pressable
            onPress={() => {
              if (!isProActive()) {
                setShowPaywall(true);
              }
            }}
            disabled={isProActive()}
          >
            <View style={{ opacity: isProActive() ? 1 : 0.5 }}>
              <SettingRow
                icon="infinite"
                title="Marching Ants Animation"
                description="Show moving dashed border animation on the upload button"
                value={marchingAntsEnabled}
                onValueChange={setMarchingAntsEnabled}
                isLocked={!isProActive()}
                onLockedPress={() => setShowPaywall(true)}
                badge={!isProActive() ? <ProPill /> : undefined}
                noIconBackground
              />
            </View>
          </Pressable>

          <Pressable 
            onPress={() => {
              if (!isProActive()) {
                setShowPaywall(true);
              }
            }}
            disabled={isProActive()}
          >
            <View className="bg-[#1A1D20] rounded-md p-4 mb-3" style={{ opacity: isProActive() ? 1 : 0.5 }}>
              <View className="flex-row items-center justify-between mb-3">
                <View className="flex-row items-center">
                  <Ionicons name="color-palette" size={17} color="#9CA3AF" style={{ marginRight: 12 }} />
                  <View>
                    <View className="flex-row items-center">
                      <Text className="text-white text-base font-bold mr-2">App Theme</Text>
                      {!isProActive() && <ProPill />}
                    </View>
                    <Text className="text-[#9CA3AF] text-sm">Customize the main action button</Text>
                  </View>
                </View>
                {!isProActive() && (
                  <Ionicons name="lock-closed" size={24} color={activeColor} />
                )}
              </View>
              
              <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-2" pointerEvents={isProActive() ? "auto" : "none"}>
                {HERO_THEMES.map((theme) => {
                  const isSelected = heroThemeId === theme.id;
                  const isLocked = !isProActive() && theme.id !== "rout-blue";
                  
                  return (
                    <Pressable
                      key={theme.id}
                      onPress={() => {
                        if (!isProActive()) {
                          setShowPaywall(true);
                          return;
                        }
                        if (isLocked) {
                          setShowPaywall(true);
                        } else {
                          setHeroThemeId(theme.id);
                          Haptics.selectionAsync();
                        }
                      }}
                      className={`mr-4 items-center ${isSelected ? 'opacity-100' : 'opacity-70'}`}
                      style={{ opacity: isLocked ? 0.5 : (isSelected ? 1 : 0.7) }}
                    >
                      <View 
                        style={{ 
                          width: 48, 
                          height: 48, 
                          borderRadius: 24, 
                          borderWidth: 2, 
                          borderColor: isSelected ? activeColor : 'transparent',
                          padding: 2,
                          marginBottom: 4,
                          position: 'relative'
                        }}
                      >
                        <LinearGradient
                          colors={theme.colors.gradient as [string, string, ...string[]]}
                          style={{ flex: 1, borderRadius: 20 }}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                        />
                        {isLocked && (
                          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
                            <Ionicons name="lock-closed" size={12} color="white" />
                          </View>
                        )}
                      </View>
                      <Text className={`text-xs ${isSelected ? 'font-bold' : 'text-[#9CA3AF]'}`} style={isSelected ? { color: activeColor } : {}}>
                        {theme.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          </Pressable>
        </ScrollView>
      </Animated.View>

      <ProPaywallModal
        visible={showPaywall}
        onClose={() => setShowPaywall(false)}
      />
    </SafeAreaView>
  );
}
