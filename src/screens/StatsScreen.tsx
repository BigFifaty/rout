import React, { useMemo, useEffect, useRef } from "react";
import { View, Text, Pressable, ScrollView, Dimensions, Modal, Animated, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTipHistoryStore, LeaderboardEntry } from "../state/tip-history-store";
import { useVaultStore } from "../state/vault-store";
import { useDeliveryStore } from "../state/delivery-store";
import { useMileageStore } from "../state/mileage-store";
import { useSettingsStore, isProActive, HERO_THEMES } from "../state/settings-store";
import { useShiftStore } from "../state/shift-store";
import { getTodayMiles, getWeeklyMiles, getStartOfDay } from "../utils/stats-analytics";
import { useNavigation } from "@react-navigation/native";
import * as Haptics from "expo-haptics";
import Svg, { Circle, Path, Polyline } from "react-native-svg";
import { openSingleAddressInMaps } from "../utils/maps";
import ProPaywallModal from "../components/ProPaywallModal";
import { isToday } from "date-fns";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

// Format money helper
const formatMoney = (n: number | null | undefined): string => {
  if (n === null || n === undefined) return "N/A";
  return `$${Number(n).toFixed(2)}`;
};

// Format money without cents helper
const formatMoneyNoCents = (n: number | null | undefined): string => {
  if (n === null || n === undefined) return "N/A";
  return `$${Math.round(Number(n))}`;
};

// Format date/time helper
const formatDateTime = (timestamp: number): string => {
  const date = new Date(timestamp);
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const ampm = hours >= 12 ? "PM" : "AM";
  const displayHours = hours % 12 || 12;
  const displayMinutes = minutes.toString().padStart(2, "0");
  return `${month}/${day} ${displayHours}:${displayMinutes} ${ampm}`;
};

// Format duration helper (milliseconds to hours:minutes)
const formatDuration = (ms: number): string => {
  const hours = Math.floor(ms / (60 * 60 * 1000));
  const minutes = Math.floor((ms % (60 * 60 * 1000)) / (60 * 1000));
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
};

// Circular Progress Component
const CircularProgress: React.FC<{ percentage: number; size?: number; strokeWidth?: number }> = ({ 
  percentage, 
  size = 50, 
  strokeWidth = 4 
}) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = (percentage / 100) * circumference;
  const offset = circumference - progress;
  
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        {/* Background circle */}
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="#1A1A1A"
          strokeWidth={strokeWidth}
          fill="transparent"
        />
        {/* Progress circle */}
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="#6B9BD4"
          strokeWidth={strokeWidth}
          fill="transparent"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
    </View>
  );
};

// Helper to parse hex to rgb
const hexToRgb = (hex: string) => {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16)
  } : { r: 107, g: 155, b: 212 }; // Default blue
};

const hexToRgba = (hex: string, alpha: number) => {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

// Helper function to get bar color based on rank (0 = weakest, highest = strongest)
const getBarColor = (rank: number, totalBars: number, targetColor: string = "#6B9BD4"): string => {
  if (totalBars === 0) return targetColor;
  
  // Normalize rank to 0-1 (0 = weakest, 1 = strongest)
  const normalizedRank = totalBars > 1 ? rank / (totalBars - 1) : 1;
  
  // Color gradient from darkest grey/desaturated blue to target color
  // Weakest (rank 0): #6B7280 (grey)
  // Strongest (rank 1): targetColor
  
  // Interpolate between grey and target color
  const greyR = 107; // #6B7280
  const greyG = 114;
  const greyB = 128;
  
  const { r: blueR, g: blueG, b: blueB } = hexToRgb(targetColor);
  
  const r = Math.round(greyR + (blueR - greyR) * normalizedRank);
  const g = Math.round(greyG + (blueG - greyG) * normalizedRank);
  const b = Math.round(greyB + (blueB - greyB) * normalizedRank);
  
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
};

// Bar Component for BarChart
const Bar: React.FC<{ item: { day: string; avgTip: number; count: number }; maxValue: number; chartHeight: number; barWidth: number; index: number; rank: number; totalBars: number; color?: string }> = ({ item, maxValue, chartHeight, barWidth, index, rank, totalBars, color }) => {
  const height = item.count > 0 ? (item.avgTip / maxValue) * chartHeight : 0;
  const opacity = item.count > 0 ? 1 : 0.35;
  const barAnim = useRef(new Animated.Value(0)).current;
  const barColor = getBarColor(rank, totalBars, color);
  
  useEffect(() => {
    Animated.spring(barAnim, {
      toValue: height,
      useNativeDriver: false,
      tension: 50,
      friction: 7,
      delay: index * 30,
    }).start();
  }, []);
  
  return (
    <View style={{ flex: 1, alignItems: "center", marginHorizontal: 2 }}>
      {item.count > 0 ? (
        <View style={{ alignItems: "center", width: "100%" }}>
          <Text className="text-xs font-bold mb-1" style={{ fontSize: 10, color: barColor }}>
            {formatMoney(item.avgTip)}
          </Text>
          <Animated.View
            style={{
              width: barWidth - 4,
              height: barAnim,
              backgroundColor: barColor,
              opacity: opacity,
              borderRadius: 4,
              borderTopLeftRadius: 4,
              borderTopRightRadius: 4,
            }}
          />
        </View>
      ) : (
        <View style={{ alignItems: "center", width: "100%" }}>
          <Text className="text-[#9CA3AF] text-xs" style={{ fontSize: 10, opacity: 0.5 }}>–</Text>
          <View style={{ width: barWidth - 4, height: 0 }} />
        </View>
      )}
    </View>
  );
};

// Total Bar Component for TotalBarChart (shows totals instead of averages)
const TotalBar: React.FC<{ item: { day: string; total: number; count: number } | { week: string; total: number; count: number }; maxValue: number; chartHeight: number; barWidth: number; index: number; label: string; rank: number; totalBars: number; color?: string }> = ({ item, maxValue, chartHeight, barWidth, index, label, rank, totalBars, color }) => {
  const height = item.count > 0 ? (item.total / maxValue) * chartHeight : 0;
  const opacity = item.count > 0 ? 1 : 0.35;
  const barAnim = useRef(new Animated.Value(0)).current;
  const barColor = getBarColor(rank, totalBars, color);
  
  useEffect(() => {
    Animated.spring(barAnim, {
      toValue: height,
      useNativeDriver: false,
      tension: 50,
      friction: 7,
      delay: index * 30,
    }).start();
  }, []);
  
  return (
    <View style={{ flex: 1, alignItems: "center", marginHorizontal: 2 }}>
      {item.count > 0 ? (
        <View style={{ alignItems: "center", width: "100%" }}>
          <Text className="text-xs font-bold mb-1" style={{ fontSize: 10, color: barColor }}>
            {formatMoneyNoCents(item.total)}
          </Text>
          <Animated.View
            style={{
              width: barWidth - 4,
              height: barAnim,
              backgroundColor: barColor,
              opacity: opacity,
              borderRadius: 4,
              borderTopLeftRadius: 4,
              borderTopRightRadius: 4,
            }}
          />
        </View>
      ) : (
        <View style={{ alignItems: "center", width: "100%" }}>
          <Text className="text-[#9CA3AF] text-xs" style={{ fontSize: 10, opacity: 0.5 }}>–</Text>
          <View style={{ width: barWidth - 4, height: 0 }} />
        </View>
      )}
    </View>
  );
};

// Line Chart Component (for earnings over time)
interface LineChartProps {
  data: { day: string; total: number; count: number }[];
  color?: string;
}

const LineChart: React.FC<LineChartProps> = ({ data, color = "#6B9BD4" }) => {
  if (!data || data.length === 0) {
    return null;
  }
  
  // Ensure we have exactly 7 data points
  if (data.length !== 7) {
    console.warn(`LineChart expected 7 data points but got ${data.length}`);
  }
  
  const maxValue = Math.max(...data.map((d) => d.total), 1);
  const chartHeight = 120;
  const chartWidth = SCREEN_WIDTH - 48; // Screen width - container padding (px-6 = 24px each side)
  const padding = 20;
  const usableHeight = chartHeight - (padding * 2);
  
  // Calculate x and y positions for each point
  // Points must align perfectly with the center of each day label
  // Labels use flex: 1 with no spacing, so each label column is exactly chartWidth / data.length wide
  // The center of label i is at (i + 0.5) * (chartWidth / data.length)
  const points = data.map((item, index) => {
    // Calculate x position at the exact center of each label column
    const labelColumnWidth = chartWidth / data.length;
    const x = (index * labelColumnWidth) + (labelColumnWidth / 2);
    
    // Ensure zero values are positioned at the bottom edge (within padding bounds)
    // When total is 0, y should be at the bottom: padding + usableHeight
    const y = item.total === 0 
      ? padding + usableHeight 
      : padding + usableHeight - (item.total / maxValue) * usableHeight;
    return { x, y, ...item };
  });
  
  // Create path for the line (only if we have at least 2 points)
  const pathData = points.length > 1
    ? points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')
    : '';
  
  return (
    <View style={{ height: chartHeight + 40, marginTop: 12 }}>
      <View style={{ position: 'relative', width: chartWidth, height: chartHeight }}>
        <Svg width={chartWidth} height={chartHeight} style={{ overflow: 'visible' }}>
          {/* Line - only render if we have at least 2 points */}
          {pathData && (
            <Path
              d={pathData}
              fill="none"
              stroke={color}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {/* Data points - render ALL points, including zero values */}
          {points.map((point, index) => {
            // Always show dot, even for zero values
            const isZero = point.total === 0;
            return (
              <Circle
                key={`${point.day}-${index}`}
                cx={point.x}
                cy={point.y}
                r={4}
                fill={color}
                opacity={isZero ? 0.5 : 1}
              />
            );
          })}
        </Svg>
        {/* Value labels above points - only show for non-zero values */}
        {points.map((point) => {
          if (point.total > 0) {
            return (
              <View
                key={`label-${point.day}`}
                style={{
                  position: 'absolute',
                  left: point.x - 25,
                  top: point.y - 20,
                  width: 50,
                  alignItems: 'center',
                }}
              >
                <Text className="text-xs font-bold" style={{ fontSize: 10, color: color }}>
                  {formatMoneyNoCents(point.total)}
                </Text>
              </View>
            );
          }
          return null;
        })}
      </View>
      {/* Day labels - must align 1:1 with data points */}
      <View style={{ flexDirection: "row", marginTop: 8, width: chartWidth }}>
        {data.map((item, index) => {
          const labelColumnWidth = chartWidth / data.length;
          return (
            <Text 
              key={`${item.day}-${index}`}
              className="text-[#9CA3AF] text-xs" 
              style={{ 
                fontSize: 10, 
                width: labelColumnWidth,
                textAlign: "center",
                paddingHorizontal: 0,
              }}
            >
              {item.day}
            </Text>
          );
        })}
      </View>
    </View>
  );
};

// Total Bar Chart Component (for totals instead of averages)
interface TotalBarChartProps {
  data: { day: string; total: number; count: number }[] | { week: string; total: number; count: number }[];
  labelKey: 'day' | 'week';
  color?: string;
}

const TotalBarChart: React.FC<TotalBarChartProps> = ({ data, labelKey, color }) => {
  const maxValue = Math.max(...data.map((d) => d.total), 1);
  const chartHeight = 120;
  const barWidth = (SCREEN_WIDTH - 48 - 84) / data.length; // Screen width - padding - gaps / number of bars
  
  // Calculate ranks for each bar (0 = weakest, highest = strongest)
  const sortedData = [...data].sort((a, b) => a.total - b.total);
  const rankMap = new Map<string | number, number>();
  sortedData.forEach((item, index) => {
    const key = labelKey === 'day' ? (item as { day: string }).day : (item as { week: string }).week;
    rankMap.set(key, index);
  });
  
  return (
    <View style={{ height: chartHeight + 40, marginTop: 12 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", height: chartHeight, alignItems: "flex-end" }}>
        {data.map((item, index) => {
          const key = labelKey === 'day' ? (item as { day: string }).day : (item as { week: string }).week;
          const rank = rankMap.get(key) || 0;
          return (
            <TotalBar 
              key={key} 
              item={item} 
              maxValue={maxValue} 
              chartHeight={chartHeight} 
              barWidth={barWidth} 
              index={index} 
              label={key} 
              rank={rank}
              totalBars={data.length}
              color={color}
            />
          );
        })}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 8 }}>
        {data.map((item) => (
          <Text key={labelKey === 'day' ? (item as { day: string }).day : (item as { week: string }).week} className="text-[#9CA3AF] text-xs" style={{ fontSize: 10, flex: 1, textAlign: "center" }}>
            {labelKey === 'day' ? (item as { day: string }).day : (item as { week: string }).week}
          </Text>
        ))}
      </View>
    </View>
  );
};

// Bar Chart Component (vertical bars)
interface BarChartProps {
  data: { day: string; avgTip: number; count: number }[];
  color?: string;
}

const BarChart: React.FC<BarChartProps> = ({ data, color }) => {
  const maxValue = Math.max(...data.map((d) => d.avgTip), 1);
  const chartHeight = 120;
  const barWidth = (SCREEN_WIDTH - 48 - 84) / 7; // Screen width - padding - gaps / 7 bars
  
  // Calculate ranks for each bar (0 = weakest, highest = strongest)
  const sortedData = [...data].sort((a, b) => a.avgTip - b.avgTip);
  const rankMap = new Map<string, number>();
  sortedData.forEach((item, index) => {
    rankMap.set(item.day, index);
  });
  
  return (
    <View style={{ height: chartHeight + 40, marginTop: 12 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", height: chartHeight, alignItems: "flex-end" }}>
        {data.map((item, index) => {
          const rank = rankMap.get(item.day) || 0;
          return (
            <Bar 
              key={item.day} 
              item={item} 
              maxValue={maxValue} 
              chartHeight={chartHeight} 
              barWidth={barWidth} 
              index={index} 
              rank={rank}
              totalBars={data.length}
              color={color}
            />
          );
        })}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 8 }}>
        {data.map((item) => (
          <Text key={item.day} className="text-[#9CA3AF] text-xs" style={{ fontSize: 10, flex: 1, textAlign: "center" }}>
            {item.day}
          </Text>
        ))}
      </View>
    </View>
  );
};

// Horizontal Bar Component for HBarChart
const HBar: React.FC<{ item: { hour: string; avgTip: number; count: number }; maxValue: number; maxUsableWidth: number; barHeight: number; index: number; rank: number; color?: string }> = ({ item, maxValue, maxUsableWidth, barHeight, index, rank, color }) => {
  const scaledWidth = item.count > 0 ? (item.avgTip / maxValue) * maxUsableWidth : 0;
  const width = Math.min(scaledWidth, maxUsableWidth);
  const opacity = item.count > 0 ? 1 : 0.35;
  const barAnim = useRef(new Animated.Value(0)).current;
  const targetColor = color || "#6B9BD4";
  
  // Determine bar color based on rank
  let barColor: string;
  if (item.count === 0) {
    barColor = "#9CA3AF"; // Grey for no data
  } else if (rank === 1) {
    barColor = targetColor; // Brightest lime (current green) for #1
  } else if (rank === 2) {
    barColor = targetColor; // Blue for #2
  } else if (rank === 3) {
    barColor = targetColor; // Blue for #3
  } else {
    barColor = "#9CA3AF"; // Grey for rest
  }
  
  useEffect(() => {
    Animated.spring(barAnim, {
      toValue: width,
      useNativeDriver: false,
      tension: 50,
      friction: 7,
      delay: index * 20,
    }).start();
  }, []);
  
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 6, height: barHeight + 4 }}>
      <Text className="text-[#9CA3AF] text-xs" style={{ width: 50, fontSize: 11 }}>
        {item.hour}
      </Text>
      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", overflow: "hidden", maxWidth: maxUsableWidth + 60 }}>
        {item.count > 0 ? (
          <>
            <Animated.View
              style={{
                height: barHeight,
                width: barAnim,
                backgroundColor: barColor,
                opacity: opacity,
                borderRadius: 3,
                borderTopLeftRadius: 3,
                borderBottomLeftRadius: 3,
                maxWidth: maxUsableWidth,
              }}
            />
            <Text className="text-xs font-bold ml-2" style={{ fontSize: 10, color: barColor }}>
              {formatMoney(item.avgTip)}
            </Text>
          </>
        ) : (
          <>
            <View
              style={{
                height: barHeight,
                width: 20, // Small dark grey bar
                backgroundColor: "#4A4A4A", // Dark grey
                borderRadius: 3,
                borderTopLeftRadius: 3,
                borderBottomLeftRadius: 3,
              }}
            />
            <Text className="text-xs ml-2" style={{ fontSize: 10, color: "#6B7280" }}>
              no data
            </Text>
          </>
        )}
      </View>
    </View>
  );
};

// Horizontal Bar Chart Component
interface HBarChartProps {
  data: { hour: string; avgTip: number; count: number }[];
  color?: string;
}

const HBarChart: React.FC<HBarChartProps> = ({ data, color }) => {
  const [containerWidth, setContainerWidth] = React.useState(SCREEN_WIDTH - 48);
  const maxValue = Math.max(...data.map((d) => d.avgTip), 1);
  const barHeight = 18; // Slimmer bars
  const labelWidth = 50; // Reduced from 70
  const padding = 24;
  const maxUsableWidth = (containerWidth - labelWidth - padding) * 0.75; // Reduce by 25%
  
  // Find top 3 hours by avgTip (only entries with count > 0)
  const sortedByTip = data
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.count > 0)
    .sort((a, b) => b.item.avgTip - a.item.avgTip)
    .slice(0, 3);
  
  const topThreeIndices = new Set(sortedByTip.map(({ index }) => index));
  
  // Create rank map: 1 for highest, 2 for second, 3 for third, 0 for others
  const rankMap = new Map<number, number>();
  sortedByTip.forEach(({ index }, rank) => {
    rankMap.set(index, rank + 1);
  });
  
  return (
    <View 
      style={{ marginTop: 12, overflow: "hidden" }}
      onLayout={(e) => {
        const width = e.nativeEvent.layout.width;
        if (width > 0) {
          setContainerWidth(width);
        }
      }}
    >
      {data.map((item, index) => (
        <HBar 
          key={item.hour} 
          item={item} 
          maxValue={maxValue} 
          maxUsableWidth={maxUsableWidth} 
          barHeight={barHeight} 
          index={index}
          rank={rankMap.get(index) || 0}
          color={color}
        />
      ))}
    </View>
  );
};

interface StatsScreenProps {
  visible: boolean;
  onClose: () => void;
}

export default function StatsScreen({ visible, onClose }: StatsScreenProps) {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const translateX = React.useRef(new Animated.Value(SCREEN_WIDTH)).current;
  const isAnimatingOut = React.useRef(false);
  const backdropOpacity = React.useRef(new Animated.Value(0)).current;
  const { entries: vaultEntries } = useVaultStore();
  const { routeHistory } = useDeliveryStore();
  const { trackMileage } = useSettingsStore();
  const mileageDailyTotals = useMileageStore((state) => state.dailyTotals);
  const [showPaywall, setShowPaywall] = React.useState(false);
  const isPro = isProActive();
  const { heroThemeId } = useSettingsStore();
  const effectiveThemeId = isPro ? heroThemeId : "rout-blue";
  const currentTheme = HERO_THEMES.find(t => t.id === effectiveThemeId) || HERO_THEMES[0];
  const activeColor = currentTheme.colors.iconGlow;
  const mileageWeeklyTotals = useMileageStore((state) => state.weeklyTotals);
  const {
    getTodayStats,
    getCashCardStats,
    getBuildingLeaderboard,
    getTrendDeltas,
    getLastFiveAvg,
    getMedianTip,
    getNonZeroTipRate,
    getTipsByDay,
    getTipsByHour,
    getTopRepeatCustomers,
    getThisWeekTipsByDay,
    getRecentWeeksTips,
    getTodayTipsTotal,
    getYesterdayTipsTotal,
    entries,
  } = useTipHistoryStore();
  const { shifts, getShiftSummary } = useShiftStore();

  // Helper function to normalize address for matching
  const normalizeAddress = (address: string): string => {
    return address.toLowerCase().trim();
  };

  // Helper function to check if an address matches any address in a VaultEntry
  const addressMatchesEntry = (address: string, vaultEntry: any): boolean => {
    const normalizedAddress = normalizeAddress(address);
    // Check if entry has addresses array (new format) or address string (legacy)
    const entryAddresses = vaultEntry.addresses || (vaultEntry.address ? [vaultEntry.address] : []);
    return entryAddresses.some((addr: string) => normalizeAddress(addr) === normalizedAddress);
  };

  // Helper function to get Vault name for an address, or return the original display label
  // For unit entries, appends the unit key to the Vault name if a match is found
  const getDisplayNameForAddress = (entry: LeaderboardEntry): string => {
    const normalizedAddress = normalizeAddress(entry.addrCore);
    const matchingEntry = vaultEntries.find((vaultEntry) => 
      addressMatchesEntry(entry.addrCore, vaultEntry)
    );
    
    if (matchingEntry) {
      // If this is a unit entry (has unitKey), append the unit to the Vault name
      if (entry.unitKey) {
        return `${matchingEntry.name} ${entry.unitKey}`;
      }
      // Building entry - just return the Vault name
      return matchingEntry.name;
    }
    
    // Return the original display label if no match found
    return entry.displayLabel;
  };

  // Helper function to filter out "Building" or "Bldg" words from unit leaderboard display
  const getFilteredUnitDisplayName = (entry: LeaderboardEntry): string => {
    let displayName = getDisplayNameForAddress(entry);
    // Remove "Building" and "Bldg" words (case-insensitive)
    displayName = displayName.replace(/\b(building|bldg)\b/gi, '').trim();
    // Clean up extra spaces
    displayName = displayName.replace(/\s+/g, ' ');
    return displayName;
  };

  // Helper function to get building display name (vault name OR street number + street name, no building words or apartment numbers)
  const getFilteredBuildingDisplayName = (entry: LeaderboardEntry): string => {
    const matchingEntry = vaultEntries.find(
      (vaultEntry) => addressMatchesEntry(entry.addrCore, vaultEntry)
    );
    
    if (matchingEntry) {
      // Return vault name (for both buildings and apartments)
      return matchingEntry.name;
    }
    
    // No vault match - extract street number + street name from displayLabel
    // Remove building words, apartment numbers, and unit info
    let displayName = entry.displayLabel;
    // Remove building-related words
    displayName = displayName.replace(/\b(building|bldg|apt|apartment|unit|ste|suite|#)\b/gi, '').trim();
    // Remove apartment/unit numbers (patterns like "123", "A123", "B-123", etc. at the end)
    displayName = displayName.replace(/\s+[A-Z]?\d+[A-Z]?(\s|$)/gi, '').trim();
    // Clean up extra spaces and trailing commas
    displayName = displayName.replace(/\s+/g, ' ').replace(/,\s*$/, '').trim();
    return displayName || entry.displayLabel; // Fallback to original if empty
  };

  // Helper function to get full address for opening maps
  const getFullAddressForMaps = (entry: LeaderboardEntry): string | null => {
    // First, try to find a matching address in routeHistory
    const normalizedAddrCore = entry.addrCore.toLowerCase().trim();
    
    for (const route of routeHistory) {
      if (!route.addresses) continue;
      for (const addr of route.addresses) {
        const addrNormalized = addr.address.toLowerCase().trim();
        // Check if address matches (addrCore is normalized, so we need to compare the core part)
        if (addrNormalized.includes(normalizedAddrCore) || normalizedAddrCore.includes(addrNormalized.split(',')[0])) {
          return addr.address; // Return full address with city/state
        }
      }
    }
    
    // Fallback: try to find in vault entries
    const matchingEntry = vaultEntries.find(
      (vaultEntry) => addressMatchesEntry(entry.addrCore, vaultEntry)
    );
    
    if (matchingEntry) {
      // Return first address from addresses array (or legacy address field)
      const entryAddresses = matchingEntry.addresses && matchingEntry.addresses.length > 0 
        ? matchingEntry.addresses 
        : (matchingEntry.address ? [matchingEntry.address] : []);
      return entryAddresses[0] || null;
    }
    
    // Last resort: use displayLabel (might not have full address)
    return entry.displayLabel;
  };

  // Helper function to get customer name for an address/unit combination
  const getCustomerNameForEntry = (entry: LeaderboardEntry): string | null => {
    // Look through routeHistory to find matching addresses
    const normalizedAddrCore = entry.addrCore.toLowerCase().trim();
    const normalizedUnitKey = entry.unitKey?.toLowerCase().trim() || null;
    
    // Collect all customer names for this address/unit combination
    const customerNames = new Set<string>();
    
    for (const route of routeHistory) {
      if (!route.addresses) continue;
      for (const addr of route.addresses) {
        const addrNormalized = addr.address.toLowerCase().trim();
        const aptNormalized = addr.apartmentNumber?.toLowerCase().trim() || null;
        
        // Check if address matches (need to normalize addr.address to compare with addrCore)
        // For now, do a simple match - in production you might want more sophisticated matching
        if (addrNormalized.includes(normalizedAddrCore) || normalizedAddrCore.includes(addrNormalized.split(',')[0])) {
          // If unitKey exists, check if apartment number matches
          if (normalizedUnitKey) {
            if (aptNormalized && aptNormalized.includes(normalizedUnitKey)) {
              if (addr.customerName) {
                customerNames.add(addr.customerName.trim());
              }
            }
          } else {
            // Building-level match (no unit)
            if (addr.customerName) {
              customerNames.add(addr.customerName.trim());
            }
          }
        }
      }
    }
    
    // Return the most common customer name, or first one found
    if (customerNames.size > 0) {
      return Array.from(customerNames)[0]; // For now, return first one
    }
    
    return null;
  };

  // Memoize stats - use entries array directly so updates trigger recalculation
  // Create a hash of entries to detect changes (tip updates) without causing unnecessary recalculations
  const entriesHash = useMemo(() => {
    return entries.map(e => `${e.orderKey || ''}-${e.tip}-${e.timestamp}`).join('|');
  }, [entries]);
  
  const todayStats = useMemo(() => getTodayStats(), [entriesHash]);
  const cashCardStats = useMemo(() => getCashCardStats(), [entriesHash]);
  const buildingLeaderboard = useMemo(() => getBuildingLeaderboard(3), [entriesHash]);
  const trendDeltas = useMemo(() => getTrendDeltas(), [entriesHash]);
  const lastFiveAvg = useMemo(() => getLastFiveAvg(), [entriesHash]);
  const medianTip = useMemo(() => getMedianTip(), [entriesHash]);
  const nonZeroRate = useMemo(() => getNonZeroTipRate(), [entriesHash]);
  const tipsByDay = useMemo(() => getTipsByDay(), [entriesHash]);
  const tipsByHour = useMemo(() => {
    const allHours = getTipsByHour();
    // Filter to only show hours with count > 0
    return allHours.filter(hour => hour.count > 0);
  }, [entriesHash]);
  const topRepeatCustomers = useMemo(() => getTopRepeatCustomers(3), [entriesHash]);
  const thisWeekTipsByDay = useMemo(() => getThisWeekTipsByDay(), [entriesHash]);
  const recentWeeksTips = useMemo(() => getRecentWeeksTips(), [entriesHash]);

  // Calculate this week's total and previous week's total for Trends section
  const thisWeekStats = useMemo(() => {
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0 = Sunday, 1 = Monday, etc.
    const daysFromMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    
    // Get current Monday at 3am
    const currentMonday = new Date(now);
    currentMonday.setDate(currentMonday.getDate() - daysFromMonday);
    currentMonday.setHours(3, 0, 0, 0);
    
    // If current time is before 3am, use previous Monday
    if (now.getHours() < 3 && dayOfWeek === 1) {
      currentMonday.setDate(currentMonday.getDate() - 7);
    }
    
    const weekStart = currentMonday.getTime();
    const weekEnd = weekStart + 7 * 24 * 60 * 60 * 1000;
    
    // Previous week
    const prevWeekStart = weekStart - 7 * 24 * 60 * 60 * 1000;
    const prevWeekEnd = weekStart;
    
    // Group by orderKey to get unique visits
    const groupedByOrderKey = new Map<string, typeof entries[0]>();
    for (const entry of entries) {
      const key = entry.orderKey || `legacy-${entry.timestamp}`;
      const existing = groupedByOrderKey.get(key);
      if (!existing || entry.timestamp > existing.timestamp) {
        groupedByOrderKey.set(key, entry);
      }
    }
    const uniqueVisits = Array.from(groupedByOrderKey.values());
    
    // This week entries
    const thisWeekEntries = uniqueVisits.filter((e) => e.timestamp >= weekStart && e.timestamp < weekEnd);
    const thisWeekTotal = thisWeekEntries.reduce((sum, e) => sum + e.tip, 0);
    
    // Previous week entries
    const prevWeekEntries = uniqueVisits.filter((e) => e.timestamp >= prevWeekStart && e.timestamp < prevWeekEnd);
    const prevWeekTotal = prevWeekEntries.reduce((sum, e) => sum + e.tip, 0);
    
    // Today's total - use getTodayTipsTotal() to match Orders page exactly
    const todayTotal = getTodayTipsTotal();
    
    // Yesterday's total - use getYesterdayTipsTotal() to compare today vs yesterday
    const yesterdayTotal = getYesterdayTipsTotal();
    
    // Calculate percentage changes
    // Today trend: compare today vs yesterday
    const todayDeltaPercent = yesterdayTotal > 0 
      ? ((todayTotal - yesterdayTotal) / yesterdayTotal) * 100 
      : 0;
    
    const thisWeekDeltaPercent = prevWeekTotal > 0 
      ? ((thisWeekTotal - prevWeekTotal) / prevWeekTotal) * 100 
      : 0;
    
    return {
      thisWeekTotal: Math.round(thisWeekTotal * 100) / 100,
      todayTotal: todayTotal, // Already calculated correctly by getTodayTipsTotal()
      yesterdayTotal: yesterdayTotal, // Yesterday's total for comparison
      todayDeltaPercent: Math.round(todayDeltaPercent * 10) / 10,
      thisWeekDeltaPercent: Math.round(thisWeekDeltaPercent * 10) / 10,
    };
  }, [entries, entriesHash]);

  // Calculate last 7 days tips by day (chronological, using 3am cutoff)
  // Returns exactly 7 days in order: oldest to newest
  const last7DaysTipsByDay = useMemo(() => {
    const now = new Date();
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    
    // Get last 7 days in chronological order (oldest to newest)
    // Always return exactly 7 days, ensuring 1:1 alignment with labels
    const result: { day: string; total: number; count: number }[] = [];
    
    for (let i = 6; i >= 0; i--) {
      const targetDate = new Date(now);
      targetDate.setDate(targetDate.getDate() - i);
      
      // Use 3am cutoff for each day
      const dayStartTs = getStartOfDay(targetDate);
      const dayEndTs = dayStartTs + 24 * 60 * 60 * 1000;
      
      // Filter entries for this specific day (using 3am cutoff)
      const dayEntries = entries.filter((entry) => 
        entry.timestamp >= dayStartTs && entry.timestamp < dayEndTs
      );
      
      // Group by orderKey to get unique visits for this day
      const groupedByOrderKey = new Map<string, typeof entries[0]>();
      for (const entry of dayEntries) {
        const key = entry.orderKey || `legacy-${entry.timestamp}`;
        const existing = groupedByOrderKey.get(key);
        if (!existing || entry.timestamp > existing.timestamp) {
          groupedByOrderKey.set(key, entry);
        }
      }
      const uniqueVisits = Array.from(groupedByOrderKey.values());
      
      const total = uniqueVisits.reduce((acc, e) => acc + e.tip, 0);
      
      // Get the day name from the target date
      const dayName = dayNames[targetDate.getDay()];
      
      // Always add entry, even if total is 0
      result.push({
        day: dayName,
        total: Math.round(total * 100) / 100,
        count: uniqueVisits.length,
      });
    }
    
    // Ensure exactly 7 days are returned
    if (result.length !== 7) {
      console.warn(`Expected 7 days but got ${result.length}`);
    }
    
    return result;
  }, [entriesHash]);

  // Calculate last 7 days total and previous 7 days for comparison
  const last7DaysStats = useMemo(() => {
    const now = Date.now();
    const sevenDaysAgo = now - (7 * 24 * 60 * 60 * 1000);
    const fourteenDaysAgo = now - (14 * 24 * 60 * 60 * 1000);
    
    // Last 7 days entries
    const last7DaysEntries = entries.filter((entry) => entry.timestamp >= sevenDaysAgo);
    
    // Previous 7 days entries (days 8-14 ago)
    const prev7DaysEntries = entries.filter((entry) => 
      entry.timestamp >= fourteenDaysAgo && entry.timestamp < sevenDaysAgo
    );
    
    // Group by orderKey to get unique visits for last 7 days
    const groupedByOrderKey = new Map<string, typeof entries[0]>();
    for (const entry of last7DaysEntries) {
      const key = entry.orderKey || `legacy-${entry.timestamp}`;
      const existing = groupedByOrderKey.get(key);
      if (!existing || entry.timestamp > existing.timestamp) {
        groupedByOrderKey.set(key, entry);
      }
    }
    const uniqueVisits = Array.from(groupedByOrderKey.values());
    const last7DaysTotal = uniqueVisits.reduce((sum, entry) => sum + entry.tip, 0);
    
    // Group by orderKey for previous 7 days
    const prevGroupedByOrderKey = new Map<string, typeof entries[0]>();
    for (const entry of prev7DaysEntries) {
      const key = entry.orderKey || `legacy-${entry.timestamp}`;
      const existing = prevGroupedByOrderKey.get(key);
      if (!existing || entry.timestamp > existing.timestamp) {
        prevGroupedByOrderKey.set(key, entry);
      }
    }
    const prevUniqueVisits = Array.from(prevGroupedByOrderKey.values());
    const prev7DaysTotal = prevUniqueVisits.reduce((sum, entry) => sum + entry.tip, 0);
    
    // Calculate percentage difference
    let percentDiff: number | null = null;
    if (prev7DaysTotal > 0 && last7DaysTotal > 0) {
      const diff = ((last7DaysTotal - prev7DaysTotal) / prev7DaysTotal) * 100;
      percentDiff = isNaN(diff) || !isFinite(diff) ? null : Math.round(diff * 10) / 10;
    }
    
    return {
      total: last7DaysTotal,
      prevTotal: prev7DaysTotal,
      percentDiff,
    };
  }, [entriesHash]);

  // Calculate last 30 days total and previous 30 days for comparison
  const last30DaysStats = useMemo(() => {
    const now = Date.now();
    const thirtyDaysAgo = now - (30 * 24 * 60 * 60 * 1000);
    const sixtyDaysAgo = now - (60 * 24 * 60 * 60 * 1000);
    
    // Last 30 days entries
    const last30DaysEntries = entries.filter((entry) => entry.timestamp >= thirtyDaysAgo);
    
    // Previous 30 days entries (days 31-60 ago)
    const prev30DaysEntries = entries.filter((entry) => 
      entry.timestamp >= sixtyDaysAgo && entry.timestamp < thirtyDaysAgo
    );
    
    // Group by orderKey to get unique visits for last 30 days
    const groupedByOrderKey = new Map<string, typeof entries[0]>();
    for (const entry of last30DaysEntries) {
      const key = entry.orderKey || `legacy-${entry.timestamp}`;
      const existing = groupedByOrderKey.get(key);
      if (!existing || entry.timestamp > existing.timestamp) {
        groupedByOrderKey.set(key, entry);
      }
    }
    const uniqueVisits = Array.from(groupedByOrderKey.values());
    const last30DaysTotal = uniqueVisits.reduce((sum, entry) => sum + entry.tip, 0);
    
    // Group by orderKey for previous 30 days
    const prevGroupedByOrderKey = new Map<string, typeof entries[0]>();
    for (const entry of prev30DaysEntries) {
      const key = entry.orderKey || `legacy-${entry.timestamp}`;
      const existing = prevGroupedByOrderKey.get(key);
      if (!existing || entry.timestamp > existing.timestamp) {
        prevGroupedByOrderKey.set(key, entry);
      }
    }
    const prevUniqueVisits = Array.from(prevGroupedByOrderKey.values());
    const prev30DaysTotal = prevUniqueVisits.reduce((sum, entry) => sum + entry.tip, 0);
    
    // Calculate percentage difference
    let percentDiff: number | null = null;
    if (prev30DaysTotal > 0 && last30DaysTotal > 0) {
      const diff = ((last30DaysTotal - prev30DaysTotal) / prev30DaysTotal) * 100;
      percentDiff = isNaN(diff) || !isFinite(diff) ? null : Math.round(diff * 10) / 10;
    }
    
    return {
      total: last30DaysTotal,
      prevTotal: prev30DaysTotal,
      percentDiff,
    };
  }, [entriesHash]);

  // Calculate today's deliveries and average tip
  const todayDeliveryStats = useMemo(() => {
    const todayRoutes = routeHistory.filter((route) =>
      route.completedAt ? isToday(route.completedAt) : false
    );
    const todayDeliveries = todayRoutes.reduce((sum, route) => sum + route.addressCount, 0);
    const todayTipsTotal = getTodayTipsTotal();
    
    // Count actual tip entries (stops/customers) for today, not grouped by orderKey
    // Each tip entry represents one stop/customer
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(3, 0, 0, 0);
    // If current time is before 3am, use yesterday's 3am
    if (now.getHours() < 3) {
      startOfToday.setDate(startOfToday.getDate() - 1);
    }
    
    const todayTipEntries = entries.filter((entry) => entry.timestamp >= startOfToday.getTime());
    const todayStopsCount = todayTipEntries.length;
    
    // Calculate average tip per stop/customer (not per order)
    const todayAvgTip = todayStopsCount > 0 ? todayTipsTotal / todayStopsCount : 0;
    
    return {
      deliveries: todayDeliveries,
      avgTip: todayAvgTip,
      total: todayTipsTotal,
    };
  }, [routeHistory, entriesHash, entries]);

  // Calculate all-time stats
  const allTimeStats = useMemo(() => {
    const now = Date.now();
    const yearStart = new Date(new Date().getFullYear(), 0, 1);
    yearStart.setHours(3, 0, 0, 0);
    const yearStartTs = yearStart.getTime();
    
    // Group by orderKey to get unique visits
    const groupedByOrderKey = new Map<string, typeof entries[0]>();
    for (const entry of entries) {
      const key = entry.orderKey || `legacy-${entry.timestamp}`;
      const existing = groupedByOrderKey.get(key);
      if (!existing || entry.timestamp > existing.timestamp) {
        groupedByOrderKey.set(key, entry);
      }
    }
    const uniqueVisits = Array.from(groupedByOrderKey.values());
    
    // All-time tips
    const allTimeTips = uniqueVisits.reduce((sum, entry) => sum + entry.tip, 0);
    
    // Year tips
    const yearTips = uniqueVisits
      .filter((entry) => entry.timestamp >= yearStartTs)
      .reduce((sum, entry) => sum + entry.tip, 0);
    
    // All-time deliveries
    const allTimeDeliveries = routeHistory.reduce((sum, route) => sum + route.addressCount, 0);
    
    // Year deliveries
    const yearDeliveries = routeHistory
      .filter((route) => route.completedAt && route.completedAt >= yearStartTs)
      .reduce((sum, route) => sum + route.addressCount, 0);
    
    // All-time miles
    const allTimeMiles = Object.values(mileageDailyTotals).reduce((sum, miles) => sum + miles, 0);
    
    // Year miles
    const yearMiles = Object.entries(mileageDailyTotals)
      .filter(([dateStr]) => {
        const date = new Date(dateStr);
        return date.getTime() >= yearStartTs;
      })
      .reduce((sum, [, miles]) => sum + miles, 0);
    
    // No tips count (entries with tip === 0)
    const noTipsCount = uniqueVisits.filter((entry) => entry.tip === 0).length;
    
    // Average tip (all-time)
    const avgTip = uniqueVisits.length > 0 
      ? uniqueVisits.reduce((sum, entry) => sum + entry.tip, 0) / uniqueVisits.length 
      : 0;
    
    return {
      tipsYear: yearTips,
      tipsAllTime: allTimeTips,
      milesYear: yearMiles,
      milesAllTime: allTimeMiles,
      deliveries: allTimeDeliveries,
      noTips: noTipsCount,
      avgTip: avgTip,
    };
  }, [entriesHash, routeHistory, mileageDailyTotals]);

  // Handle close with animation
  const handleClose = () => {
    if (isAnimatingOut.current) return; // Prevent multiple calls
    isAnimatingOut.current = true;
    
    // Immediately close the modal (removes backdrop and makes vault page usable)
    onClose();
    
    // Slide out to right and fade backdrop in parallel
    // Use same spring parameters as opening for consistent speed
    Animated.parallel([
      Animated.spring(translateX, {
        toValue: SCREEN_WIDTH,
        useNativeDriver: true,
        tension: 65,
        friction: 11,
        // Match opening animation speed exactly
      }),
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 300, // Increased to match spring animation duration better
        useNativeDriver: true,
      }),
    ]).start(() => {
      // Animation complete
      isAnimatingOut.current = false;
      backdropOpacity.setValue(0);
    });
  };

  // Animate modal in
  React.useEffect(() => {
    if (visible) {
      // Reset animation state
      isAnimatingOut.current = false;
      // Reset position to off-screen right first, then slide in
      translateX.setValue(SCREEN_WIDTH);
      backdropOpacity.setValue(0);
      // Use a small delay to ensure the value is set before animating
      setTimeout(() => {
        Animated.parallel([
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
            tension: 65,
            friction: 11,
          }),
          Animated.timing(backdropOpacity, {
            toValue: 1,
            duration: 200,
            useNativeDriver: true,
          }),
        ]).start();
      }, 0);
    } else {
      // Reset when modal closes
      backdropOpacity.setValue(0);
      translateX.setValue(SCREEN_WIDTH);
    }
  }, [visible, translateX, backdropOpacity]);

  const handleLeaderboardPress = async (entry: LeaderboardEntry) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    
    // Open Apple Maps for Building Leaderboard entries
    const fullAddress = getFullAddressForMaps(entry);
    if (fullAddress) {
      try {
        await openSingleAddressInMaps(fullAddress);
      } catch (error) {
        console.error("[StatsScreen] Error opening maps:", error);
      }
    }
  };

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="none"
      onRequestClose={handleClose}
    >
      <Animated.View 
        style={[
          Platform.OS === "android" ? { flex: 1, width: "100%", height: "100%" } : { flex: 1 },
          { backgroundColor: "rgba(0, 0, 0, 0.5)", opacity: backdropOpacity }
        ]}
      >
        <Animated.View
          className="flex-1 bg-[#0F1112]"
          style={{
            flex: Platform.OS === "android" ? 1 : undefined,
            width: Platform.OS === "android" ? "100%" : undefined,
            transform: [{ translateX }],
          }}
        >
          {/* Header with safe area top padding */}
          <View 
            className="bg-[#0F1112] pb-5 px-6"
            style={{ paddingTop: insets.top + 12 }}
          >
            <View className="flex-row items-center">
              <Pressable
                onPress={handleClose}
                className="items-center justify-center active:opacity-70"
                style={{ marginRight: 12 }}
              >
                <Ionicons name="chevron-back" size={25} color="#FFFFFF" />
              </Pressable>
              <Text className="text-white text-3xl font-bold mb-1">Stats</Text>
            </View>
          </View>

      <ScrollView 
        className="flex-1 px-6 pt-5" 
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled={true}
        style={Platform.OS === "android" ? { flex: 1, width: "100%" } : undefined}
        contentContainerStyle={Platform.OS === "android" ? { flexGrow: 1 } : undefined}
      >
        {/* Cards */}
        <View className="mb-6">
          {/* Today's Total Card */}
          <View className="bg-white/5 rounded-md p-4 mb-3">
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-[#9CA3AF] text-xs font-bold">Today&apos;s Total</Text>
              {todayDeliveryStats.total > 40 && thisWeekStats.todayDeltaPercent !== null && thisWeekStats.yesterdayTotal > 0 && (
                <View className="flex-row items-center gap-0.5">
                  <Ionicons 
                    name={thisWeekStats.todayDeltaPercent >= 0 ? "arrow-up" : "arrow-down"} 
                    size={12} 
                    color={thisWeekStats.todayDeltaPercent >= 0 ? "#4ADE80" : "#9CA3AF"} 
                  />
                  <Text 
                    className="font-medium"
                    style={{ fontSize: 12, color: thisWeekStats.todayDeltaPercent >= 0 ? "#4ADE80" : "#9CA3AF" }}
                  >
                    {thisWeekStats.todayDeltaPercent >= 0 ? "+" : ""}{thisWeekStats.todayDeltaPercent.toFixed(1)}%
                  </Text>
                </View>
              )}
            </View>
            <Text className="text-white text-5xl font-bold">
              {formatMoney(todayDeliveryStats.total)}
            </Text>
            <Text className="text-[#9CA3AF] text-sm mt-2">
              {todayDeliveryStats.deliveries} deliveries • Avg {formatMoney(todayDeliveryStats.avgTip)}
            </Text>
          </View>

          {/* 2 Cards Row */}
          <View className="flex-row flex-wrap" style={{ gap: 12 }}>
            {/* Last 7 Days Card (swapped position) */}
            <View className="bg-white/5 rounded-md p-4" style={{ flex: 1, minWidth: "45%" }}>
              <View className="flex-row items-center justify-between mb-2">
                <Text className="text-[#9CA3AF] text-xs font-bold">Last 7 Days</Text>
                {last7DaysStats.total > 100 && last7DaysStats.percentDiff !== null && (
                  <View className="flex-row items-center gap-0.5">
                    <Ionicons 
                      name={last7DaysStats.percentDiff >= 0 ? "arrow-up" : "arrow-down"} 
                      size={12} 
                      color={last7DaysStats.percentDiff >= 0 ? "#4ADE80" : "#9CA3AF"} 
                    />
                    <Text 
                      className="font-medium"
                      style={{ fontSize: 12, color: last7DaysStats.percentDiff >= 0 ? "#4ADE80" : "#9CA3AF" }}
                    >
                      {last7DaysStats.percentDiff >= 0 ? "+" : ""}{last7DaysStats.percentDiff.toFixed(1)}%
                    </Text>
                  </View>
                )}
              </View>
              <Text className="text-2xl font-bold" style={{ color: activeColor }}>
                {formatMoney(last7DaysStats.total)}
              </Text>
              <Text className="text-[#9CA3AF] text-xs mt-1">total tips</Text>
            </View>

            {/* Last 30 Days Card (swapped position) */}
            <View className="bg-white/5 rounded-md p-4" style={{ flex: 1, minWidth: "45%" }}>
              <View className="flex-row items-center justify-between mb-2">
                <Text className="text-[#9CA3AF] text-xs font-bold">Last 30 Days</Text>
                {last30DaysStats.total > 200 && last30DaysStats.percentDiff !== null && (
                  <View className="flex-row items-center gap-0.5">
                    <Ionicons 
                      name={last30DaysStats.percentDiff >= 0 ? "arrow-up" : "arrow-down"} 
                      size={12} 
                      color={last30DaysStats.percentDiff >= 0 ? "#4ADE80" : "#9CA3AF"} 
                    />
                    <Text 
                      className="font-medium"
                      style={{ fontSize: 12, color: last30DaysStats.percentDiff >= 0 ? "#4ADE80" : "#9CA3AF" }}
                    >
                      {last30DaysStats.percentDiff >= 0 ? "+" : ""}{last30DaysStats.percentDiff.toFixed(1)}%
                    </Text>
                  </View>
                )}
              </View>
              <Text className="text-white text-2xl font-bold">
                {formatMoney(last30DaysStats.total)}
              </Text>
              <Text className="text-[#9CA3AF] text-xs mt-1">total tips</Text>
            </View>
          </View>

          {/* Today's Miles and Miles this week Cards */}
          {trackMileage && (
            <View className="flex-row flex-wrap mt-3" style={{ gap: 12 }}>
              {/* Today's Miles Card */}
              <View className="bg-white/5 rounded-md p-4" style={{ flex: 1, minWidth: "45%" }}>
                <Text className="text-[#9CA3AF] text-xs font-bold mb-2">Today&apos;s Miles</Text>
                <Text className="text-white text-2xl font-bold">
                  {getTodayMiles().toFixed(1)} mi
                </Text>
              </View>

              {/* Miles this week Card */}
              <View className="bg-white/5 rounded-md p-4" style={{ flex: 1, minWidth: "45%" }}>
                <Text className="text-[#9CA3AF] text-xs font-bold mb-2">Miles this week</Text>
                <Text className="text-white text-2xl font-bold">
                  {getWeeklyMiles().toFixed(1)} mi
                </Text>
              </View>
            </View>
          )}
        </View>



        {/* Earnings this week */}
        <View className="bg-white/5 rounded-md p-4 mb-6">
          <Text className="text-sm font-bold mb-2" style={{ color: activeColor }}>Earnings this week</Text>
          <Text className="text-xs mb-3" style={{ color: activeColor }}>Last 7 days</Text>
          <LineChart data={last7DaysTipsByDay} color={activeColor} />
        </View>

        {/* Recent Weeks Tips */}
        <View className="bg-white/5 rounded-md p-4 mb-6">
          <Text className="text-sm font-bold mb-2" style={{ color: activeColor }}>Recent Weeks Tips</Text>
          <Text className="text-[#9CA3AF] text-xs mb-3">Total tips for last 7 weeks</Text>
          {(() => {
            const paddedRecentWeeks = [...recentWeeksTips];
            while (paddedRecentWeeks.length < 7) {
              paddedRecentWeeks.push({
                week: `W${paddedRecentWeeks.length + 1}`,
                total: 0,
                count: 0
              });
            }
            return <TotalBarChart data={paddedRecentWeeks} labelKey="week" color={activeColor} />;
          })()}
        </View>

        {/* All-Time Stats */}
        {isPro ? (
          <View className="bg-white/5 rounded-md p-4 mb-6">
            <Text className="text-sm font-bold mb-3" style={{ color: activeColor }}>All-Time Stats</Text>
            <View className="flex-row justify-between mb-2">
              <Text className="text-[#9CA3AF] text-sm">Avg Tip</Text>
              <Text className="text-white text-sm font-bold">
                {formatMoney(allTimeStats.avgTip)}
              </Text>
            </View>
            <View className="flex-row justify-between mb-2">
              <Text className="text-[#9CA3AF] text-sm">Tips (year)</Text>
              <Text className="text-white text-sm font-bold">
                {formatMoneyNoCents(allTimeStats.tipsYear)}
              </Text>
            </View>
            <View className="flex-row justify-between mb-2">
              <Text className="text-[#9CA3AF] text-sm">Tips (all-time)</Text>
              <Text className="text-white text-sm font-bold">
                {formatMoneyNoCents(allTimeStats.tipsAllTime)}
              </Text>
            </View>
            {trackMileage && (
              <>
                <View className="flex-row justify-between mb-2">
                  <Text className="text-[#9CA3AF] text-sm">Miles (year)</Text>
                  <Text className="text-white text-sm font-bold">
                    {Math.round(allTimeStats.milesYear)} mi
                  </Text>
                </View>
                <View className="flex-row justify-between mb-2">
                  <Text className="text-[#9CA3AF] text-sm">Miles (all-time)</Text>
                  <Text className="text-white text-sm font-bold">
                    {Math.round(allTimeStats.milesAllTime)} mi
                  </Text>
                </View>
              </>
            )}
            <View className="flex-row justify-between mb-2">
              <Text className="text-[#9CA3AF] text-sm">Deliveries</Text>
              <Text className="text-white text-sm font-bold">
                {allTimeStats.deliveries}
              </Text>
            </View>
            <View className="flex-row justify-between">
              <Text className="text-[#9CA3AF] text-sm">No tips</Text>
              <Text className="text-white text-sm font-bold">
                {allTimeStats.noTips}
              </Text>
            </View>
          </View>
        ) : (
          <Pressable
            onPress={() => setShowPaywall(true)}
            className="bg-white/5 rounded-md p-4 mb-6 active:opacity-70"
          >
            <View className="flex-row items-center justify-between">
              <View className="flex-1">
                <Text className="text-sm font-bold mb-1" style={{ color: activeColor }}>All-Time Stats</Text>
                <Text className="text-[#9CA3AF] text-xs">ROUT Pro Required</Text>
              </View>
              <Ionicons name="lock-closed" size={20} color={activeColor} />
            </View>
          </Pressable>
        )}

        {/* Building Leaderboard */}
        {isPro ? (
          buildingLeaderboard.length > 0 && (
            <View className="mb-6">
              <Text className="font-bold mb-2" style={{ fontSize: 12, color: activeColor }}>
                Building Leaderboard
              </Text>
              <Text className="text-[#9CA3AF] text-xs mb-3">Top buildings by average tip</Text>
              <View className="bg-white/5 rounded-md overflow-hidden">
                {buildingLeaderboard.map((entry, index) => {
                  return (
                    <Pressable
                      key={entry.addrCore}
                      onPress={() => handleLeaderboardPress(entry)}
                      className="flex-row items-center justify-between p-4 active:opacity-70"
                      style={{ borderBottomWidth: index < buildingLeaderboard.length - 1 ? 1 : 0, borderBottomColor: hexToRgba(activeColor, 0.1) }}
                    >
                      <View className="flex-1">
                        <View className="flex-row items-center mb-1">
                          <Text className="text-base font-semibold mr-2" style={{ 
                            color: index === 0 ? "#FFD700" : index === 1 ? "#C0C0C0" : index === 2 ? "#CD7F32" : "#9CA3AF" 
                          }}>
                            {index + 1}
                          </Text>
                          <Text className="text-base font-medium flex-1" style={{ color: "#FFFFFF" }} numberOfLines={1}>
                            {getFilteredBuildingDisplayName(entry)}
                          </Text>
                        </View>
                        <Text className="text-[#9CA3AF] text-xs">Bldg Avg • {entry.visits} visits</Text>
                      </View>
                      <Text className="font-bold" style={{ color: activeColor, fontSize: 13.5 }}>{formatMoney(entry.avgTip)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )
        ) : (
          <Pressable
            onPress={() => setShowPaywall(true)}
            className="bg-white/5 rounded-md p-4 mb-6 active:opacity-70"
          >
            <View className="flex-row items-center justify-between">
              <View className="flex-1">
                <Text className="text-[#6B9BD4] font-bold mb-1" style={{ fontSize: 12 }}>
                  Building Leaderboard
                </Text>
                <Text className="text-[#9CA3AF] text-xs">ROUT Pro Required</Text>
              </View>
              <Ionicons name="lock-closed" size={20} color={activeColor} />
            </View>
          </Pressable>
        )}

        {/* Top Repeat Customers */}
        {topRepeatCustomers.length > 0 && (
          <View className="bg-white/5 rounded-md p-4 mb-6">
            <Text className="text-sm font-bold mb-2" style={{ color: activeColor }}>Top Repeat Customers</Text>
            <Text className="text-[#9CA3AF] text-xs mb-3">Top units by visit count (≥2 visits)</Text>
            <View className="overflow-hidden">
              {topRepeatCustomers.map((entry, index) => (
                <View
                  key={`${entry.addrCore}|${entry.unitKey}`}
                  className="flex-row items-center justify-between p-3"
                  style={{ borderBottomWidth: index < topRepeatCustomers.length - 1 ? 1 : 0, borderBottomColor: hexToRgba(activeColor, 0.1) }}
                >
                  <View className="flex-1">
                    <View className="flex-row items-center mb-1">
                      <Text className="text-base font-semibold mr-2" style={{ 
                        color: index === 0 ? "#FFD700" : index === 1 ? "#C0C0C0" : index === 2 ? "#CD7F32" : "#9CA3AF" 
                      }}>
                        {index + 1}
                      </Text>
                      <Text className="text-white text-base font-medium flex-1" numberOfLines={1}>
                        {getFilteredUnitDisplayName(entry)}
                      </Text>
                    </View>
                    {(() => {
                      const customerName = getCustomerNameForEntry(entry);
                      return customerName ? (
                        <Text className="text-[#9CA3AF] text-xs mb-1" numberOfLines={1}>
                          {customerName}
                        </Text>
                      ) : null;
                    })()}
                    <Text className="text-[#9CA3AF] text-xs">
                      Unit Avg {formatMoney(entry.avgTip)} • {entry.visits} visits
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Average Tip by Day */}
        <View className="bg-white/5 rounded-md p-4 mb-6">
          <Text className="text-sm font-bold mb-2" style={{ color: activeColor }}>Average Tip by Day</Text>
          <BarChart data={tipsByDay} color={activeColor} />
        </View>

        {/* Tips by Hour */}
        <View className="bg-white/5 rounded-md p-4 mb-6" style={{ overflow: "hidden" }}>
          <Text className="text-sm font-bold mb-2" style={{ color: activeColor }}>Tips by Hour</Text>
          <Text className="text-[#9CA3AF] text-xs mb-3">Average tip by hour (10:30am–1:00am)</Text>
          <HBarChart data={tipsByHour} color={activeColor} />
        </View>

        {/* Detected Shifts */}
        <View className="bg-white/5 rounded-md p-4 mb-6">
          <Text className="text-sm font-bold mb-2" style={{ color: activeColor }}>Detected Shifts</Text>
          <Text className="text-[#9CA3AF] text-xs mb-3">Shifts detected by 6-hour inactivity windows</Text>
          {shifts.length === 0 ? (
            <Text className="text-[#9CA3AF] text-sm py-4">No shifts detected yet</Text>
          ) : (
            <View className="overflow-hidden">
              {shifts
                .sort((a, b) => b.startTime - a.startTime) // Sort by startTime descending (most recent first)
                .slice(0, 5)
                .map((shift, index) => (
                <View
                  key={shift.id}
                  className="p-3"
                  style={{ 
                    borderBottomWidth: index < Math.min(shifts.length, 5) - 1 ? 1 : 0, 
                    borderBottomColor: "rgba(255, 255, 255, 0.1)" 
                  }}
                >
                  <View className="flex-row items-start justify-between mb-2">
                    <View className="flex-1">
                      <Text className="text-white text-sm font-medium">
                        {formatDateTime(shift.startTime)}
                        {shift.endTime ? ` - ${formatDateTime(shift.endTime)}` : " (Active)"}
                      </Text>
                      {shift.finalized && shift.summary && (
                        <Text className="text-[#9CA3AF] text-xs mt-1">
                          Duration: {formatDuration(shift.summary.duration)}
                        </Text>
                      )}
                    </View>
                    {shift.finalized ? (
                      <View className="bg-[#1A1A1A] px-2 py-1 rounded">
                        <Text className="text-[#9CA3AF] text-xs">Finalized</Text>
                      </View>
                    ) : (
                      <View className="bg-[#6B9BD4]/20 px-2 py-1 rounded">
                        <Text className="text-[#6B9BD4] text-xs">Active</Text>
                      </View>
                    )}
                  </View>
                  {(() => {
                    // Use summary if available, otherwise calculate on the fly for active shifts
                    const summary = shift.summary || (shift.finalized ? null : getShiftSummary(shift.id));
                    
                    if (summary) {
                      return (
                        <View className="flex-row flex-wrap mt-2" style={{ gap: 12 }}>
                          <View>
                            <Text className="text-[#9CA3AF] text-xs">Trips</Text>
                            <Text className="text-white text-sm font-semibold">{summary.totalTrips}</Text>
                          </View>
                          <View>
                            <Text className="text-[#9CA3AF] text-xs">Stops</Text>
                            <Text className="text-white text-sm font-semibold">{summary.totalStops}</Text>
                          </View>
                          <View>
                            <Text className="text-[#9CA3AF] text-xs">Mileage</Text>
                            <Text className="text-white text-sm font-semibold">{summary.totalMileage.toFixed(1)} mi</Text>
                          </View>
                          <View>
                            <Text className="text-[#9CA3AF] text-xs">Earnings</Text>
                            <Text className="text-white text-sm font-semibold">{formatMoney(summary.totalEarnings)}</Text>
                          </View>
                        </View>
                      );
                    } else {
                      return (
                        <View className="mt-2">
                          <Text className="text-[#9CA3AF] text-xs">
                            {shift.routeIds.length} route{shift.routeIds.length !== 1 ? "s" : ""} • Summary pending
                          </Text>
                        </View>
                      );
                    }
                  })()}
                </View>
              ))}
              {shifts.length > 5 && (
                <Text className="text-[#9CA3AF] text-xs text-center py-2">
                  Showing 5 of {shifts.length} shifts
                </Text>
              )}
            </View>
          )}
        </View>

        <View className="h-6" />
      </ScrollView>
        </Animated.View>
      </Animated.View>
      <ProPaywallModal
        visible={showPaywall}
        onClose={() => setShowPaywall(false)}
      />
    </Modal>
  );
}

