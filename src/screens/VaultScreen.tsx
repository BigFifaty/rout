import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  Modal,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Dimensions,
  Animated,
  PanResponder,
  useColorScheme,
  Easing,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import PlusIcon from "../../assets/plus.png";
import ApartmentsIcon from "../../assets/apartments-icon.png";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import { useVaultStore, VaultEntry, VaultFilter } from "../state/vault-store";
import { useTipHistoryStore } from "../state/tip-history-store";
import StatsScreen from "./StatsScreen";
import * as ImagePicker from "expo-image-picker";
import * as Clipboard from "expo-clipboard";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import * as Haptics from "expo-haptics";
import { useNavigation, useRoute, useFocusEffect } from "@react-navigation/native";
import { canAddVaultEntry } from "../utils/pro-gating";
import ProPaywallModal from "../components/ProPaywallModal";
import { useSettingsStore, isProActive, HERO_THEMES } from "../state/settings-store";
import AppLottie from "../components/ui/app-lottie";
import { openSingleAddressInMaps } from "../utils/maps";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

export default function VaultScreen() {
  const colorScheme = useColorScheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const route = useRoute();
  const { entries, addEntry, updateEntry, deleteEntry, searchEntries, filterEntries } =
    useVaultStore();
  const { getTipStats } = useTipHistoryStore();
  const isPro = isProActive(); // TESTFLIGHT OVERRIDE: Use global Pro check
  const { heroThemeId } = useSettingsStore();
  const effectiveThemeId = isPro ? heroThemeId : "rout-blue";
  const currentTheme = HERO_THEMES.find(t => t.id === effectiveThemeId) || HERO_THEMES[0];
  const activeColor = currentTheme.colors.iconGlow;
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<VaultFilter>("all");
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<VaultEntry | null>(null);
  const [viewingPhoto, setViewingPhoto] = useState<string | null>(null);
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const [showVaultSaveCheckmark, setShowVaultSaveCheckmark] = useState(false);
  const [vaultSaveCheckmarkNonce, setVaultSaveCheckmarkNonce] = useState(0);
  const [isSavingEntry, setIsSavingEntry] = useState(false);

  // Toast state for delete confirmation
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const toastOpacity = useRef(new Animated.Value(0)).current;

  // New state for address action modal (Route/Delete/Cancel)
  const [addressActionModal, setAddressActionModal] = useState<VaultEntry | null>(null);
  
  // Address Action Modal Animations (center pop-up style)
  const addressModalFadeAnim = useRef(new Animated.Value(0)).current;
  const addressModalScaleAnim = useRef(new Animated.Value(0.85)).current;

  // Handle Route action from address action modal
  const handleRouteAddress = async () => {
    if (!addressActionModal) return;
    
    const address = addressActionModal.addresses && addressActionModal.addresses.length > 0
      ? addressActionModal.addresses[0]
      : (addressActionModal.address || "");
    
    if (!address) {
      Alert.alert("Error", "No address found for this entry.");
      setAddressActionModal(null);
      return;
    }
    
    try {
      await openSingleAddressInMaps(address);
      setAddressActionModal(null);
    } catch (error) {
      Alert.alert("Error", "Could not open maps. Please try again.");
      setAddressActionModal(null);
    }
  };

  // Handle Delete action from address action modal
  const handleDeleteAddress = () => {
    if (!addressActionModal) return;
    
    Alert.alert(
      "Delete address?",
      "This will permanently delete this address from your Vault.",
      [
        { text: "Cancel", style: "cancel", onPress: () => setAddressActionModal(null) },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            deleteEntry(addressActionModal.id);
            showToast("Deleted");
            setAddressActionModal(null);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ]
    );
  };

  // Animate address action modal when it opens/closes
  useEffect(() => {
    if (addressActionModal !== null) {
      // Opening: animate fade in and scale up
      addressModalFadeAnim.setValue(0);
      addressModalScaleAnim.setValue(0.85);
      
      Animated.parallel([
        Animated.timing(addressModalFadeAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.spring(addressModalScaleAnim, {
          toValue: 1,
          tension: 100,
          friction: 8,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      // Closing: reset immediately without animation
      addressModalFadeAnim.setValue(0);
      addressModalScaleAnim.setValue(0.85);
    }
  }, [addressActionModal]);
  
  // Animation value for stats button scale
  const statsButtonScale = useRef(new Animated.Value(1.104)).current; // Start at the base scale
  
  // Animation value for Save button scale
  const saveButtonScale = useRef(new Animated.Value(1.104)).current; // Start at the base scale
  const saveButtonTextOpacity = useRef(new Animated.Value(1)).current; // For text fade out
  const saveButtonCheckOpacity = useRef(new Animated.Value(0)).current; // For checkmark fade in
  
  // Animation values for vault address cards scale
  const cardScales = useRef<{ [key: string]: Animated.Value }>({}).current;
  
  // Get or create animated value for a card
  const getCardScale = (entryId: string): Animated.Value => {
    if (!cardScales[entryId]) {
      cardScales[entryId] = new Animated.Value(1);
    }
    return cardScales[entryId];
  };
  
  // Animation values for filter buttons (for color transitions)
  const filterAnimations = useRef({
    all: new Animated.Value(0), // 0 = unselected, 1 = selected
    apartment: new Animated.Value(0),
    hotel: new Animated.Value(0),
  }).current;
  
  // Check for navigation params to open stats modal (from notification tap) or prefill form
  useFocusEffect(
    React.useCallback(() => {
      const params = route.params as { openStats?: boolean; prefillData?: any } | undefined;
      if (params?.openStats) {
        setShowStatsModal(true);
        // Clear the param so it doesn't open again on next focus
        navigation.setParams({ openStats: undefined } as any);
      }
      if (params?.prefillData) {
        const data = params.prefillData;
        setFormName(data.name || "");
        setFormAddresses(data.addresses || [""]);
        setFormGateCode(data.gateCode || "");
        setFormAptUnit(data.apartmentNumber || "");
        setFormNotes(data.notes || "");
        setFormCategory(data.category || "apartment");
        setEditingEntry(null);
        setShowAddModal(true);
        // Clear the param so it doesn't prefill again on next focus
        navigation.setParams({ prefillData: undefined } as any);
      }
    }, [route.params, navigation])
  );

  // Initialize animation values based on current activeFilter
  useEffect(() => {
    // Set initial values
    Object.keys(filterAnimations).forEach((key) => {
      filterAnimations[key as VaultFilter].setValue(key === activeFilter ? 1 : 0);
    });
  }, []); // Only run once on mount
  
  // Modal slide animation (from right)
  // Start off-screen to the right (will slide in from right)
  const modalSlideAnim = useRef(new Animated.Value(SCREEN_WIDTH)).current;
  const panX = useRef(new Animated.Value(0)).current;
  // Animated value for modal blur opacity (iOS only)
  const modalBlurOpacity = useRef(new Animated.Value(0)).current;

  // Pan responder for swipe left to dismiss
  // Only responds when swiping from the header area (top 100px)
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (evt) => {
        // Only respond if starting in the header area (top 100px)
        return evt.nativeEvent.pageY < 100;
      },
      onMoveShouldSetPanResponder: (_, gestureState) => {
        // Only respond to leftward horizontal swipes
        return Math.abs(gestureState.dx) > Math.abs(gestureState.dy) && gestureState.dx < -10;
      },
      onPanResponderGrant: () => {
        // Stop any ongoing animations to prevent glitches
        panX.stopAnimation(() => {
          panX.setValue(0);
        });
        modalSlideAnim.stopAnimation();
      },
      onPanResponderMove: (_, gestureState) => {
        // Only allow leftward swipes (negative dx)
        if (gestureState.dx < 0) {
          panX.setValue(gestureState.dx);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dx < -100) {
          // Swiped left enough to dismiss
          handleCloseModal();
        } else {
          // Snap back to original position smoothly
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

  // Form state
  const [formName, setFormName] = useState("");
  const [formAddresses, setFormAddresses] = useState<string[]>([""]);
  const [formGateCode, setFormGateCode] = useState("");
  const [formAptUnit, setFormAptUnit] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formPhotoUri, setFormPhotoUri] = useState<string | undefined>();
  const [formCategory, setFormCategory] = useState<VaultEntry["category"]>("apartment");

  // Refs for keyboard navigation
  const addressInputRef = useRef<TextInput>(null);
  const gateCodeInputRef = useRef<TextInput>(null);
  const aptUnitInputRef = useRef<TextInput>(null);
  const notesInputRef = useRef<TextInput>(null);

  const displayedEntries = searchQuery
    ? searchEntries(searchQuery)
    : filterEntries(activeFilter);

  const sortedEntries = [...displayedEntries].sort((a, b) => {
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });

  // For free users, limit to first 3 entries (only when not searching/filtering)
  const visibleEntries = isPro || searchQuery || activeFilter !== "all" 
    ? sortedEntries 
    : sortedEntries.slice(0, 3);
  const hasMoreEntries = !isPro && !searchQuery && activeFilter === "all" && sortedEntries.length >= 3;

  const handleOpenAddModal = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    
    // Check if free user has reached limit
    if (!isPro && entries.length >= 3) {
      setShowPaywall(true);
      return;
    }
    
    resetForm();
    setEditingEntry(null);
    setShowAddModal(true);
  };

  const handleEditEntry = (entry: VaultEntry) => {
    setFormName(entry.name);
    // Load all addresses (migrate legacy address field if needed)
    const addresses = entry.addresses && entry.addresses.length > 0 
      ? entry.addresses 
      : (entry.address ? [entry.address] : [""]);
    setFormAddresses(addresses.length > 0 ? addresses : [""]);
    setFormGateCode(entry.gateCodes[0] || "");
    setFormAptUnit("");
    setFormNotes(entry.notes);
    setFormPhotoUri(entry.photoUri);
    setFormCategory(entry.category);
    setEditingEntry(entry);
    setShowAddModal(true);
  };

  const handleCloseModal = (keepCheckmark?: boolean) => {
    // Reset panX first
    panX.setValue(0);
    // Reset card scale if editing an entry
    if (editingEntry && cardScales[editingEntry.id]) {
      cardScales[editingEntry.id].setValue(1);
    }
    // Reset Save button scale
    saveButtonScale.setValue(1.104);
    // Keep checkmark and hide text if keepCheckmark is true (for save action)
    if (!keepCheckmark) {
      saveButtonTextOpacity.setValue(1);
      saveButtonCheckOpacity.setValue(0);
      setShowVaultSaveCheckmark(false);
    }
    // If keepCheckmark is true, text stays hidden and checkmark stays visible until animation completes
    // Animate out to the right (off-screen)
    Animated.timing(modalSlideAnim, {
      toValue: SCREEN_WIDTH,
      duration: 300,
      useNativeDriver: true,
    }).start(() => {
      setShowAddModal(false);
      setIsSavingEntry(false);
      // Reset animation value for next open
      modalSlideAnim.setValue(SCREEN_WIDTH);
      panX.setValue(0);
      // Reset checkmark and text opacity after modal closes (always reset here, after animation completes)
      saveButtonCheckOpacity.setValue(0);
      saveButtonTextOpacity.setValue(1);
      setShowVaultSaveCheckmark(false);
    });
  };

  // Animate modal when showAddModal changes
  useEffect(() => {
    if (showAddModal) {
      // Reset panX
      panX.setValue(0);
      // Set initial position off-screen to the right
      modalSlideAnim.setValue(SCREEN_WIDTH);
      // Animate blur opacity (fade in)
      modalBlurOpacity.setValue(0);
      Animated.timing(modalBlurOpacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }).start();
      // Animate in from the right (to visible position) with spring for smoothness
      Animated.spring(modalSlideAnim, {
        toValue: 0,
        useNativeDriver: true,
        tension: 65,
        friction: 11,
      }).start();
    }
  }, [showAddModal]);

  const resetForm = () => {
    setFormName("");
    setFormAddresses([""]);
    setFormGateCode("");
    setFormAptUnit("");
    setFormNotes("");
    setFormPhotoUri(undefined);
    setFormCategory("apartment");
  };

  const handleSaveEntry = async () => {
    if (isSavingEntry) return;
    setIsSavingEntry(true);

    // Filter out empty addresses and trim
    const validAddresses = formAddresses
      .map((addr) => addr.trim())
      .filter((addr) => addr.length > 0);

    if (!formName.trim() || validAddresses.length === 0) {
      Alert.alert("Missing Info", "Please enter at least a name and one address.");
      setIsSavingEntry(false);
      return;
    }

    const gateCodes = formGateCode.trim() ? [formGateCode.trim()] : [];

    if (editingEntry) {
      // Editing existing entry - no gating needed
      updateEntry(editingEntry.id, {
        name: formName.trim(),
        addresses: validAddresses,
        gateCodes,
        notes: formNotes.trim(),
        photoUri: formPhotoUri,
        category: formCategory,
      });
    } else {
      // Adding new entry - check vault limit
      const canAdd = canAddVaultEntry(entries.length);
      if (!canAdd.canAdd) {
        setShowPaywall(true);
        setIsSavingEntry(false);
        return;
      }

      addEntry({
        name: formName.trim(),
        addresses: validAddresses,
        gateCodes,
        notes: formNotes.trim(),
        photoUri: formPhotoUri,
        category: formCategory,
      });
    }

    // Keep modal open briefly so the checkmark Lottie has time to play
    await new Promise((resolve) => setTimeout(resolve, 1300));

    // Close modal after delay but keep checkmark visible during close animation
    handleCloseModal(true);
    resetForm();
  };

  const handlePickPhoto = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: "images" as any,
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      setFormPhotoUri(result.assets[0].uri);
    }
  };

  const showToast = (message: string) => {
    setToastMessage(message);
    setToastVisible(true);
    Animated.sequence([
      Animated.timing(toastOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.delay(1500),
      Animated.timing(toastOpacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start(() => setToastVisible(false));
  };

  // Remove swipeable logic. New delete handler is in modal below.

  const handleFilterChange = (newFilter: VaultFilter) => {
    if (newFilter === activeFilter) return; // No change needed
    
    const previousFilter = activeFilter;
    
    // Update state immediately for visual feedback
    setActiveFilter(newFilter);
    
    // Animate color transitions: previous filter goes from selected (1) to unselected (0)
    // and new filter goes from unselected (0) to selected (1)
    Animated.parallel([
      // Transition previous selection from selected to unselected
      Animated.timing(filterAnimations[previousFilter], {
        toValue: 0,
        duration: 200,
        useNativeDriver: false, // Can't use native driver for color animations
      }),
      // Transition new selection from unselected to selected
      Animated.timing(filterAnimations[newFilter], {
        toValue: 1,
        duration: 200,
        useNativeDriver: false, // Can't use native driver for color animations
      }),
    ]).start();
  };

  const handleDeleteFromModal = async () => {
    if (!editingEntry) return;

    Alert.alert(
      "Delete entry?",
      "This will remove the location from Vault.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            deleteEntry(editingEntry.id);
            setShowAddModal(false);
            resetForm();
            showToast("Deleted");
          },
        },
      ]
    );
  };


  const handleCopyCode = async (code: string, e: any) => {
    e.stopPropagation();
    await Clipboard.setStringAsync(code);
    Alert.alert("Copied", `Code ${code} copied to clipboard`);
  };

  const handleViewPhoto = (photoUri: string, e: any) => {
    e.stopPropagation();
    setViewingPhoto(photoUri);
  };

  const filters: { label: string; value: VaultFilter; icon: string; text: string; squareColor: string }[] = [
    { label: "All", value: "all", icon: "apps", text: "All", squareColor: "#1A1A1A" }, // Dark grey
    { label: "Apartments", value: "apartment", icon: "custom", text: "Apartments", squareColor: "#1A1A1A" }, // Dark grey
    { label: "Hotels", value: "hotel", icon: "bed", text: "Hotels", squareColor: "#1A1A1A" }, // Dark grey
  ];

  return (
    <GestureHandlerRootView style={Platform.OS === "android" ? { flex: 1, width: "100%" } : { flex: 1 }}>
      <SafeAreaView 
        className="flex-1 bg-[#0F1112]" 
        edges={["top"]}
        style={Platform.OS === "android" ? { flex: 1, width: "100%" } : undefined}
      >
      {/* Header */}
      <View className="bg-[#0F1112] pt-8 pb-5 px-6">
        <View className="flex-row items-center justify-between mb-3">
          <View>
            <Text className="text-white text-3xl font-bold mb-1">Vault</Text>
            <Text className="text-[#9CA3AF] text-sm">
              {entries.length} saved location{entries.length !== 1 ? "s" : ""}
            </Text>
          </View>
          <View className="flex-row items-center gap-6">
            {/* Statistics Button */}
            <Pressable
              onPressIn={() => {
                // Scale down on press (15% less scale down: move 15% closer to original 1.104)
                // Distance from 0.9962 to 1.104 is 0.1078, 15% of that is 0.01617
                // So new scale = 0.9962 + 0.01617 = 1.01237
                Animated.spring(statsButtonScale, {
                  toValue: 1.01237, // Scale down slightly (15% less reduction)
                  useNativeDriver: true,
                  tension: 300,
                  friction: 10,
                }).start();
              }}
              onPressOut={async () => {
                // Open stats menu immediately without scaling back up
                await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setShowStatsModal(true);
              }}
              accessibilityLabel="Open stats"
              accessibilityRole="button"
            >
              <Animated.View
                className="flex-row items-center justify-center"
                style={{
                  paddingHorizontal: 11.7, // 50% more than 7.8 (7.8 * 1.5 = 11.7)
                  paddingVertical: 7.605, // 30% more than 5.85 (5.85 * 1.3 = 7.605)
                  backgroundColor: "#1A1A1A",
                  borderRadius: 10, // 10px rounded corners
                  transform: [{ scale: statsButtonScale }],
                }}
              >
                <View
                  style={{
                    backgroundColor: activeColor,
                    borderRadius: 6,
                    padding: 4,
                    marginRight: 6,
                  }}
                >
                  <Ionicons name="stats-chart" size={(18 * 1.3) * 0.7} color="#0F1112" />
                </View>
                <Text className="text-sm font-semibold" style={{ color: "#FFFFFF" }}>Stats</Text>
              </Animated.View>
            </Pressable>
            {/* "+ New" Button */}
            <Pressable
              onPress={handleOpenAddModal}
              style={{
                justifyContent: "center",
                alignItems: "center",
              }}
              accessible={true}
              accessibilityLabel="Add new location"
              accessibilityRole="button"
              className="active:opacity-90"
            >
              <Image
                source={PlusIcon}
                style={{ width: 28, height: 28 }}
                resizeMode="contain"
              />
            </Pressable>
          </View>
        </View>

        {/* Search Bar */}
        <View className="bg-white/5 border border-white/10 rounded-full px-4 py-3 flex-row items-center mb-3">
          <Ionicons name="search" size={18} color="#9CA3AF" />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search vault..."
            placeholderTextColor="#9CA3AF"
            className="flex-1 text-white text-base ml-3"
            keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
          />
          {searchQuery.length > 0 && (
            <Pressable onPress={() => setSearchQuery("")}>
              <Ionicons name="close-circle" size={18} color="#9CA3AF" />
            </Pressable>
          )}
        </View>

        {/* Filter Buttons - Centered and 50% Larger */}
        <View className="flex-row justify-center items-center" style={{ marginTop: 12 }}>
          {filters.map((filter, index) => {
            const isSelected = activeFilter === filter.value;
            const animValue = filterAnimations[filter.value];
            
            // Interpolate background color: lighter when selected
            const backgroundColor = animValue.interpolate({
              inputRange: [0, 1],
              outputRange: ["rgba(255, 255, 255, 0.05)", "rgba(255, 255, 255, 0.12)"], // Lighter when selected
            });
            
            // Interpolate border color: 0 = transparent, 1 = blue border for selected
            // (No longer used)
            // const borderColor = animValue.interpolate({
            //   inputRange: [0, 1],
            //   outputRange: ["transparent", "#6B9BD4"], // Blue border for selected
            // });
            
            // Interpolate border width: 0 = 0, 1 = 1.0
            // (No longer used)
            // const borderWidth = animValue.interpolate({
            //   inputRange: [0, 1],
            //   outputRange: [0, 1.0],
            // });
            
            // Interpolate icon color: 0 = dark grey (was background), 1 = light grey (was icon color)
            const iconColor = animValue.interpolate({
              inputRange: [0, 1],
              outputRange: ["#0F1112", "#4A4F58"], // Swapped: dark grey to light grey
            });
            
            // Square background color for icon (unique per filter)
            const squareBackgroundColor = filter.squareColor;
            
            // Interpolate shadow opacity: 0 = 0, 1 = 0.2
            const shadowOpacity = animValue.interpolate({
              inputRange: [0, 1],
              outputRange: [0, 0.2],
            });
            
            return (
                <Pressable
                key={filter.value}
                onPress={() => handleFilterChange(filter.value)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 12, // Increased from 8 for more rounded corners
                  marginHorizontal: 8,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                }}
                accessible={true}
                accessibilityLabel={filter.label}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
              >
                <Animated.View
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    top: 0,
                    bottom: 0,
                    borderRadius: 12, // Increased from 8 for more rounded corners
                    backgroundColor: backgroundColor,
                    // borderWidth and borderColor removed for borderless chips
                    shadowColor: activeColor,
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: shadowOpacity,
                    shadowRadius: 4,
                  }}
                />
                {/* Icon in rounded square */}
                <View style={{ 
                  width: 32,
                  height: 32,
                  borderRadius: 6,
                  backgroundColor: squareBackgroundColor,
                  justifyContent: "center",
                  alignItems: "center",
                  marginRight: 8,
                }}>
                <View style={{ position: "relative" }}>
                  {/* Icon color: darker grey when unselected (matches text) */}
                  <Animated.View
                    style={{
                      position: "absolute",
                      opacity: animValue.interpolate({
                        inputRange: [0, 1],
                        outputRange: [1, 0],
                      }),
                    }}
                  >
                    {filter.value === "apartment" ? (
                      <Image
                        source={ApartmentsIcon}
                        style={{ width: 18, height: 18, tintColor: "#6B7280" }}
                        resizeMode="contain"
                      />
                    ) : (
                      <Ionicons
                        name={filter.icon as any}
                        size={18}
                        color="#6B7280"
                      />
                    )}
                  </Animated.View>
                  {/* Icon color: white when selected (matches text) */}
                  <Animated.View
                    style={{
                      opacity: animValue.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0, 1],
                      }),
                    }}
                  >
                    {filter.value === "apartment" ? (
                      <Image
                        source={ApartmentsIcon}
                        style={{ width: 18, height: 18, tintColor: "#FFFFFF" }}
                        resizeMode="contain"
                      />
                    ) : (
                      <Ionicons
                        name={filter.icon as any}
                        size={18}
                        color="#FFFFFF"
                      />
                    )}
                  </Animated.View>
                </View>
                </View>
                {/* Text label */}
                <Animated.Text style={{
                  color: animValue.interpolate({
                    inputRange: [0, 1],
                    outputRange: ["#6B7280", "#FFFFFF"], // Lighter grey when unselected, white when selected
                  }),
                  fontSize: 14,
                  fontWeight: "600",
                }}>
                  {filter.text}
                </Animated.Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Entries List - 2×2 Bento Grid */}
      <ScrollView 
        className="flex-1 pt-1.25" 
        showsVerticalScrollIndicator={false}
        style={Platform.OS === "android" ? { flex: 1, width: "100%" } : undefined}
        contentContainerStyle={{
          paddingHorizontal: 12,
          ...(Platform.OS === "android" ? { flexGrow: 1 } : {}),
        }}
      >
        {visibleEntries.length === 0 && !hasMoreEntries ? (
          <View className="items-center justify-center py-20">
            <Ionicons name="folder-open-outline" size={64} color="#9CA3AF" />
            <Text className="text-[#9CA3AF] text-base mt-4 text-center">
              {searchQuery
                ? "No entries match your search"
                : activeFilter !== "all"
                ? "No saved locations match this filter"
                : "No saved locations yet"}
            </Text>
            <Text className="text-[#9CA3AF]/60 text-sm mt-2 text-center px-8">
              {searchQuery
                ? "Try a different search term"
                : activeFilter !== "all"
                ? "Try a different filter or add new locations"
                : "Tap New to save apartments, gate codes, and delivery notes"}
            </Text>
          </View>
        ) : (
          <>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            {visibleEntries.map((entry) => {
            const hasPhoto = !!entry.photoUri;
            const hasCodes = entry.gateCodes.length > 0;
            // Calculate card dimensions for 2-column grid
            const cardWidth = (SCREEN_WIDTH - 24 - 12) / 2; // Screen width - padding (12*2) - gap (12) / 2 columns
            const cardHeight = 186; // Fixed height cards (196px reduced by 5%)


            // Get category display text
            const getCategoryText = (category: string): string => {
              return category.charAt(0).toUpperCase() + category.slice(1).toLowerCase();
            };

            return (
                <Pressable
                  key={entry.id}
                  onPress={async () => {
                    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    const scale = getCardScale(entry.id);
                    // Open edit modal immediately (30% faster)
                    handleEditEntry(entry);
                    // Scale down animation (runs in parallel)
                    Animated.spring(scale, {
                      toValue: 0.97012, // Scale down slightly (40% less reduction again)
                      useNativeDriver: true,
                      tension: 430, // Increased from 300 (30% faster: 300 * 1.43 ≈ 430)
                      friction: 10,
                    }).start();
                  }}
                  onLongPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    // Reset animations before opening
                    addressModalFadeAnim.setValue(0);
                    addressModalScaleAnim.setValue(0.85);
                    setAddressActionModal(entry);
                  }}
                  delayLongPress={300}
                  style={{ width: cardWidth, height: cardHeight, marginBottom: 0 }}
                >
                <Animated.View 
                  style={{ 
                    width: "100%",
                    height: "100%",
                    borderRadius: 4,
                    overflow: "hidden",
                    borderWidth: 1,
                    borderColor: "#1F1F1F",
                    transform: [{ scale: getCardScale(entry.id) }],
                    shadowColor: "#000",
                    shadowOffset: { width: 0, height: 4 },
                    shadowOpacity: 0.3,
                    shadowRadius: 8,
                    elevation: 8,
                  }}
                >
                  {/* Background Image or Placeholder */}
                  {hasPhoto ? (
                    <Image
                      source={{ uri: entry.photoUri }}
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        width: "100%",
                        height: "100%",
                      }}
                      resizeMode="cover"
                    />
                  ) : (
                    <View
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        backgroundColor: "rgba(255, 255, 255, 0.05)",
                        justifyContent: "center",
                        alignItems: "center",
                        paddingBottom: 20,
                      }}
                    >
                      {entry.category === "apartment" ? (
                        <Image
                          source={ApartmentsIcon}
                          style={{
                            width: 60,
                            height: 60,
                            opacity: 0.2,
                            tintColor: activeColor,
                            transform: [{ translateY: -5 }],
                          }}
                          resizeMode="contain"
                        />
                      ) : (
                        <Ionicons
                          name={entry.category === "hotel" ? "bed" : "business"}
                          size={48}
                          color={activeColor}
                          style={{ opacity: 0.2, transform: [{ translateY: -5 }] }}
                        />
                      )}
                    </View>
                  )}

                  {/* Location Type Chip - Top Left */}
                  <View
                    style={{
                      position: "absolute",
                      top: 12,
                      left: 12,
                      backgroundColor: "rgba(42, 42, 42, 0.9)",
                      borderRadius: 2,
                      paddingHorizontal: 4,
                      paddingVertical: 3,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 8.25,
                        fontWeight: "700",
                        color: "#9CA3AF",
                      }}
                    >
                      {getCategoryText(entry.category)}
                    </Text>
                  </View>

                  {/* Footer Overlay - Bottom */}
                  {Platform.OS === "ios" ? (
                    <BlurView
                      intensity={15}
                      tint="dark"
                      style={{
                        position: "absolute",
                        bottom: 0,
                        left: 0,
                        right: 0,
                        backgroundColor: "rgba(0, 0, 0, 0.35)",
                        paddingHorizontal: 8.4,
                        paddingTop: 16,
                        paddingBottom: 12,
                      }}
                    >
                      <View>
                        {/* Name */}
                        <Text
                          style={{
                            fontSize: 12.88,
                            fontWeight: "700",
                            color: "#FFFFFF",
                            marginBottom: 4,
                          }}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {entry.name}
                        </Text>
                        {/* Address and Gate Code Chip on same line */}
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                          <Text
                            style={{
                              fontSize: 9.1,
                              color: "#9CA3AF",
                              flex: 1,
                              marginRight: 8,
                            }}
                            numberOfLines={1}
                            ellipsizeMode="tail"
                          >
                            {entry.addresses && entry.addresses.length > 0 
                              ? entry.addresses[0] 
                              : (entry.address || "")}
                          </Text>
                          {/* Gate Code Chip */}
                          <View
                            style={{
                              backgroundColor: hasCodes ? activeColor : "#2A2A2A",
                              borderRadius: 1.5,
                              paddingHorizontal: 4.83,
                              paddingVertical: 3.45,
                              shadowColor: "#000",
                              shadowOffset: { width: 0, height: 2 },
                              shadowOpacity: 0.2,
                              shadowRadius: 4,
                              elevation: 4,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 9.49,
                                fontWeight: hasCodes ? "900" : "400",
                                color: hasCodes ? "#0F1112" : "#6B7280",
                              }}
                            >
                              {hasCodes ? entry.gateCodes[0] : "No code"}
                            </Text>
                          </View>
                        </View>
                      </View>
                    </BlurView>
                  ) : (
                    <View
                      style={{
                        position: "absolute",
                        bottom: 0,
                        left: 0,
                        right: 0,
                        backgroundColor: "rgba(0, 0, 0, 0.35)",
                        paddingHorizontal: 8.4,
                        paddingTop: 16,
                        paddingBottom: 12,
                      }}
                    >
                      <View>
                        {/* Name */}
                        <Text
                          style={{
                            fontSize: 12.88,
                            fontWeight: "700",
                            color: "#FFFFFF",
                            marginBottom: 4,
                          }}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {entry.name}
                        </Text>
                        {/* Address and Gate Code Chip on same line */}
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                          <Text
                            style={{
                              fontSize: 9.1,
                              color: "#9CA3AF",
                              flex: 1,
                              marginRight: 8,
                            }}
                            numberOfLines={1}
                            ellipsizeMode="tail"
                          >
                            {entry.addresses && entry.addresses.length > 0 
                              ? entry.addresses[0] 
                              : (entry.address || "")}
                          </Text>
                          {/* Gate Code Chip */}
                          <View
                            style={{
                              backgroundColor: hasCodes ? activeColor : "#2A2A2A",
                              borderRadius: 2,
                              paddingHorizontal: 4.83,
                              paddingVertical: 3.45,
                              shadowColor: "#000",
                              shadowOffset: { width: 0, height: 2 },
                              shadowOpacity: 0.2,
                              shadowRadius: 4,
                              elevation: 4,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 9.49,
                                fontWeight: hasCodes ? "900" : "400",
                                color: hasCodes ? "#0F1112" : "#6B7280",
                              }}
                            >
                              {hasCodes ? entry.gateCodes[0] : "No code"}
                            </Text>
                          </View>
                        </View>
                      </View>
                    </View>
                  )}
                </Animated.View>
                </Pressable>
            );
          })}
          
          {/* Locked card for free users with 3+ entries */}
          {hasMoreEntries && (
            <Pressable
              onPress={() => setShowPaywall(true)}
              style={{ 
                width: (SCREEN_WIDTH - 24 - 12) / 2,
                height: 186,
                marginBottom: 0,
              }}
              className="active:opacity-70"
            >
              <View 
                style={{ 
                  width: "100%",
                  height: "100%",
                  backgroundColor: "#1A1B1D",
                  borderRadius: 16,
                  padding: 16,
                  borderWidth: 1,
                  borderColor: activeColor,
                  borderStyle: "dashed",
                  justifyContent: "center",
                  alignItems: "center",
                  shadowColor: "#000",
                  shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: 0.3,
                  shadowRadius: 8,
                  elevation: 8,
                }}
              >
                <Ionicons name="lock-closed" size={32} color={activeColor} />
                <Text className="text-white text-lg font-bold mt-3 mb-2 text-center">
                  Upgrade to Pro
                </Text>
                <Text className="text-[#9CA3AF] text-sm text-center px-2">
                  Free users can save up to 3 locations. Upgrade to Pro for unlimited vault entries.
                </Text>
              </View>
            </Pressable>
          )}
          </View>
          </>
        )}
        <View className="h-3" />
      </ScrollView>

      {/* Add/Edit Modal */}
      <Modal
        visible={showAddModal}
        animationType="none"
        transparent={true}
        onRequestClose={() => handleCloseModal()}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(0, 0, 0, 0.2)",
          }}
        >
          {Platform.OS === "ios" ? (
            <Animated.View
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                opacity: modalBlurOpacity,
              }}
            >
              <BlurView intensity={20} tint="dark" style={{ flex: 1 }} />
            </Animated.View>
          ) : null}
          <Pressable
            style={{ flex: 1 }}
            onPress={() => handleCloseModal()}
          />
          <Animated.View
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              width: SCREEN_WIDTH,
              height: SCREEN_HEIGHT,
              transform: [
                { translateX: Animated.add(modalSlideAnim, panX) },
              ],
            }}
            {...panResponder.panHandlers}
          >
            <Pressable
              style={{ flex: 1 }}
              onPress={() => handleCloseModal()}
            />
            <Animated.View
              style={{
                position: "absolute",
                top: insets.top + 60, // Start just above buttons
                left: 0,
                right: 0,
                bottom: 0,
                width: SCREEN_WIDTH,
                transform: [
                  { translateX: Animated.add(modalSlideAnim, panX) },
                ],
              }}
            >
              <Pressable
                style={{ flex: 1 }}
                onPress={(e) => e.stopPropagation()}
              >
                  <KeyboardAvoidingView
                    behavior={Platform.OS === "ios" ? "padding" : "height"}
                    style={{ flex: 1 }}
                  >
                    {Platform.OS === "ios" ? (
                      <BlurView intensity={80} tint="dark" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
                    ) : null}
                    <View
                      style={{
                        backgroundColor: "#0F1112",
                        flex: 1,
                        position: "relative",
                        borderTopLeftRadius: 24,
                        borderTopRightRadius: 24,
                        overflow: "hidden",
                      }}
                    >
                    {/* Modal Header - Swipe down area */}
                    <View 
                      className="pb-4 px-6"
                      style={{ paddingTop: 16 }}
                      {...panResponder.panHandlers}
                    >
                      <View className="flex-row items-center justify-between">
                        {/* Close button on left */}
                        <Pressable
                          onPress={() => handleCloseModal()}
                          className="items-center justify-center active:opacity-70"
                          accessibilityLabel="Close"
                          accessibilityRole="button"
                        >
                          <Ionicons name="chevron-back" size={25} color="#FFFFFF" />
                        </Pressable>
                        {/* Trash button on right (only for Edit) */}
                        {editingEntry ? (
                          <Pressable
                            onPress={handleDeleteFromModal}
                            className="bg-white/5 rounded-md w-11 h-11 items-center justify-center active:opacity-70"
                            accessibilityLabel="Delete entry"
                            accessibilityRole="button"
                          >
                            <Ionicons name="trash" size={20} color="#9CA3AF" />
                          </Pressable>
                        ) : (
                          <View className="w-11" />
                        )}
                      </View>
                    </View>

                  <ScrollView 
                    className="flex-1 px-6 pt-6" 
                    showsVerticalScrollIndicator={false}
                    style={Platform.OS === "android" ? { flex: 1, width: "100%" } : undefined}
                    contentContainerStyle={{
                      paddingBottom: 100,
                      ...(Platform.OS === "android" ? { flexGrow: 1 } : {}),
                    }}
                  >
                    {/* Row 1: Name (60%) + Category chips (40%) right-aligned */}
                    <View className="flex-row gap-3 mb-3.5" style={{ flexWrap: "nowrap" }}>
                      <View style={{ flex: 0.6, minWidth: 0, flexShrink: 1 }}>
                        <Text className="text-[#9CA3AF] font-bold mb-2" style={{ fontSize: 15.6 }}>Name</Text>
                        <TextInput
                          value={formName}
                          onChangeText={setFormName}
                          placeholder="Name"
                          placeholderTextColor="#7A7F8A"
                          className="bg-white/5 rounded-md px-4 py-3 text-white text-base"
                          style={{ minWidth: 0, flexShrink: 1 }}
                          returnKeyType="next"
                          onSubmitEditing={() => addressInputRef.current?.focus()}
                          keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
                        />
                      </View>
                      <View style={{ flex: 0.4, minWidth: 0, flexShrink: 1, alignItems: "center" }}>
                        <Text className="text-[#9CA3AF] font-bold mb-2" style={{ fontSize: 15.6 }}>Category</Text>
                        <View style={{ width: "100%", gap: 6 }}>
                          {/* Row 1 */}
                          <View className="flex-row" style={{ gap: 6, marginBottom: 6 }}>
                            {(["apartment", "hotel"] as const).map((cat) => (
                              <Pressable
                                key={cat}
                                onPress={() => setFormCategory(cat)}
                                className={`rounded-md py-2 px-3 items-center justify-center ${
                                  formCategory === cat
                                    ? ""
                                    : "bg-white/5"
                                }`}
                                style={{
                                  flex: 1,
                                  ...(formCategory === cat ? { backgroundColor: activeColor } : {})
                                }}
                              >
                                <Text
                                  className={`text-xs font-bold text-center ${
                                    formCategory === cat ? "text-[#0F1112]" : "text-[#9CA3AF]"
                                  }`}
                                  numberOfLines={1}
                                  adjustsFontSizeToFit={true}
                                  minimumFontScale={0.7}
                                >
                                  {cat.charAt(0).toUpperCase() + cat.slice(1)}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                          {/* Row 2 */}
                          <View className="flex-row" style={{ gap: 6 }}>
                            {(["business", "other"] as const).map((cat) => (
                              <Pressable
                                key={cat}
                                onPress={() => setFormCategory(cat)}
                                className={`rounded-md py-2 px-3 items-center justify-center ${
                                  formCategory === cat
                                    ? ""
                                    : "bg-white/5"
                                }`}
                                style={{
                                  flex: 1,
                                  ...(formCategory === cat ? { backgroundColor: activeColor } : {})
                                }}
                              >
                                <Text
                                  className={`text-xs font-bold text-center ${
                                    formCategory === cat ? "text-[#0F1112]" : "text-[#9CA3AF]"
                                  }`}
                                  numberOfLines={1}
                                  adjustsFontSizeToFit={true}
                                  minimumFontScale={0.7}
                                >
                                  {cat.charAt(0).toUpperCase() + cat.slice(1)}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        </View>
                      </View>
                    </View>

                    {/* Row 2: Addresses (multiple) */}
                    <View className="mb-3.5">
                      <Text className="text-[#9CA3AF] font-bold mb-2" style={{ fontSize: 15.6 }}>Address{formAddresses.length > 1 ? "es" : ""}</Text>
                      {formAddresses.map((address, index) => (
                        <View key={index} className="mb-2">
                          <View className="flex-row items-center bg-white/5 rounded-md px-4 py-3">
                            <Ionicons name="location" size={18} color={activeColor} style={{ marginRight: 8 }} />
                            <TextInput
                              value={address}
                              onChangeText={(text) => {
                                const newAddresses = [...formAddresses];
                                newAddresses[index] = text;
                                setFormAddresses(newAddresses);
                              }}
                              placeholder={`Address ${index + 1}`}
                              placeholderTextColor="#7A7F8A"
                              className="flex-1 text-white text-base"
                              style={{ minWidth: 0, flexShrink: 1 }}
                              returnKeyType={index === formAddresses.length - 1 ? "next" : "done"}
                              onSubmitEditing={() => {
                                if (index === formAddresses.length - 1) {
                                  gateCodeInputRef.current?.focus();
                                }
                              }}
                              keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
                            />
                            {formAddresses.length > 1 && (
                              <Pressable
                                onPress={() => {
                                  const newAddresses = formAddresses.filter((_, i) => i !== index);
                                  setFormAddresses(newAddresses.length > 0 ? newAddresses : [""]);
                                }}
                                className="ml-2 p-1"
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                              >
                                <Ionicons name="close-circle" size={20} color="#9CA3AF" />
                              </Pressable>
                            )}
                          </View>
                        </View>
                      ))}
                      <Pressable
                        onPress={() => {
                          setFormAddresses([...formAddresses, ""]);
                        }}
                        className="flex-row items-center mt-2"
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="add-circle-outline" size={20} color={activeColor} style={{ marginRight: 8 }} />
                        <Text style={{ color: activeColor, fontSize: 15 }}>Add Address</Text>
                      </Pressable>
                    </View>

                    {/* Row 3: Gate Code (50%) + Apt/Unit (50%) */}
                    <View className="flex-row gap-3 mb-3.5" style={{ flexWrap: "nowrap" }}>
                      <View style={{ flex: 0.5, minWidth: 0, flexShrink: 1 }}>
                        <View className="bg-white/5 rounded-md px-4 py-3 flex-row items-center">
                          <Text className="text-white text-base" style={{ marginRight: 8 }}>Gate Code</Text>
                          <TextInput
                            ref={gateCodeInputRef}
                            value={formGateCode}
                            onChangeText={setFormGateCode}
                            placeholder=""
                            placeholderTextColor="#7A7F8A"
                            maxLength={6}
                            className="flex-1 text-base"
                            style={{ minWidth: 0, flexShrink: 1, textAlign: 'right', color: activeColor }}
                            returnKeyType="next"
                            onSubmitEditing={() => aptUnitInputRef.current?.focus()}
                            keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
                          />
                        </View>
                      </View>
                      <View style={{ flex: 0.5, minWidth: 0, flexShrink: 1 }}>
                        <View className="bg-white/5 rounded-md px-4 py-3 flex-row items-center">
                          <Text className="text-white text-base" style={{ marginRight: 8 }}>Apt/Unit</Text>
                          <TextInput
                            ref={aptUnitInputRef}
                            value={formAptUnit}
                            onChangeText={setFormAptUnit}
                            placeholder=""
                            placeholderTextColor="#7A7F8A"
                            className="flex-1 text-base"
                            style={{ minWidth: 0, flexShrink: 1, textAlign: 'right', color: activeColor }}
                            returnKeyType="next"
                            onSubmitEditing={() => notesInputRef.current?.focus()}
                            keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
                          />
                        </View>
                      </View>
                    </View>

                    {/* Row 4: Notes multiline (auto-grow) with minHeight, full-width */}
                    <View className="mb-3.5">
                      <TextInput
                        ref={notesInputRef}
                        value={formNotes}
                        onChangeText={setFormNotes}
                        placeholder="Notes"
                        placeholderTextColor="#7A7F8A"
                        multiline
                        textAlignVertical="top"
                        keyboardAppearance={colorScheme === "dark" ? "dark" : "light"}
                        className="bg-white/5 rounded-md px-4 py-3 text-white text-base"
                        style={{ minHeight: 80 }}
                        returnKeyType="done"
                      />
                    </View>

                    {/* Row 5: Small "Add Photo" tile row (square button + label) */}
                    <View className="mb-3.5">
                      <Text className="text-[#9CA3AF] font-bold mb-2" style={{ fontSize: 15.6 }}>Photo</Text>
                      {formPhotoUri ? (
                        <View className="relative">
                          <Image
                            source={{ uri: formPhotoUri }}
                            className="w-full h-48 rounded-md"
                            resizeMode="cover"
                          />
                          <Pressable
                            onPress={() => setFormPhotoUri(undefined)}
                            className="absolute top-2 right-2 bg-[#0F1112]/80 rounded-full p-2"
                          >
                            <Ionicons name="close" size={20} color={activeColor} />
                          </Pressable>
                        </View>
                      ) : (
                        <Pressable
                          onPress={handlePickPhoto}
                          className="bg-white/5 rounded-md items-center justify-center active:opacity-60"
                          style={{ width: 120, height: 120 }}
                        >
                          <Ionicons name="image-outline" size={32} color="#FFFFFF" />
                          <Text className="text-white text-xs font-medium mt-1">Add Photo</Text>
                        </Pressable>
                      )}
                    </View>
                  </ScrollView>

                  {/* Sticky Footer */}
                  <View className="absolute bottom-0 left-0 right-0 bg-[#0F1112] px-6 pt-4" style={{ bottom: 12, paddingBottom: 60 }}>
                    <View className="items-center">
                      <Animated.View
                        style={{
                          transform: [{ scale: saveButtonScale }],
                        }}
                      >
                        <Pressable
                          onPressIn={() => {
                            if (isSavingEntry) return;
                            setShowVaultSaveCheckmark(true);
                            setVaultSaveCheckmarkNonce((n: number) => n + 1);
                            setTimeout(() => {
                              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                            }, 600);
                            // Scale down on press (30% faster animation) with text to checkmark transition
                            Animated.parallel([
                              Animated.spring(saveButtonScale, {
                                toValue: 1.01237, // Scale down slightly (15% less reduction)
                                useNativeDriver: true,
                                tension: 430, // Increased from 300 (30% faster: 300 * 1.43 ≈ 430)
                                friction: 10,
                              }),
                              Animated.timing(saveButtonTextOpacity, {
                                toValue: 0,
                                duration: 150, // Fast fade out
                                useNativeDriver: true,
                              }),
                              Animated.timing(saveButtonCheckOpacity, {
                                toValue: 1,
                                duration: 150, // Fast fade in
                                useNativeDriver: true,
                              }),
                            ]).start();
                          }}
                          onPressOut={async () => {
                            if (isSavingEntry) return;
                            // Save immediately after checkmark appears (menu will close with checkmark visible)
                            await handleSaveEntry();
                          }}
                          disabled={isSavingEntry}
                          className="rounded-xl items-center justify-center"
                          style={{ paddingHorizontal: 100, paddingTop: 26, paddingBottom: 26, backgroundColor: activeColor }}
                        >
                          <Animated.View style={{ position: 'absolute', opacity: saveButtonTextOpacity }}>
                            <Text className="font-bold" style={{ fontSize: 21, color: '#1A1A1A' }}>Save</Text>
                          </Animated.View>
                          <Animated.View style={{ position: 'absolute', opacity: saveButtonCheckOpacity }}>
                            {showVaultSaveCheckmark && (
                              <AppLottie
                                key={vaultSaveCheckmarkNonce}
                                source={require("../../assets/lotties/checkmark.json")}
                                size={42.5}
                                loop={false}
                                autoPlay={true}
                              />
                            )}
                          </Animated.View>
                        </Pressable>
                      </Animated.View>
                    </View>
                  </View>
                </View>
              </KeyboardAvoidingView>
            </Pressable>
            </Animated.View>
          </Animated.View>
        </View>
      </Modal>

      {/* Photo Viewer Modal */}
      <Modal
        visible={!!viewingPhoto}
        transparent
        animationType="fade"
        onRequestClose={() => setViewingPhoto(null)}
      >
        <View className="flex-1 bg-black">
          <SafeAreaView className="flex-1">
            <Pressable
              onPress={() => setViewingPhoto(null)}
              className="absolute top-12 right-6 z-10 bg-black/50 rounded-full p-3"
            >
              <Ionicons name="close" size={28} color="white" />
            </Pressable>
            {viewingPhoto && (
              <Image
                source={{ uri: viewingPhoto }}
                style={{ width: SCREEN_WIDTH, height: SCREEN_HEIGHT }}
                resizeMode="contain"
              />
            )}
          </SafeAreaView>
        </View>
      </Modal>

      {/* Toast Notification */}
      {toastVisible && (
        <Animated.View
          style={{
            position: "absolute",
            bottom: insets.bottom + 20,
            left: 0,
            right: 0,
            opacity: toastOpacity,
            alignItems: "center",
            paddingHorizontal: 20,
          }}
        >
          {Platform.OS === "ios" ? (
            <BlurView intensity={80} tint="dark" style={{ borderRadius: 20, overflow: "hidden" }}>
              <View
                style={{
                  backgroundColor: "rgba(18, 24, 18, 0.6)",
                  borderWidth: 1,
                  borderColor: `${activeColor}1F`,
                  borderRadius: 20,
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  flexDirection: "row",
                  alignItems: "center",
                }}
              >
                <Ionicons name="checkmark-circle" size={20} color={activeColor} />
                <Text className="text-sm font-bold ml-2" style={{ color: activeColor }}>
                  {toastMessage}
                </Text>
              </View>
            </BlurView>
          ) : (
            <View
              style={{
                backgroundColor: "rgba(18, 24, 18, 0.85)",
                borderWidth: 1,
                borderColor: `${activeColor}1F`,
                borderRadius: 20,
                paddingHorizontal: 16,
                paddingVertical: 12,
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              <Ionicons name="checkmark-circle" size={20} color={activeColor} />
              <Text className="text-sm font-bold ml-2" style={{ color: activeColor }}>
                {toastMessage}
              </Text>
            </View>
          )}
        </Animated.View>
      )}
      </SafeAreaView>
      <StatsScreen 
        visible={showStatsModal} 
        onClose={() => {
          setShowStatsModal(false);
          // Reset button scale when modal closes
          statsButtonScale.setValue(1.104);
        }} 
      />
      <ProPaywallModal
        visible={showPaywall}
        onClose={() => setShowPaywall(false)}
      />
    {/* Address Action Modal (Route/Delete/Cancel) */}
    <Modal
      visible={addressActionModal !== null}
      transparent={true}
      animationType="none"
      onRequestClose={() => setAddressActionModal(null)}
    >
      <Animated.View
        style={{
          flex: 1,
          backgroundColor: "rgba(0, 0, 0, 0.5)",
          justifyContent: "center",
          alignItems: "center",
          opacity: addressModalFadeAnim,
        }}
      >
        <Pressable
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
          onPress={() => setAddressActionModal(null)}
        />
        <Animated.View
          style={{
            backgroundColor: "#1A1B1D",
            borderRadius: 16,
            padding: 20,
            width: SCREEN_WIDTH - 64,
            maxWidth: 400,
            transform: [{ scale: addressModalScaleAnim }],
          }}
        >
          <Text className="text-white font-semibold text-lg mb-4 text-center">Address Options</Text>
          
          <Pressable
            onPress={handleRouteAddress}
            className="flex-row items-center justify-center py-4 mb-3 rounded-lg active:opacity-70"
            style={{ backgroundColor: "rgba(255, 255, 255, 0.05)" }}
          >
            <Ionicons name="navigate" size={20} color="#9CA3AF" style={{ marginRight: 8 }} />
            <Text className="text-white font-medium">Route</Text>
          </Pressable>
          
          <Pressable
            onPress={handleDeleteAddress}
            className="flex-row items-center justify-center py-4 mb-3 rounded-lg active:opacity-70"
            style={{ backgroundColor: "rgba(255, 255, 255, 0.05)" }}
          >
            <Ionicons name="trash-outline" size={20} color="#9CA3AF" style={{ marginRight: 8 }} />
            <Text className="text-white font-medium">Delete</Text>
          </Pressable>
          
          <Pressable
            onPress={() => setAddressActionModal(null)}
            className="flex-row items-center justify-center py-4 rounded-lg active:opacity-70"
            style={{ backgroundColor: "rgba(255, 255, 255, 0.05)" }}
          >
            <Text className="text-[#9CA3AF] font-medium">Cancel</Text>
          </Pressable>
        </Animated.View>
      </Animated.View>
    </Modal>
    </GestureHandlerRootView>
  );
}
