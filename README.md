# Rout - Your Route, Remembered

A bold, minimalist delivery routing assistant for drivers built with React Native and Expo.

## Overview

Rout is a modern mobile app designed to save delivery drivers time by allowing them to upload a single image of their delivery list and instantly get a smart, ready-to-go route that opens directly in Apple Maps with full multi-stop navigation.

## Design Philosophy

**Nike meets Apple Maps** - Clean, bold, and effortless. Every interaction is direct and responsive with a flat, minimalist design emphasizing readability and speed.

### Brand Colors
- **Lime Green**: #B7FF3C - Action buttons, active states, highlights
- **Black**: #0F1112 - Background and primary surfaces
- **White**: #FFFFFF - Text and contrast elements
- **Gray**: #9CA3AF - Secondary text

## Features

### Core Functionality
- **Image Upload**: Take a photo or select from gallery to upload delivery lists
- **Smart OCR Extraction**: AI-powered address extraction using OpenAI Vision API
  - Automatically extracts addresses, gate codes, apartment numbers, and special instructions
  - Intelligent parsing of delivery notes and requirements
- **Multi-Stop Apple Maps Integration**: Generates proper multi-destination routes
  - Format: `maps://?daddr=STOP1+to:STOP2+to:STOP3&dirflg=d`
  - Opens all stops in a single trip in Apple Maps
  - Individual navigation available for each stop
- **Headless Background Geofencing** (v2.36):
  - Fully automatic proximity alerts while navigating in Apple Maps
  - Works WITHOUT opening Rout - fires notifications based on iOS geofence events
  - Auto-advances to next stops and refreshes fences after each trigger
  - Maintains up to 3 active geofences (60m radius) for upcoming stops
  - Geofences removed after firing to prevent duplicates
  - 3-minute debounce per stop to prevent notification spam
  - Persistent state in AsyncStorage - survives app termination and iOS background kills
  - Cold start restoration: automatically re-enqueues fences on app relaunch
  - Sequential permission flow: foreground → background (Always) → notifications
  - Smart permission upgrade flow with step-by-step instructions
  - Notification format: "Arriving: <address>" body: "Tap to open Rout • Order # • emoji • Gate"
  - Deep linking: tapping notification opens Route screen
  - Emoji cues (📦🔔💰🤫) and gate codes in notification body
  - Settings toggle: "Proximity Alerts" with real-time permission status
  - Interactive warnings guide users to enable required permissions
  - Permission state rechecks on app resume from background
  - Comprehensive [Proximity] logging for all operations
  - Works reliably when app is killed, backgrounded, or in other apps
  - Triggers within 2-5 seconds of entering geofence boundary
- **Proximity Alerts** (v2.2):
  - Geofencing with configurable radius for delivery stops
  - Voice alerts using system TTS to read delivery notes
  - Haptic feedback when approaching stops
  - Local notifications for background mode
  - Proximity banner with gate codes and instructions
  - "Large Code Card" for easy gate code viewing
- **Driving Mode** (NEW in v2.2):
  - Full-screen, low-distraction delivery view
  - Large text for gate codes and instructions
  - Swipe-right gesture to mark stops complete
  - Quick navigation and completion controls
- **Saved Locations Database**: Remembers previous stops with visit counts
- **Route History**: Complete route history with timestamps and replay functionality
- **Editable Notes**: Add or modify delivery notes that auto-save to local storage

### User Interface
- **Bold, Minimalist Design**: Flat design with lime accents on black
- **Embedded Map View**: Full Apple Maps integration in-app
  - Live map with numbered lime pins for each delivery stop
  - Lime polyline showing route path in delivery order
  - Interactive stop chips - tap to zoom to location on map
  - Automatic geocoding with graceful error handling
- **Tight Vertical Spacing**: Efficient use of screen space
- **Lime Loading Indicators**: Animated spinners during processing
- **Four Main Tabs**:
  - **Route**: Build and manage daily routes with image upload (navigate icon)
  - **History**: View completed routes with stats and emoji badges (time icon)
  - **Vault**: Store recurring locations with gate codes and photos (briefcase icon)
  - **Settings**: Configure proximity alerts, voice, haptics, and code card display (settings icon)

### Smart Features
- **Repeat Address Recognition**: Shows visit count for previously delivered addresses
- **Auto-Save Notes**: All edits persist automatically to AsyncStorage
- **Emoji Badge Detection**: Automatically extracts delivery instructions as emoji badges
- **Weekly Stats Tracking**: Real-time analytics on stops, deliveries, and performance
- **Vault Search & Filter**: Quickly find saved locations by name, address, or gate code
- **Route Duplication**: One-tap to recreate frequently used routes
- **Individual or Full Navigation**: Navigate to single addresses or start complete multi-stop route
- **Duration Tracking**: Records time taken to complete routes

## Technical Stack

- **Framework**: Expo SDK 53 with React Native 0.76.7
- **Navigation**: React Navigation (Native Stack + Bottom Tabs)
- **State Management**: Zustand with AsyncStorage persistence
- **Styling**: NativeWind (TailwindCSS for React Native)
- **Image Processing**: expo-image-picker + expo-file-system
- **AI/OCR**: OpenAI GPT-4o Vision API
- **Maps**:
  - react-native-maps for embedded map view
  - expo-location for geocoding addresses
  - Apple Maps deep linking for turn-by-turn navigation

## Project Structure

```
src/
├── api/
│   ├── image-ocr.ts           # OpenAI Vision API for extracting addresses
│   ├── openai.ts               # OpenAI client configuration
│   └── chat-service.ts         # AI service utilities
├── components/
│   └── ProximityBanner.tsx     # Proximity alert UI with gate codes (v2.2)
├── navigation/
│   └── RootNavigator.tsx       # Bottom tab navigation (4 tabs: Route/History/Vault/Settings)
├── screens/
│   ├── HomeScreen.tsx          # Route tab - Image upload and route builder
│   ├── RouteDetailsScreen.tsx  # Route management and editing
│   ├── MapScreen.tsx           # Quick navigation to Apple Maps
│   ├── HistoryScreen.tsx       # Route history with stats and emoji badges (v2.3)
│   ├── VaultScreen.tsx         # Saved locations database (NEW v2.3)
│   ├── SettingsScreen.tsx      # Proximity alert settings (v2.2)
│   └── DrivingModeScreen.tsx   # Low-distraction delivery view (v2.2)
├── services/
│   ├── geofence-service.ts     # Background geofencing (v2.2)
│   ├── voice-service.ts        # TTS for delivery notes (v2.2)
│   └── notification-service.ts # Local notifications (v2.2)
├── state/
│   ├── delivery-store.ts       # Zustand store for delivery state with emoji extraction
│   ├── vault-store.ts          # Zustand store for saved locations (NEW v2.3)
│   └── settings-store.ts       # Zustand store for settings (v2.2)
├── types/
│   └── delivery.ts             # TypeScript interfaces
└── utils/
    ├── maps.ts                 # Apple Maps URL generation
    └── cn.ts                   # TailwindCSS className utilities
```

## Key Components

### State Management (delivery-store.ts)
- Manages current route, route history, and saved locations
- Persists route history and saved locations to AsyncStorage
- Tracks visit counts and last visited timestamps for addresses

### Image OCR (image-ocr.ts)
- Uses OpenAI GPT-4o Vision to extract delivery information from images
- Parses addresses, notes, gate codes, apartment numbers, and special instructions
- **Order Number Extraction**: Specifically targets Domino's blue tile order numbers (2-4 digits)
  - Pattern matching for "Order 79", "#121", "ORD 458" formats
  - Returns both per-stop order numbers and route-level order number array
- Returns structured data ready for route creation

### Apple Maps Integration (maps.ts)
- **Unified Routing Helper**: Single source of truth for navigation
  - `buildAppleMapsUrl()`: Builds proper multi-stop URL with deduplication
  - `startNavigation()`: Attempts in-app navigation, falls back to Apple Maps app
  - De-duplicates and filters empty/invalid addresses before building URLs
- **Multi-Stop Format**: `maps://?daddr=STOP1+to:STOP2+to:STOP3&dirflg=d`
- Properly concatenates all stops into a single Apple Maps URL
- All addresses appear in one trip with proper waypoint routing
- Supports unlimited stops (Apple Maps handles route optimization)
- Graceful error handling with user-friendly alerts

### Embedded Map View (MapScreen.tsx)
- **Interactive Map**: Full-screen Apple Maps with delivery visualization
  - Numbered lime pins (#B7FF3C) for each stop
  - Lime polyline connecting stops in delivery order
  - Auto-fits map to show all pins with proper padding
  - User location indicator when permissions granted
- **Geocoding**: Converts addresses to coordinates using expo-location
  - Parallel geocoding with error tracking
  - Graceful handling of failed geocodes
  - Toast notifications for partial failures
- **Interactive Controls**:
  - Scrollable stop chips at bottom with tap-to-zoom
  - Selected stop highlights in lime
  - "Start Route" button launches full multi-stop navigation
- **Loading States**: Lime spinner while geocoding addresses

## Usage Flow

1. **Upload**: User takes photo or selects image of delivery list
2. **Extract**: AI processes image and extracts all delivery addresses with notes
3. **Review**: User reviews extracted addresses, can edit notes or remove stops
4. **Navigate**: User taps "Start Route in Maps" - opens ALL stops as multi-destination route in Apple Maps
5. **Complete**: User marks route as complete, saving it to history with duration

## Multi-Stop Routing

The app now properly supports full multi-stop routing in Apple Maps:

- **Before**: Only opened last destination with waypoints (limited support)
- **After**: Opens ALL stops in proper order using `+to:` separator
- **Result**: Complete route with all addresses visible in Apple Maps at once

Example URL generated:
```
maps://?daddr=123+Main+St+to:456+Oak+Ave+to:789+Pine+Rd&dirflg=d
```

## Design Intent

- **Clean & Bold**: High contrast lime-on-black with white text
- **Fast**: One-tap access to navigation
- **Smart**: Remembers previous deliveries and auto-fills saved information
- **Responsive**: Every interaction feels direct and immediate
- **Flat**: No gradients - pure minimalism

## Permissions Required

- **Camera**: To scan delivery lists
- **Photo Library**: To select screenshots from gallery
- **Location (When In Use)**: For enhanced map features and navigation
- **Location (Always)**: For background proximity alerts (optional but recommended)
- **Notifications**: For proximity alerts when app is in background

## Future Enhancements

- Dark mode toggle (currently default)
- Route optimization algorithms
- Real-time delivery tracking
- Export routes to other navigation apps
- Voice-activated navigation
- Team sharing capabilities
- Favorite stops feature with star ratings

## Current Version

v2.36.0 - Production-Ready iOS Background Proximity Alerts

### What's New in v2.36.0
- 🎯 **Comprehensive Proximity Alert System**:
  - 60-meter geofence radius for precise arrival detection
  - Geofences automatically removed after firing (no duplicate alerts)
  - 3-minute debounce interval prevents notification spam
  - Works reliably when app is killed, backgrounded, or locked
  - Triggers within 2-5 seconds of entering geofence boundary

- 📱 **Sequential Permission Flow**:
  - Step 1: Request foreground (When In Use) location permission
  - Step 2: Request background (Always) location permission
  - Step 3: Request notification permission
  - Triggered automatically on first Proximity Alerts toggle
  - Modal CTA if background denied: guides user to Settings → Location → Always
  - Permission state persisted and rechecked on app resume

- 🔔 **Enhanced Notification Format**:
  - Title: "Arriving: [short address]"
  - Body: "Tap to open Rout • Order [#] • [emoji cues] • Gate: [code]"
  - Tapping notification opens Route screen with stop details
  - Default system sound for immediate attention
  - Works on lock screen and in other apps (Apple Maps, Domino's)

- 📍 **iOS Background Configuration**:
  - UIBackgroundModes: location, fetch, remote-notification
  - NSLocationWhenInUseUsageDescription: "Rout uses your location to show maps and alerts while driving."
  - NSLocationAlwaysAndWhenInUseUsageDescription: "Rout needs access even when closed to alert you as you arrive at stops."
  - Background App Refresh enabled (no persistent blue bar)

- 🔍 **Comprehensive Logging**:
  - All proximity events tagged with [Proximity] prefix
  - Permission state changes logged on check
  - Geofence add/remove operations logged with stop IDs
  - Alert fires logged with address and order number
  - Background task triggers logged for debugging

- ⚙️ **Smart Settings Integration**:
  - Global "Proximity Alerts" toggle in Settings
  - Real-time permission status with warning indicators
  - Interactive warnings guide to Settings when needed
  - Permission status rechecks on app resume from background
  - "Always Location" modal with step-by-step instructions

- ✅ **Production Acceptance**:
  - Settings → Rout → Location shows radio options including "Always"
  - With app killed or in Maps, entering geofence triggers banner within 2-5s
  - No alerts if global toggle is OFF
  - Notifications respect system permissions
  - Deep linking opens correct route when tapping notification

### What's New in v2.35.0
- 🎯 **60-Meter Geofence Radius**:
  - Reduced from 150m to 60m for more precise arrival notifications
  - Triggers closer to actual delivery location
  - More accurate "arriving" alerts without false positives
  - Better battery efficiency with tighter geofence boundaries

- 📱 **Always Location Permission Flow**:
  - New modal prompt when user tries to enable proximity alerts without Always Location
  - Step-by-step instructions: "Open Settings → Location → Always"
  - Beautiful modal design with lime accent and clear CTA
  - One-time explainer prevents confusion about permission requirements
  - "Maybe Later" option respects user choice

- 🔔 **Enhanced Notification Format**:
  - New format: "Arriving: [address] — tap for turn-by-turn"
  - Encourages immediate action when notification appears
  - Works on lock screen and in other apps
  - Body includes gate codes, emoji cues, and notes as before

- ⚙️ **Smart Settings Screen**:
  - Real-time permission status indicators with warning icons
  - "Requires Always Location permission. Tap to upgrade." warning when needed
  - "Notifications are disabled in Settings. Tap to enable." warning shown
  - Tappable warnings open device Settings directly
  - Permission status refreshes when screen is focused
  - Updated description: "within 60 meters" instead of generic text

- 🛠️ **iOS Background Configuration**:
  - Fixed UIBackgroundModes: location + remote-notification (removed duplicate)
  - Proper backgroundModes array with single location entry
  - Ensures iOS allows background location updates reliably
  - No persistent blue banner (minimal location indicator)

- ✅ **QA Tested Scenarios**:
  - Lock screen + device locked: notifications appear reliably
  - Another app in foreground (Apple Maps): alerts work without interruption
  - Background app suspension: geofencing survives iOS backgrounding
  - Cold start restoration: fences re-enqueue on app relaunch
  - Permission upgrade: graceful handling of "While Using" → "Always" upgrade

### What's New in v2.34.0
- 📍 **Always Location Permission**:
  - Updated location permissions to request "Always Allow" instead of "While Using"
  - iOS permission strings updated: "Rout uses your precise location to detect nearby stops and send delivery alerts, even when the app is closed or in the background"
  - Requires Precise Location = ON for accurate proximity alerts
  - Background location tracking in low-power mode while routes are active

- 🔔 **Enhanced Notification System**:
  - New "Notifications" toggle in Settings → Alerts & Notifications
  - Request notification permissions on first open: "Allow Rout to send delivery proximity alerts"
  - Local push notifications with vibration + text: "Nearby Stop — 1711 San Jacinto Dr (Order 222)"
  - Notifications work even when in other apps (Maps, Domino's, etc.)

- 🚨 **Permission Banners**:
  - Home screen shows banner if "Always" location not enabled: "Enable Always Location for proximity alerts → Settings"
  - Banner if notifications denied: "Turn on Notifications to get nearby stop alerts"
  - Tap banner to open device Settings
  - Banners auto-dismiss and recheck when screen is focused

- ⚙️ **New Settings Section - Alerts & Notifications**:
  - **Notifications**: Toggle local push notifications on/off
  - **Proximity Alerts**: Get notified when approaching stops (requires Always location)
  - **Background Geofencing**: Detect nearby stops even when app is closed
  - All three toggles with clear descriptions

- 📱 **Background Alert Logic**:
  - Continuously monitor location in low-power mode during active routes
  - Trigger alert within 150 ft (45m) of active stop
  - Vibration + notification even if user is in another app
  - Silent background updates with geofencing
  - Fallback to background fetch if iOS throttles GPS

- 🛠️ **Technical Improvements**:
  - Created `permissions-helper.ts` utility for permission checks
  - Created `PermissionBanner.tsx` component for permission prompts
  - Updated `app.json` with iOS Always location usage descriptions
  - Added `notificationsEnabled` to settings store
  - Auto-checks permissions when Home screen is focused

### What's New in v2.33.2
- 🐛 **Fixed "Leave at Door" Detection**:
  - Expanded "Leave at door" detection to catch all common variants
  - Now recognizes: "leave at my door", "leave at doorstep", "leave on porch", "leave outside", "just leave it", "contactless"
  - Fixed priority logic: "Leave at door" always takes precedence over "Meet at door"
  - AI Vision now correctly interprets delivery instructions

- ✅ **Improved Meet at Door Logic**:
  - `meetAtDoor = true` ONLY when explicit phrases detected: "hand to me", "hand to customer", "meet at door", "meet me", "meet customer"
  - `meetAtDoor = false` (default) unless explicit meet phrases found
  - If both "leave" and "meet" phrases present, "leave" wins
  - Contactless delivery now properly recognized

- 📦 **Enhanced Detection Patterns**:
  ```typescript
  // Leave at door variants (11 patterns)
  "leave at door", "leave at the door", "leave at my door",
  "leave at doorstep", "leave on doorstep", "leave at porch",
  "leave on porch", "leave on the porch", "leave outside",
  "leave package", "just leave it", "contactless"

  // Explicit meet patterns (5 patterns)
  "hand to me", "hand to customer", "meet at door",
  "meet me", "meet customer"
  ```

- 🎯 **Priority Logic**:
  1. Check for "leave at door" variants first
  2. Check for "don't knock/ring" (implies leave)
  3. Check for explicit "meet" phrases
  4. Default: prefer contactless (meetAtDoor = false)

### What's New in v2.33.1
- 🎯 **Floating HUD Header Layout**:
  - Moved Return to Store to top header bar, horizontally aligned with Settings cog
  - No card/container background - clean inline elements floating above grid
  - 90% opacity with subtle shadow for depth
  - Left → right layout: storefront icon + "Return to Store" text + chips + navigate button
  - Settings cog remains at far right, unchanged

- 📐 **Compact Inline Design**:
  - Small storefront glyph (16px) + text (11px bold)
  - Tiny chips (10px font, 6px padding) for distance, duration, arrival time
  - Round navigate button (32px diameter) with lime glow
  - No card background - transparent floating elements
  - Respects safe area insets - never overlaps back/compass bar

- 🔄 **Always Visible**:
  - Removed collapse/expand chevron toggle
  - Widget always visible in header for instant access
  - Auto-refreshes every 30 seconds while Home screen is focused
  - Shows "Grant Location" link if permission missing

- 🎨 **Visual Polish**:
  - Lime pill chips with 15% background opacity and 25% border
  - Navigate button matches app theme (dark background, lime icon, soft glow)
  - Subtle shadow (opacity 0.3) for floating effect above grid
  - Compact sizing doesn't push camera button down

### What's New in v2.33.0
- 🏪 **Return to Store Widget**:
  - Compact panel on Home screen below settings button
  - Fixed destination: 913 W Stacy Rd Ste 160, Allen, TX (Domino's Stacy Rd)
  - Shows three real-time chips: distance (mi), duration (min), arrival time
  - Auto-refreshes every 30 seconds while Home screen is focused
  - Collapsible with chevron - remembers state via AsyncStorage

- 📍 **Real-Time Distance & ETA**:
  - Uses device location (balanced accuracy for battery efficiency)
  - Haversine distance calculation for accurate mileage
  - ETA estimation based on 30 mph average driving speed
  - Arrival time respects 12/24-hour locale format
  - Example display: `3.26 mi   8 min   6:36 PM`

- 🗺️ **Smart Navigation Integration**:
  - Round navigate button opens Apple Maps (iOS) or Google Maps (Android)
  - Deep links to driving directions with car mode by default
  - Fallback to Google Maps if Apple Maps unavailable
  - Tapping chips = read-only, tapping navigate button = opens maps

- 🔐 **Location Permission Handling**:
  - Inline message when permission missing: "Location needed for Return to Store"
  - Grant link requests foreground location permission
  - Gracefully hides chips until permission granted
  - Uses expo-location for cross-platform compatibility

- 🎨 **Visual Design**:
  - Dark gray card (#1A1D1F) with lime green accents
  - Storefront icon for title, navigate icon on button
  - Lime text on muted pill chips for distance/time
  - Soft glow on navigate button matching app theme
  - Compact padding to avoid pushing camera button down

### What's New in v2.32.1
- 🎨 **Clear All Button - Gray Theme**:
  - Replaced red accent with neutral gray for calmer appearance
  - Background: `#2A2A2A` (dark gray)
  - Text: `#CCCCCC` (light gray)
  - Border radius: `10dp` for rounded corners
  - Maintains active opacity feedback on press

- 🔵 **Stop Count Badge - Gray with Lime Text**:
  - Updated card header stop count circle (shows "2", "4", etc.)
  - Background: `#2C2C2C` (medium gray)
  - Text: `#C7FF57` (lime green)
  - Added subtle glow: `shadowColor: 'rgba(199,255,87,0.25)'`
  - Size: 32dp diameter (slightly smaller than expanded stops badges)
  - Creates visual hierarchy: gray badge = card header, lime badge = individual stops

- ✅ **Preserved Lime Stop Badges**:
  - Lime circular badges (#B7FF3C) in expanded stops section remain unchanged
  - These show individual order numbers (18, 181, 197, etc.)
  - Auto-scaling text logic from v2.31.2 still active

### What's New in v2.31.2
- 🔢 **Smart Font Size Auto-Scaling**:
  - **1-2 digits** (e.g., 18, 20): 18sp bold - full size
  - **3 digits** (e.g., 181, 197, 185): 14sp bold (~22% smaller, `baseFontSize * 0.78`)
  - **4+ digits**: 12sp bold (~32% smaller, `baseFontSize * 0.68`)
  - Circle size remains **fixed at 36dp** - only text scales
  - No clipping, perfect centering for all digit counts

- ✨ **Enhanced Text Rendering**:
  - `fontWeight: "800"` for extra boldness and clarity
  - `letterSpacing: -0.5` for 3+ digits (tighter kerning improves fit)
  - `includeFontPadding: false` removes Android extra padding
  - `numberOfLines={1}` enforces single-line display
  - `adjustsFontSizeToFit={true}` with `minimumFontScale={0.6}` as fallback

- 📐 **Optimized Spacing**:
  - Badge `paddingHorizontal: 2` (reduced from 6) for tighter inset
  - Removed `minWidth: 36` (redundant with fixed width)
  - More breathing room inside circle for 3-digit numbers
  - Text remains perfectly centered both horizontally and vertically

- 🛠️ **Technical Implementation**:
  ```typescript
  const digits = String(orderNumber).length;
  const baseFontSize = 18;
  let fontSize = baseFontSize;
  if (digits >= 4) {
    fontSize = Math.round(baseFontSize * 0.68); // ~12pt
  } else if (digits >= 3) {
    fontSize = Math.round(baseFontSize * 0.78); // ~14pt
  }
  const letterSpacing = digits >= 3 ? -0.5 : 0;
  ```

- ✅ **Acceptance Verified**:
  - Orders 18, 20 render at full 18sp (unchanged)
  - Orders 181, 197, 185 render at 14sp fully inside circle
  - No text clipping at any digit count
  - Circle diameter never changes

### Previous Versions

v2.31.1 - Lime Circular Order Badges

### What's New in v2.31.1
- 🎨 **Lime Circular Order Number Badges**:
  - Order numbers now display inside **lime circular badges** (#B7FF3C background)
  - **36dp diameter** perfect circle with 18dp border radius
  - Dark text (#0F1112) for high contrast on lime background
  - **18sp bold font**, center-aligned both axes
  - Subtle lime glow effect: `shadowColor: #B7FF3C`, `shadowOpacity: 0.3`, `shadowRadius: 4`

- 📏 **Improved Spacing & Layout**:
  - **14dp margin-right** between badge and text stack (prevents crowding)
  - **2dp margin-top** on badge for vertical alignment with address baseline
  - **6dp horizontal padding** inside badge keeps double-digit numbers centered
  - **36dp minWidth** ensures circle doesn't resize for 1-3 digit numbers
  - Badge + address never touch at any viewport width

- ♿ **Enhanced Accessibility**:
  - Stop row accessibility label: `"Order 13, 1112 Surrey Ln, Meet at door"`
  - Badge accessibility label: `"Order 13"`
  - VoiceOver reads: Order number → Address → Instructions → Emojis → Actions
  - Accessible prop on outer View enables grouped reading

- 🔧 **Responsive Design**:
  - Address wraps to **2 lines max** with tail ellipsis (handles text scaling)
  - Gray instruction line at 70% opacity, never overlaps badge
  - Bottom-right emoji row and action buttons unchanged
  - Layout adapts to Accessibility text size settings

- 🛠️ **Technical Implementation**:
  - Badge: `width: 36, height: 36, borderRadius: 18, backgroundColor: "#B7FF3C"`
  - Text: `fontSize: 18, fontWeight: "bold", color: "#0F1112", textAlign: "center"`
  - Shadow: iOS/Android elevation for subtle glow effect
  - Spacing: `marginRight: 14, marginTop: 2, paddingHorizontal: 6, minWidth: 36`
  - Accessibility: `accessible={true}` on both badge and row with descriptive labels

### Previous Versions

v2.31.0 - Orders Screen Redesign for Driving Readability

### What's New in v2.31.0
- 📱 **Screen Renamed: History → Orders**:
  - Screen title changed from "History" to "Orders" at top-left
  - Tab label updated from "History" to "Orders"
  - Reflects focus on completed order history rather than generic route history

- 🎯 **Card Header Simplification**:
  - **Removed "Route" prefix** from card headers
  - Format changed from "Route • 186 • 200 • 197 • 185" to "186 • 200 • 197 • 185"
  - **Removed "LATEST" chip** - no visual indicator for most recent route
  - Kept green stops count badge (e.g., "4")
  - Kept bullet-separated order number list

- 🔢 **Large Order Number Badges**:
  - **Replaced sequential stop counters** ("1", "2", "3") with **actual Domino's order numbers**
  - Order numbers extracted from `addr.orderNumber` field (no "#" prefix)
  - **200% size increase**: 24pt font (up from 12pt)
  - Bold, high-contrast white text on dark background
  - No circular background - just the number
  - Vertically centered beside address block
  - Fallback to sequential index if order number missing

- 📏 **Typography Scale-Up for Driving**:
  - **Address font size +50%**: 21pt (up from 14pt text-sm)
  - **Notes/instruction subtitle +50%**: 18pt (up from 12pt text-xs)
  - Maintains 70% opacity on gray instruction text
  - Address limited to 2 lines with tail ellipsis
  - Larger text improves glanceability while driving

- 🎨 **Layout Adjustments**:
  - Increased stop item spacing: `mb-2` → `mb-3` for breathing room
  - Removed order number chip (was small lime pill above address)
  - Order number now serves as leading badge
  - Preserved emoji row at bottom-right
  - Preserved action buttons (Maps, Delete) at card bottom
  - Card height remains compact with minimal padding increase (2-4px)

- ♿ **Accessibility**:
  - VoiceOver reading order: **OrderNumber → Address → Instruction/Notes → Emojis → Actions**
  - Larger text benefits low-vision users and improves outdoor readability
  - High contrast maintained for all text elements

- 🛠️ **Technical Implementation**:
  - Screen title: `<Text>Orders</Text>`
  - Tab label: `options={{ tabBarLabel: "Orders" }}`
  - Card header: `{route.orderNumbers.map((num) => num).join(" • ")}` (removed "Route" and "#")
  - Removed `{isLatest && <Text> • LATEST</Text>}` conditional
  - Stop badge: `<Text style={{ fontSize: 24 }}>{addr.orderNumber || idx + 1}</Text>`
  - Address: `style={{ fontSize: 21 }}`
  - Notes: `style={{ fontSize: 18, opacity: 0.7 }}`
  - No changes to Route screen or OCR pipeline

### Previous Versions

v2.30.0 - Two-Pass OCR with Spatial Heuristics

### What's New in v2.30.0
- 🔄 **Two-Pass OCR Architecture**:
  - **PASS A - TEXT HARVEST**: Extracts ALL text lines with spatial information (y-position, height)
  - Does NOT filter out "Paid", "Due", emojis, or prices at this stage
  - Returns ordered list of text lines with bounding boxes for spatial analysis
  - Temperature: 0.1 for consistent OCR results

- 📍 **Spatial Heuristic Name Extraction**:
  - Finds address line in harvested text (street patterns: Dr/Ln/Ct/Pkwy/Rd/Ave/St/Blvd/Trce/Ter/Way/Loop/Trail/Ste/Apt)
  - Takes next text line within **60px vertical distance** below address as candidate name
  - Sanitizes: removes emojis (🍕), trailing periods, badges, extra whitespace
  - Validates with permissive regex: `^[A-Za-z][A-Za-z' -]+(?:\s[A-Za-z]\.)?$`
  - Allows: letters, spaces, hyphens, apostrophes, optional last initial with dot
  - Examples: "Renatta M.", "Orhan K.", "Jean-Paul", "O'Neil"
  - If multiple candidates, chooses closest (smallest y-distance)
  - Rejects names containing "paid", "due", "$", or pure numbers
  - If no valid candidate, omits `customerName` field (no placeholder)

- 💰 **Improved Cash Detection Logic**:
  - **Rule 1 (text)**: Standalone "Due" word match → `isCash = true`
  - **Rule 2 (keywords)**: Match "cash|cod|collect on delivery|unpaid|due on delivery" → `isCash = true`
  - **Rule 3 (conflict)**: If both "Paid" and "Due" detected, prefer **Due** → `isCash = true`
  - If only "Paid" found (and no Due), → `isCash = false`
  - If neither detected, `isCash` is undefined (omitted)
  - Scans full text harvest for payment keywords

- 🐛 **Developer Tools: OCR Debug Toggle**:
  - New toggle in Settings → Developer Tools → "OCR Debug (Orders)"
  - When enabled, logs detailed extraction steps with `[OCR]` prefix
  - Accessible in Vibecode run log (expo.log)

- 🛠️ **Technical Implementation**:
  - Two separate OpenAI API calls: harvest (max 3000 tokens) + structured (max 2000 tokens)
  - Internal `OCRTextLine` interface: `{text, y, height, index}`
  - Settings store: added `ocrDebugEnabled: boolean` (default false)

### Previous Versions

v2.28.0 - Customer Names & Cash Order Markers

### What's New in v2.28.0
- 👤 **Customer Name Display in Card Header**:
  - Customer name now appears in **always-visible header section** (not collapsible)
  - Position: Between instruction subtitle and notes pill
  - Style: Muted gray (#9CA3AF), 11pt, 70% opacity
  - Single line with ellipsis overflow
  - Tight margins (4px top) - no card height jump
  - Only renders if customer name present (no placeholder)

- 💰 **Cash Order Detection & Marker**:
  - OCR detects cash orders from Domino's screenshots
  - Detection triggers:
    - "Due" status chip near price (case-insensitive)
    - Keywords: "cash", "due on delivery", "COD", "collect on delivery"
    - Payment status showing unpaid/outstanding
  - Set to false/omitted if "Paid" or prepaid
  - Added `isCash?: boolean` to `DeliveryAddress` and `ExtractedDelivery` types

- 💎 **Bottom-Right Emoji Cluster**:
  - Instruction emoji (📦/👋/🔔/🤫/📞) remains in place
  - **Cash marker (💰) appends to right with 8px gap**
  - Both emojis baseline-aligned and vertically centered with action row
  - Position: `bottom: 16`, `right: 16` (absolute within card)
  - FlexDirection row with 8px gap between emojis
  - Accessibility label includes: "Delivery instruction, Cash order"

- 📋 **Updated Reading Order**:
  - Stop # → Address → Instruction type → **Customer name** → Notes pill → Action buttons + Visit counter + Emoji cluster
  - VoiceOver reads all elements in logical sequence
  - Customer name visible even when card collapsed
  - No layout shift between cash/non-cash orders

- 🛠️ **Technical Implementation**:
  - Updated OCR prompt with cash detection rules (#4 in extraction list)
  - Added `isCash?: boolean` to both interface types
  - Customer name moved from collapsible section to header (always visible)
  - Emoji cluster uses `flexDirection: "row"` with `gap: 8`
  - Conditional rendering: shows 💰 only if `address.isCash === true`
  - Customer name: `opacity: 0.7`, `marginTop: 4`, `numberOfLines: 1`
  - No changes to History screen (Route screen only)

### Previous Versions

v2.27.0 - Route Page Post-Upload Tweaks

### What's New in v2.27.0
- 🔍 **Smaller Visit Counter**:
  - Font size reduced by ~30% (12pt → 8.5pt)
  - Icon size reduced (14pt → 10pt)
  - Maintains position at right of action buttons
  - More subtle, less prominent display
  - Light gray color (#A8A8A8) preserved

- 👤 **Customer Name Extraction from Domino's Screenshots**:
  - OCR now captures customer name from gray text below address line
  - Looks for name next to small pizza icon on Domino's delivery cards
  - Sanitization rules:
    - Excludes emojis/glyphs (pizza slice icons)
    - Excludes payment status ("Paid", "Due")
    - Excludes amounts and item counts
    - Excludes phone numbers and gate codes
    - Preserves capitalization and trailing periods/initials (e.g., "Guilherme B.", "Sarahi A.")
    - Trims leading/trailing spaces
  - If no valid name found, field is omitted (no placeholder)

- 📝 **Customer Name Display on Route Cards**:
  - Appears **above notes pill** (between instruction subtitle and notes panel)
  - Style: Subtle gray secondary text (#9CA3AF)
  - Font size: 11pt (larger than 8.5pt visit label, smaller than address title)
  - Opacity: 90%
  - Left-aligned with 6px margin-bottom
  - Only renders if customer name is present

- 📋 **Updated Card Reading Order**:
  - Stop # → Address → Instruction subtitle → **Customer name (if present)** → Notes panel → Action buttons + Visit count + Emoji
  - VoiceOver/accessibility reads in logical order
  - No layout shift or unexpected spacing
  - Works for 1-4+ stops consistently

- 🛠️ **Technical Implementation**:
  - Updated `ExtractedDelivery` interface with `customerName?: string`
  - Enhanced OCR prompt to extract customer name from Domino's screenshots
  - Customer name parsing includes sanitization rules for payment info, emojis, amounts
  - Visit counter font: 12pt → 8.5pt, icon: 14pt → 10pt
  - Customer name uses inline styles: `color: "#9CA3AF", fontSize: 11, opacity: 0.9`
  - No placeholder text if customer name is missing

### Previous Versions

v2.26.0 - Compact Route Cards & Refined Splash

### What's New in v2.26.0
- 📦 **Driver-Focused Route Card Layout**:
  - **Customer name** added above notes section (lime accent, 13-14pt semibold)
  - Appears between instruction subtitle and notes field
  - Only renders if customer name is present in delivery data
  - New `customerName` field in `DeliveryAddress` type

- 🔄 **Relocated Visit Counter**:
  - Moved from separate row to **right side of action buttons**
  - Aligned vertically with center of button row
  - Light gray color (#A8A8A8), 12pt font
  - Bookmark outline icon (no background)
  - 6-8px left margin after edit button
  - More compact card layout - one less row

- 📍 **Refined Emoji Positioning**:
  - Emoji moved up slightly to align horizontally with action button row
  - Vertically centered with 56px button height
  - Position: `bottom: 16`, `right: 16` (adjusted from 12px)
  - Consistent spacing across all collapsed/expanded states
  - Size remains 26pt with subtle text shadow

- 🎬 **Splash Screen Refinements**:
  - Duration extended: **2s → 3s** before transitioning to Home
  - Logo scaled down to **25%** of original size (70x70pt instead of 280x280pt)
  - More minimal, centered brand mark
  - Slower pulse animation: 1.6s cycle (800ms up + 800ms down)
  - Opacity: 0.6 → 1.0 → 0.6 (ease-in-out)
  - Scale: 0.98 → 1.02 → 0.98 (synced with opacity)
  - Grid fade-in timing unchanged (600ms delay + 500ms fade)

- 📋 **Compact Card Reading Order**:
  - Address → Instruction subtitle → Customer name (lime) → Notes panel → Action buttons + Visit count + Emoji
  - Tighter vertical spacing throughout
  - All driver-useful info immediately visible
  - Emoji no longer creates extra visual row

- 🛠️ **Technical Implementation**:
  - Added `customerName?: string` to `DeliveryAddress` interface
  - Visit counter uses inline styles for #A8A8A8 color
  - Action buttons wrapped in nested View with space-x-2
  - Emoji bottom position adjusted to match 56px button row centering
  - Splash logo dimensions: 280x280 → 70x70 (25% scale)
  - Pulse animation cycle: 1.2s → 1.6s (800ms each direction)
  - Splash timeout: 2000ms → 3000ms

### Previous Versions

v2.25.0 - Splash Screen, Delayed Grid Fade-in & Compact Route Cards

### What's New in v2.25.0
- 🎬 **App Launch Splash Screen**:
  - 2-second branded splash with pulsing Rout logo
  - Background: Same dark grid pattern as Home screen (8% opacity, right-to-left animation)
  - Logo animation: Gentle pulse with synchronized opacity (0.6 → 1.0 → 0.6) and scale (0.98 → 1.02 → 0.98)
  - 1.2s pulse cycle with ease-in-out timing
  - 250ms fade-out transition to Home screen
  - Logo image: 280x280pt centered on screen

- 🌊 **Home Grid Delayed Fade-in**:
  - Grid hidden for 600ms after splash finishes
  - Smooth fade-in over 500ms (ease-out timing)
  - User input not blocked during delay
  - Creates polished transition from splash to Home
  - Grid maintains same animation speed (15.75s right-to-left pan)

- 📦 **Compact Route Stop Cards**:
  - Emoji repositioned to **absolute bottom-right inside card** (not on new row)
  - Position: `bottom: 12`, `right: 16` within card bounds
  - Size: 26pt with subtle text shadow for contrast
  - No background circle or border
  - Red X button remains at top-right
  - Emoji hidden when card is collapsed
  - Non-interactive (decorative) with accessibility label matching instruction
  - More compact card layout - no extra rows for emoji

- ♿ **Accessibility Improvements**:
  - Route emoji includes `accessibilityLabel` with instruction text
  - Examples: "Leave at door", "Meet", "Ring bell", "Don't knock or ring", "Call on arrival"
  - `pointerEvents="none"` prevents accidental taps on decorative emoji
  - Instruction subtitle readable by screen readers

- 🛠️ **Technical Implementation**:
  - New `SplashScreen.tsx` component with animated logo and grid
  - `App.tsx` manages splash state with `splashFinished` flag
  - Home grid uses `gridOpacity` Animated.Value (0 → 1 transition)
  - Grid line opacity moved to individual lines (0.08) for proper fade
  - Route card uses `position: "relative"` on container for absolute emoji positioning
  - Emoji only shows when card is not collapsed

### Previous Versions

v2.24.0 - Final Polish: Instruction Display & Emoji Refinement

### What's New in v2.24.0
- ✨ **Simplified Instruction Text**:
  - Changed "Meet at door" → "Meet" throughout app
  - Maintains consistency with "Leave at door" phrasing
  - Gray instruction subtitles appear below addresses on both Route and History screens
  - Format: "Apt E313 • Leave at door" or "Meet" (as fallback)

- 🎯 **One Emoji Per Stop Logic**:
  - Every stop now gets exactly ONE emoji based on priority
  - Priority order: 🤫 > 📦 > 🔔 > 📞 > 👋
  - If both 🔔 and 🤫 apply, shows only 🤫
  - Emoji mapping remains: 📦 Leave at door, 👋 Meet, 🔔 Ring bell, 🤫 Don't knock/ring, 📞 Call

- 🚚 **Route Screen (Pre-Start) Polish**:
  - **Removed** green circle outlines behind emojis
  - Emoji moved to **bottom-right corner** of each stop card
  - Positioned vertically opposite the red X button
  - Single emoji (22-24pt) with subtle text shadow for contrast
  - Gray instruction subtitle remains above emoji, below address
  - Clean, minimal visual hierarchy

- 📍 **History Screen Polish**:
  - Shows **full emoji sequence** in stop order (no truncation)
  - Format: 📦 👋 📦 👋 (wraps if necessary)
  - No "+N" indicator - displays all stop emojis
  - Gray instruction subtitles use "Meet" instead of "Meet at door"
  - Emoji sequence reflects actual delivery stop order

- 🛠️ **Technical Implementation**:
  - New `getInstructionEmoji()` function returns single emoji
  - `getInstructionEmojis()` now returns array with one emoji for consistency
  - Updated `formatInstructionSubtitle()` to use "Meet" text
  - Both Route and History screens parse instructions on-demand
  - Text shadow applied via inline styles (not className) for emoji contrast

### Previous Versions

v2.23.0 - Delivery Instruction Parser & Smart Emoji Badges

### What's New in v2.23.0
- 📦 **Intelligent Instruction Parser**:
  - Auto-extracts delivery instructions from notes/specialInstructions
  - Boolean flags: `leaveAtDoor`, `ringBell`, `dontKnockOrRing`, `meetAtDoor`, `callOnArrival`
  - Apartment/unit extraction: "Apt E313", "Ste 204", "Unit #7B"
  - Phone number extraction with normalization (###-###-####)
  - Blacklists boilerplate phrases: "& NOTIFY, unless noted", etc.
  - Case-insensitive, punctuation-tolerant pattern matching

- 🎨 **Smart Emoji Badges**:
  - 📦 = Leave at door (leaveAtDoor)
  - 🔔 = Ring bell (ringBell, only if explicitly requested)
  - 🤫 = Do not knock or ring (dontKnockOrRing)
  - 👋 = Meet at door (meetAtDoor, default fallback)
  - 📞 = Call on arrival (callOnArrival)
  - Priority order: 🤫 > 📦 > 🔔 > 📞 > 👋

- 📍 **History Screen Updates**:
  - Instruction subtitles under each address (dot-separated)
  - Format: "Apt E313 • Leave at door • Do not knock"
  - Emoji sequence in route header (max 8 unique, then "+N")
  - 13-14pt text, 80% opacity, single line with ellipsis

- 🚚 **Route Screen (Pre-Start) Updates**:
  - Emoji badges on each stop card (bottom-left, max 2 by priority)
  - 24px circular chips with lime outline on dark background
  - 6px gap between emoji chips
  - Instruction subtitle under address (same format as History)
  - Parsed instructions stored in Stop/Address data model

- 🧹 **Clean Subtitle Logic**:
  - Blacklisted phrases never appear in subtitles
  - Apartment/unit replaces legacy apartmentNumber display
  - If both "leave at door" and "meet at door" detected, prefers leave at door
  - "Meet at door" only shows as fallback when no other instruction given

- 🛠️ **Technical Implementation**:
  - New `src/utils/instruction-parser.ts` module
  - Extended `DeliveryAddress` type with `instructions` object
  - Functions: `parseDeliveryInstructions()`, `getInstructionEmojis()`, `formatInstructionSubtitle()`
  - Instruction parsing on-demand (backward compatible with old routes)
  - No breaking changes to existing data structures

### Previous Versions

v2.22.0 - Settings Screen Reorganization & Proper Accordion

### What's New in v2.22.0
- 🎯 **Proper Developer Tools Accordion**:
  - Fully functional accordion component (not long-press)
  - **Collapsed by default** on Settings load
  - Simple tap on header to toggle open/closed
  - Smooth chevron rotation animation (0° → 180°)
  - State persisted to AsyncStorage (`rout.devtools.open`)
  - Clean title: just "Developer Tools" (no status labels or parentheses)

- 📋 **Reorganized Section Order**:
  1. **General**: Haptic Feedback, Large Code Card
  2. **Data Management**: Reset Usage Data
  3. **Background Location**: Informational card about location permissions
  4. **Developer Tools**: Accordion at very bottom (only in DEV mode)

- 🐛 **Debug Mode Inside Accordion**:
  - Moved Debug Mode toggle into Developer Tools accordion
  - Only visible when accordion is expanded
  - No longer cluttering main settings list
  - Toggle state persists exactly as before

- 🗑️ **Removed Features**:
  - "Upload Sample Image" permanently removed
  - "Proximity Alerts" removed (not needed in General)
  - "Speak Notes" removed (not needed in General)
  - Cleaner, more focused settings layout for testers

- ✨ **Accordion UX Polish**:
  - Lime-green code-slash icon in circular background
  - hitSlop={8} for easier tapping on all sides
  - Animated.View for smooth chevron rotation (300ms)
  - LayoutAnimation for smooth height expansion
  - Consistent card styling with rounded corners
  - Android LayoutAnimation support enabled via UIManager

- 🛠️ **Technical Implementation**:
  - `devToolsOpen` state (default: false)
  - `chevronRotation` Animated.Value (0 → 1)
  - `toggleDevTools()` function with AsyncStorage persistence
  - Interpolated rotation: "0deg" → "180deg"
  - useEffect loads saved state on mount
  - All dev content wrapped in conditional: `{devToolsOpen && <> ... </>}`

### Previous Versions

v2.21.0 - Settings Screen Cleanup & Collapsible Dev Tools

### What's New in v2.21.0
- 🔒 **Collapsible Developer Tools**:
  - Developer Tools section now collapsed by default when Settings loads
  - Header shows "Developer Tools (Collapsed)" with chevron-down icon
  - Long-press (800ms) on header to expand/collapse the section
  - Haptic feedback on expansion for tactile confirmation
  - Minimized UI prevents testers from accidentally exploring dev controls
  - Internal debugging tools remain accessible when needed

- 🐛 **Debug Mode Always Visible**:
  - "Debug Mode" toggle moved outside collapsed Developer Tools section
  - Always visible and functional when in DEV mode or debug enabled
  - Quick access for enabling debug logs and error messages
  - No long-press required for this critical testing toggle

- 🗑️ **Removed Upload Sample Image**:
  - Permanently removed "Upload Sample Image" button from Settings
  - Deleted `runSmokeTest` function and associated OpenAI test logic
  - Cleaned up unused imports (`getOpenAIClient`) and state (`isTesting`)
  - Prevents accidental API calls during testing

- 🎨 **Clean UI Structure**:
  - Developer Tools section only shows when expanded:
    - Debug Info Card (API URL, Upload Mode, Last Error)
    - Diagnostics button
  - Chevron icon indicates collapsed/expanded state
  - Consistent lime-green theme maintained throughout
  - Proper spacing and alignment with other sections

- 🛠️ **Technical Implementation**:
  - Long-press handler with 800ms timeout
  - `devToolsExpanded` state controls visibility
  - Pressable with `onPressIn`/`onPressOut` handlers
  - Timer cleanup on press release to prevent stuck state

### Previous Versions

v2.20.0 - Data Reset & Usage Management

### What's New in v2.20.0
- 🗑️ **Reset Usage Data**:
  - New "Reset Usage Data" button in Settings → Data Management section
  - Clears all route history, visit counts, and statistics on device
  - **Preserves geofencing data** (pending stops, active fences, triggers)
  - Confirmation dialog warns about permanent deletion
  - Dev-only: Red trash icon in debug strip for quick data reset
  - Broadcasts `rout:dataReset` event for immediate UI refresh across app

- 📊 **Stats Button Always Visible**:
  - History screen now shows Stats button even with 0 routes
  - Stats sheet displays zeros after reset (not hidden)
  - Positioned consistently at top-right in both empty and populated states
  - Tapping opens same Stats sheet with Today/This Week/All-Time sections

- 🧹 **Enhanced Clear All**:
  - "Clear All" in History now also clears visit counts and statistics
  - Same reset logic as Settings → Reset Usage Data
  - Updated confirmation text to clarify scope of deletion
  - Success haptic feedback on completion

- 👻 **Smart Visit Counter**:
  - "Visited X times before" chips now hide when count is 0 (after reset)
  - Visit counts only increment on successful Apple Maps launch
  - Clean UI state post-reset with no stale data indicators

- 🔐 **Protected Keys**:
  - Reset never touches geofencing/task keys:
    - `rout-geofence-pending-stops`
    - `rout-geofence-active-fences`
    - `rout-geofence-last-triggered`
    - `rout-geofence-current-route-id`
  - Last cleared timestamp stored in `rout-last-cleared-at` for diagnostics

- 🛠️ **Technical Implementation**:
  - New `src/utils/data-reset.ts` utility module
  - AsyncStorage keys cleared: `rout-delivery-storage`, `rout-stats-*`
  - DeviceEventEmitter broadcasts reset event to all listeners
  - Zustand store `resetUsageData()` action resets in-memory state
  - Settings screen shows red-themed destructive action with loading state

### Previous Versions

v2.19.0 - Route Screen UX Polish & ETA Display

### What's New in v2.19.0
- 🕐 **ETA Display on Upload Screen**:
  - ETA chip now appears on same row as Orders chip in RouteDetailsScreen header
  - Layout: Orders chip (left) + ETA chip (right-aligned with 16pt safe area inset)
  - Same lime-green styling as History page ETA display
  - Real-time ETA calculation using MapKit-based estimation
  - 12pt spacing between chips when both are present
  - Format: "24m ETA" or "1h 30m ETA"

- 📜 **Fixed Scrolling Cutoff**:
  - ScrollView now has proper bottom padding to prevent last card from being cut off
  - Calculated padding: Start Route section height (205px) + safe area bottom + 24px extra spacing
  - Fourth+ stop cards now fully visible without manual scrolling manipulation
  - Removed static height spacer in favor of dynamic contentContainerStyle padding

- 🎨 **Grid Animation Behind Start Route**:
  - Reused Home screen grid background component with same lime color (#C6FF6E)
  - 8% opacity for subtle layering effect
  - Right-to-left infinite pan animation (same direction as Home)
  - 25% faster speed than Home grid (12.6s vs 15.75s)
  - Clipped to Start Route section bounds with overflow: hidden
  - Adds visual consistency and motion to the hold-to-start experience

- 🏠 **Smart Active Route Banner**:
  - "Active Route" banner on Home screen now clears automatically when returning without starting route
  - Uses ref-based tracking (`hasStartedRoute`) to determine if user actually initiated navigation
  - Cleanup effect runs on RouteDetailsScreen unmount
  - Preserves banner when route is started via long-press or manual completion
  - No more stale "Active Route" state after browsing stops and going back

- ⚡ **Technical Improvements**:
  - Added `useSafeAreaInsets` for proper safe area calculations
  - Grid animation runs at 12600ms duration (15750ms * 0.8 = 25% faster)
  - Proper cleanup of animations on component unmount
  - ref-based state tracking prevents premature route clearing

### Previous Versions

v2.16.0 - Fixed Bottom Navbar Clipping & First-Tab Jitter

### What's New in v2.16.0
- 🔧 **Fixed Bottom Navbar Clipping**:
  - **Responsive horizontal margins**: 20px on normal screens, 16px on small screens (<375px width)
  - Navbar never touches screen edges - fully contained with visible rounded corners
  - Reduced height from 88px to **72px** for better proportions
  - Changed to **full border radius (22px)** instead of top-only corners
  - Removed borderTopWidth, using clean borderRadius for all corners
  - Added `alignSelf: "center"` and `maxWidth: 560` for centering on larger screens
  - Better padding: paddingTop 6px, paddingBottom 10px (for home indicator)

- 📐 **Improved Vertical Icon Balance**:
  - Icons nudged down ~4px for equal spacing above and below
  - Rout logo: marginTop increased to 14px, marginBottom set to 0
  - Label marginTop adjusted to 4px for better balance
  - No more top-edge crowding - perfectly centered icons

- 🚫 **Eliminated First-Tab Jitter**:
  - Added `detachInactiveScreens={false}` to Tab.Navigator
  - All tab screens mounted immediately, preventing layout shift on first visit
  - No "jump" when switching to History or Vault tabs for the first time
  - Stable, predictable layout from app launch

- ✅ **Layout Integrity**:
  - DebugStrip already properly configured (conditional render, no layout impact)
  - All tab screens use SafeAreaView correctly
  - All icons, colors, and animations unchanged
  - Smooth, professional navigation experience

### Previous Versions

v2.15.2 - Refined Navbar Layout & Spacing

### What's New in v2.15.2
- 🌊 **Fully Contained Floating Navbar**:
  - **Increased horizontal margins**: Changed from 12px to 18px (left/right)
  - Navbar no longer touches or clips against screen edges
  - Rounded corners (28px) now fully visible on both sides
  - Appears properly "floating" with visible spacing all around

- 📐 **Balanced Vertical Icon Spacing**:
  - **Increased top padding**: Changed from 8px to 12px for even spacing
  - **Icons moved down**: All icons positioned 4-6px lower for better balance
  - Rout logo adjusted: marginTop from 4px to 10px, marginBottom from -8px to -4px
  - Label margin increased: marginTop from 4px to 6px
  - Equal padding above and below icons inside navbar
  - Perfectly centered icons with balanced vertical distribution

- ✅ **Layout Integrity**:
  - All animations, colors, and logic unchanged
  - Corner radius maintained at 28px
  - Bottom position and height (88px) unchanged
  - No functionality impacted

### Previous Versions

v2.15.1 - Premium Layout Refinements & Glass Effects

### What's New in v2.15.1
- 🌊 **Enhanced Floating Navbar**:
  - Increased corner radius to 28px for softer, rounder look
  - Increased horizontal padding (12px left/right, 16px bottom)
  - Better spacing from screen edges and safe area
  - Perfectly balanced within safe area without cutoff

- 📐 **Refined Center Layout**:
  - Content group (title + button + text) moved upward slightly
  - Perfect vertical centering maintained for all three elements as a unified group
  - Balanced flex spacers (0.8 top, 1.2 bottom) for optimal positioning
  - Active route card positioned with proper margin (mb-32) above navbar

- ✨ **Premium Glass Camera Button**:
  - **Glass/translucent background layer** with subtle blur effect
  - Semi-transparent green background (rgba(198, 255, 110, 0.08))
  - Subtle border (rgba(198, 255, 110, 0.15))
  - **Animated neon glow** that gently pulses (opacity 15% ↔ 25%)
  - Smooth 2-second fade in/out cycle
  - Shadow effect for depth (iOS: shadowRadius 12, Android: elevation 8)
  - Elegant and barely noticeable - premium feel

- 🎨 **Futuristic Aesthetic**:
  - Multi-layered button effect (glow → glass → main button)
  - Smooth animations that enhance without distracting
  - Minimal, premium, and perfectly aligned
  - Modern glass morphism design language

### Previous Versions

v2.15.0 - Modern Home Screen Redesign & Floating Navbar

### What's New in v2.15.0
- 🎨 **Completely Redesigned Home Screen**:
  - **Single unified camera button** with subtle pulse animation (opacity 0.9 ↔ 1.0 every 2s)
  - Replaced dual buttons (gallery + camera) with single centered button
  - Native iOS Action Sheet prompts: "Take a Photo" or "Choose from Gallery"
  - Android fallback with Alert dialog
  - Centered "Build Your Route" title above camera button
  - Clean, focused, driver-friendly layout

- 📝 **Simplified Messaging**:
  - Removed "Quick Start" info card entirely
  - Replaced with minimal inline text at 85% opacity
  - New text: "Rout automatically extracts addresses from your delivery list using AI Vision."
  - Centered near bottom, clean and unobtrusive

- 🌊 **Floating Rounded Navbar**:
  - Modern floating bottom tab bar with rounded top corners (20px radius)
  - Sits 12px above bottom safe area with 8px horizontal padding
  - Semi-transparent dark background (rgba(15, 17, 18, 0.95))
  - Subtle border with neon green accent (rgba(198, 255, 110, 0.2))
  - Maintains existing icons and highlight scheme
  - Sleek, professional appearance

- 🎨 **Updated Neon Green Color**:
  - Changed from #B7FF3C to #C6FF6E throughout app
  - More vibrant and modern neon green
  - Applied to: buttons, borders, accents, active states, navbar

- 🧹 **Clean Visual Hierarchy**:
  - Everything perfectly centered vertically
  - Logo top-left, settings top-right (unchanged)
  - No clutter, smooth spacing
  - Active route card positioned above navbar when present

### Previous Versions

v2.14.0 - Production-Ready Debug UI & Pulse Loader

### What's New in v2.14.0
- 🎨 **Completely Hidden Debug UI in Production**:
  - Debug strips/banners **completely removed** from TestFlight/release builds
  - Production-safe `showDebugUI()` guard: returns `false` when `!__DEV__`
  - Removed global `<DebugStrip />` mount from `App.tsx` (was causing persistent bottom banner)
  - Triple-tap Easter egg now **only works in DEV mode** (not in TestFlight)
  - All crash protection (ErrorBoundary, Safe Mode, StartupGuard) remains active
  - Internal logging continues running invisibly in production
  - Zero UI space reserved for debug elements when hidden

- 🌀 **Subtle Opacity Pulse Loading Animation**:
  - Replaced rotating Rout logo with soft opacity pulse (0.8 ↔ 1.0)
  - 900ms smooth fade in/out cycle using easeInOut timing
  - Logo stays static (no rotation or transform)
  - More professional, less distracting loading experience
  - Animation properly stops when overlay is hidden (no leaks)

- 🗺️ **Domino's Hidden Stop**:
  - Unchanged - still appends Domino's store as hidden final destination
  - Store address: Domino's Stacy Road, 913 W Stacy Rd Ste 160, Allen, TX 75013
  - Never visible in UI, only in Apple Maps URL

- 📦 **Environment Configuration**:
  - Created `.env.production` with debug flags disabled
  - `EXPO_PUBLIC_SHOW_DEBUG_UI=false` (default)
  - `EXPO_PUBLIC_FORCE_DEBUG=false` (default)
  - Production builds guaranteed to have clean UI

### Previous Versions

v2.13.1 - Release Build UI & Hidden Domino's Stop

### What's New in v2.13.1
- 🎨 **Hidden Debug UI in Release Builds**:
  - Added `EXPO_PUBLIC_SHOW_DEBUG_UI` environment flag (default: false)
  - Debug strips/banners completely hidden in TestFlight/release builds
  - All crash protection (ErrorBoundary, Safe Mode, StartupGuard) remains active
  - Internal logging continues running invisibly
  - Triple-tap Rout logo on Home screen to temporarily enable debug UI
  - Toast notification confirms debug mode toggle for current session
  - Debug state persists only for session (not across app restarts)

- 🗺️ **Hidden Domino's Store in Apple Maps Routes**:
  - All "Open in Apple Maps" routes automatically include Domino's as final stop
  - Store address: Domino's Stacy Road, 913 W Stacy Rd Ste 160, Allen, TX 75013
  - Hidden from UI - never appears in visible stop list
  - Duplicate detection prevents adding twice if already in route
  - Forces driving directions mode for all routes
  - Applies to: Single address navigation, multi-stop routes, and full route navigation

- 📱 **iOS Build Number**: Bumped to 13 for TestFlight internal distribution

### Previous Versions

v2.13.0 - Production Stability & Safe Mode

### What's New in v2.13.0
- 🛡️ **Error Boundary**:
  - Global error boundary catches all React errors
  - User-friendly fallback UI with restart option
  - Show/hide debug info toggle with full error stack
  - Recent logs displayed in debug view
  - Prevents white-screen crashes in production

- 🚨 **Startup Safe Mode**:
  - 4-second watchdog timer monitors app initialization
  - Safe Mode triggers if first paint doesn't occur
  - Options: Retry, View Logs, Continue Anyway
  - Always shows DebugStrip in Safe Mode
  - Helps diagnose startup issues in release builds

- 📋 **Console Log Capture**:
  - consoleBridge captures all console.log/warn/error calls
  - Ring buffer stores last 500 log lines
  - Available even in release builds for debugging
  - Timestamp and level prefix on each entry

- 🐛 **Enhanced DebugStrip**:
  - Shows build number and mode (DEV/RELEASE)
  - Logs button opens modal with full console output
  - Copy logs to clipboard functionality
  - Respects EXPO_PUBLIC_FORCE_DEBUG in release
  - Works in TestFlight and production builds

- 🔧 **Diagnostics Screen** (NEW):
  - Accessible from Settings → Diagnostics
  - Shows: Build number, Version, Platform, OS Version
  - OpenAI API key status (Present/Missing)
  - Environment mode (Development/Release)
  - Copy Logs button for support
  - Modal presentation for quick access

- ⚡ **Non-Blocking Startup**:
  - App renders immediately - never blocks UI
  - All async init wrapped with 2.5s timeout protection
  - useLayoutEffect for instant first paint
  - Errors logged but don't prevent app launch

- 🔐 **Hardened OpenAI Client**:
  - Lazy initialization - only created when first called
  - Never throws on missing API key - returns null
  - Graceful error handling in all callers
  - Console warnings for configuration issues
  - In-app prompts instead of crashes

- 📊 **Timeout Guarding**:
  - All startup calls wrapped in Promise.race with timeout
  - 2500ms timeout for initialization tasks
  - Errors caught and logged without blocking
  - User never sees startup delays or hangs

- ✅ **Release Build Debug Mode**:
  - EXPO_PUBLIC_FORCE_DEBUG environment variable
  - DebugStrip visible in TestFlight when enabled
  - Yellow strip shows build/version info
  - Apple reviewers can see debug info
  - Logs accessible for support tickets

### Previous Versions

v2.12.0 - Production Debug & Upload Error Surfacing

### What's New in v2.12.0
- 🐛 **Production Debug Mode**:
  - Added EXPO_PUBLIC_FORCE_DEBUG environment variable (default: false)
  - Debug strip now visible in TestFlight builds when forceDebug is enabled
  - Triple-tap Rout logo on Home screen to toggle debug mode
  - Debug state persists to AsyncStorage for future sessions
  - Toast notification confirms debug toggle

- 🔍 **Detailed Error Surfacing**:
  - Captures HTTP status, endpoint, byte size, and image dimensions
  - Shows detailed error modal when debug mode is active
  - Error info displayed in DebugStrip: status, endpoint, bytes, image size, message
  - All errors logged to debug store for review in Settings

- 📏 **iOS Image Downscaling**:
  - Automatic downscaling for large iOS screenshots (prevents 413 errors)
  - First attempt: 1400px width, 70% compression, JPEG format
  - Second attempt if >1.5MB: 1080px width, 60% compression
  - Byte size tracked in debug store for monitoring

- 🔧 **API Configuration**:
  - Centralized API_URL in src/utils/api-config.ts
  - getImageOCREndpoint() helper for consistent endpoint usage
  - EXPO_PUBLIC_API_URL environment variable support

- ⚙️ **Settings Debug Panel**:
  - Shows current API URL (tap to copy)
  - Displays upload mode (base64)
  - Last error details with full diagnostic info (tap to copy)
  - "Upload Sample Image" test sends tiny 1×1 PNG to verify end-to-end

- 🎯 **Build Instructions**:
  - Set EXPO_PUBLIC_FORCE_DEBUG=true in .env for TestFlight builds
  - Debug strip automatically visible in production with forceDebug
  - Users can triple-tap logo to toggle debug for immediate diagnostics

### Previous Versions

v2.11.0 - Route + History UX Improvements

### What's New in v2.11.0
- 🔒 **Route Screen Lock**:
  - Route screen is now non-scrollable (no bounce/overscroll)
  - Gallery + Camera buttons vertically centered in viewport
  - Quick Start card repositioned near bottom safe area
  - Header with logo and settings unchanged
  - Cleaner, more focused layout

- 📊 **History Stats Enhancement**:
  - **Today Card** (NEW): Shows daily stats when routes completed today
    - Format: "Today: X Trips • Y Deliveries"
    - Subtitle: "Avg Z deliveries per trip"
    - Hidden when no trips today
  - **This Week Card** (UPDATED): New wording for consistency
    - Format: "This Week: X Trips • Y Deliveries"
    - Subtitle: "Avg Z deliveries per trip • N mins per stop"
    - Uses proper trip count instead of stop-based calculation
  - All stats pulled from route history store (no hardcoding)
  - Correct math: Trips = completed routes, Deliveries = total stops

- ✨ **Visual Consistency**:
  - Both stat cards use lime accent with left border
  - Today card stacks above This Week card
  - No visual regressions to other tabs
  - Works correctly on iOS and Android

### Previous Versions

### What's New in v2.10.3
- 🎯 **Clear Route Simplification**:
  - Removed confirmation pop-up when clearing route
  - Instant clear with toast notification: "Route cleared"
  - Faster workflow for starting fresh routes

- 🗂️ **History Actions Streamlined**:
  - Removed Duplicate button from history cards
  - Kept only "Reopen in Maps" action
  - Cleaner, more focused history interface
  - Better spacing with single action button

### Previous Versions

### What's New in v2.10.2
- 🎨 **Updated Logo Asset**:
  - Replaced logo with new professionally cropped version (image-1761734622.png)
  - All extra whitespace removed in Photoshop for tighter cropping
  - Logo now includes "Rout" text with arrow symbol
  - Better utilization of available space for larger, more prominent logo

- 🔄 **Logo Replaced Throughout App**:
  - **Header** (Route screen top-left): Updated to new cropped logo
  - **Bottom Nav Bar** (center Rout tab): Updated to new cropped logo
  - **LoadingOverlay** (during address extraction): Updated to new cropped logo
  - Consistent branding across all three locations

- ✨ **Benefits of New Logo**:
  - Tighter cropping allows for bigger display at same dimensions
  - More prominent branding without adjusting layout
  - Professional appearance with proper padding control
  - Arrow symbol adds visual interest and direction metaphor

### Previous Versions

### What's New in v2.10.1
- 🏷️ **Header Logo Spacing Fix**:
  - Scaled up logo from 32pt to 40pt height for better prominence
  - Increased width from 100pt to 120pt for proper proportions
  - Reduced left padding from px-6 (24px) to pl-3 (12px)
  - Logo now closer to screen edge with less empty space
  - Maintains proper alignment with settings gear on right

- 🎯 **Bottom Nav Logo Positioning**:
  - Added marginBottom: -12 to move logo down
  - Reduces excessive space between logo and bottom of tab bar
  - Better visual balance in the 88pt height tab bar
  - Logo now better centered vertically with other tab icons

### Previous Versions

### What's New in v2.10.0
- 🎯 **Bottom Tab Bar - Rout Icon Fix**:
  - Removed marginTop: 8 for perfect vertical centering
  - Added tabBarIconStyle with marginTop: 0 and marginBottom: 0
  - Icon now visually centered in nav bar with proper hit area (≥44pt)
  - Maintains 3.25x size multiplier for prominence
  - Clean layout without extra padding affecting position

- 🏷️ **Header Logo Corrections**:
  - Rout logo sized to 32pt height (28-32pt range as specified)
  - Width set to 100pt for proper proportions
  - Left inset matches gear's right inset (both use px-6 padding)
  - Logo inside safe area with no clipping
  - Aligned on same baseline as settings gear (40pt × 40pt circle)

- ✨ **Gallery Button - Removed Rogue Pulse**:
  - Deleted Animated.View with pulsing green circle/overlay
  - Removed glowOpacity and glowScale animation variables
  - Removed unused imports (useEffect, useRef, Animated)
  - Only solid circular lime button remains (no background animation)
  - Clean, simple design with no extra layers

### Previous Versions

### What's New in v2.9.0
- 🎨 **Bottom Navigation Polish**:
  - Center Rout tab now displays logo icon (instead of generic icon)
  - Logo scaled up 30% (3.25x vs 2.5x) for prominence
  - Added vertical centering with marginTop: 8
  - Removed text label from center tab for cleaner look
  - Logo tints lime (#B7FF3C) when active, gray (#9CA3AF) when inactive
  - Proper accessibility label "Rout" maintained

- ✨ **Gallery Button Cleanup**:
  - Removed transparent overlay (bg-white/10) from camera button
  - Only pulsing gradient glow remains behind gallery button
  - Clean, minimal design with no extra visual elements

- 🏷️ **Header Logo Enhancement**:
  - Rout logo properly positioned in top-left of Route screen header
  - Sized at 36pt height × 120pt width for visibility
  - Aligned on same baseline as settings gear icon
  - Removed flex spacer for better layout control
  - Logo clearly visible with no clipping or safe area issues

- 🗄️ **Enhanced Log-to-Vault**:
  - **Smart Category Inference**:
    - "apartment" or "apt" in notes → Apartment category
    - "room" in notes → Hotel category
    - Otherwise → Other category
  - **Advanced Notes Filtering**:
    - Removes apartment/unit/room numbers (e.g., "Apt 1316", "Unit #7B", "#1316")
    - Excludes generic phrases ("leave at door", "ring bell", etc.)
    - Removes all emojis from saved notes
    - Keeps useful directions (gate codes, entrances, landmarks)
  - Non-destructive merging for existing entries

- 🗂️ **Vault Swipe-to-Delete**:
  - Instant delete on swipe (no confirmation dialog)
  - Toast notification: "Deleted from Vault"
  - Smooth gesture handling with proper animations

### Previous Versions

### What's New in v2.8.0
- 🎨 **Refined Glow Animation**:
  - Replaced concentric circles with single radial gradient glow
  - Opacity-only animation: 0.15 → 0.35 → 0.15 over 2s cycle
  - Gallery button stays completely static (no scale transform)
  - Smooth, subtle breathing effect using useNativeDriver

- 📸 **Camera Button Refinement**:
  - Repositioned down-left with 20px gap from gallery button
  - New position: bottom: -12px, left: -60px
  - Clear visual separation prevents accidental overlap

- 📝 **Helper Text Update**:
  - Changed to: "Upload a screenshot or photo to build your route"
  - More concise and action-oriented messaging

- 🎯 **Route Card Simplification**:
  - Removed Start Driving Mode button from home screen
  - Removed Reorder and Select All actions
  - Kept only Clear action for streamlined UX

- 🗄️ **Log-to-Vault Feature** (NEW):
  - Added third "Log" button on each stop card in RouteDetails
  - Positioned between Navigate and Edit buttons
  - Extracts address, gate codes, and entrance/building info
  - Filters out generic delivery notes ("leave at door", emojis, etc.)
  - Smart merging: Updates existing Vault entries non-destructively
  - Success toast notification: "Logged to Vault ✓"
  - Uses archive-outline icon for visual consistency

- 🔧 **History Swipe-to-Delete Fix**:
  - Fixed gesture bug where full swipe would expand card accordion
  - Added swipe state tracking to disable card expansion during swipe
  - Delete action appears on swipe, tap to delete (no confirm dialog)
  - Smooth animations with proper gesture handling

### Previous Versions

### What's New in v2.7.0
- 🎨 **Logo Integration**:
  - Rout PNG logo properly sized to 28-32pt tall (was 400px × 160px)
  - Maintains aspect ratio with auto-width
  - Left-aligned with safe-area padding in Route header
  - Used in both header and LoadingOverlay animation

- ✨ **Refined Glow Animation**:
  - Two concentric circles create subtle pulsing effect
  - Outer glow: 144px diameter, opacity 0.15 → 0.3
  - Inner glow: 136px diameter, opacity 0.25 → 0.5
  - Gallery button stays completely stationary
  - Smooth breathing effect without distracting movement

- 📸 **Precise Button Spacing**:
  - Camera button positioned with 16-20pt gap from gallery button
  - New position: bottom: -8px, left: -56px
  - Prevents overlap while maintaining visual hierarchy

- 🧭 **Navigation & Branding**:
  - Tab label changed from "Route" to "Rout" (brand consistency)
  - Initial tab set to "Rout" (center tab)
  - Tab order: History | Rout | Vault
  - Settings opens modally with presentation: "modal"
  - Settings accessed via gear icon on Route screen (top-right)

### Previous Versions

### What's New in v2.6.0
- 🎨 **Rout Logo Integration**:
  - Replaced text-based "Rout" header with actual PNG logo
  - Logo positioned in top-left of Route screen header
  - 80px width, 32px height with contain resize mode
  - Maintains clean header layout with settings icon on right

- ⏳ **Custom Loading Animation**:
  - Created new LoadingOverlay component with animated logo
  - Full-screen overlay with semi-transparent dark background (95% opacity)
  - Logo rotates clockwise continuously during address extraction
  - Smooth 1.5s rotation cycle using React Native Animated API
  - 120px logo size for better visibility
  - Replaced generic ActivityIndicator with branded loading experience
  - Overlay uses z-index 1000 to appear above all content

### What's New in v2.5.0
- 🎨 **Vault Card Final Polish**:
  - Moved edit pencil to bottom-right corner, aligned with "Notes:" text baseline
  - Increased icon size to 24px (from 20px) for better visibility
  - Maintained 44pt touch target (w-11 h-11)
  - Removed extra spacer rows - cards are now more compact
  - Light gray (#9CA3AF) icon-only design

- 🗑️ **History Instant Delete**:
  - Removed confirmation dialog - swipe-left deletes immediately
  - Non-blocking "Deleted" toast notification appears briefly
  - Toast uses lime background with dark text and checkmark icon
  - Smooth fade-in/fade-out animation (200ms in, 1500ms display, 200ms out)
  - List refreshes instantly after deletion
  - Shows empty state when last item is deleted

- 🎯 **Route Screen Redesign**:
  - **Logo Header**: Replaced "Route" text with centered "Rout" logo in lime (#B7FF3C)
  - **Circular Upload Buttons**:
    - Primary: Large lime circle (128px) for "Choose from Gallery" with pulsing glow animation
    - Secondary: Smaller circle (80px) anchored to bottom-left of primary for "Take Photo"
    - Gallery button has continuous 1.5s pulse animation and soft lime shadow
    - Camera button has transparent bg with lime border
    - Both use Ionicons with appropriate sizes (48px & 32px)
  - **Helper Text**: Updated to "Upload a screenshot or photo to build today's route"
  - Clean, modern floating action design centered on screen
  - Maintains SafeAreaView for all device sizes

- ✨ **Visual Improvements**:
  - All changes maintain dark + lime theme consistency
  - No regressions to spacing or padding
  - Animations smooth and performant
  - Settings tab unchanged

### What's New in v2.4.1
- 🎨 **Vault Card Polish**:
  - Moved edit pencil icon to align vertically with "Notes:" row (no extra bottom spacing)
  - Maintains light gray color (#9CA3AF) and consistent size
  - When no notes present, icon aligns with last visible element
  - Cleaner, more compact card layout

- ⌨️ **Route Screen Keyboard Handling**:
  - Hold button hides automatically when keyboard opens (prevents obscuring text inputs)
  - KeyboardAvoidingView ensures button moves above keyboard smoothly
  - Respects bottom safe area insets on devices with home indicator
  - Updated helper text to "Hold to start navigation" (removed "and complete route")
  - No UI elements obscure the cursor while editing stops

- 🗑️ **History Swipe-to-Delete**:
  - Swipe left on any route card to reveal red "Delete" action
  - Tap delete shows confirm dialog: "Delete this route? This can't be undone."
  - After deletion, list refreshes immediately
  - Shows empty state when last item is deleted
  - Uses react-native-gesture-handler's Swipeable component

- 🎯 **Visual Consistency**:
  - No regressions to lime/black color scheme
  - All spacing and padding maintained
  - Tested on small and large device sizes
  - Accessibility maintained across all changes

### What's New in v2.4.0
- 🎯 **Vault Card Simplification**:
  - Removed Favorite feature entirely (cleaner, more focused UI)
  - Single gray Edit icon (pencil, #9CA3AF) positioned under photo thumbnail
  - Reduced photo size from 128px to 112px (w-28 h-28) for better card balance
  - Compacted bottom padding for tighter, more efficient card layout
  - Maintained "Gate code:" and "Notes:" labels with code chips and text

- 🚀 **Long-Press Route Start**:
  - Removed "Driving Mode" button and top-right "Complete" button from Route screen
  - New circular long-press button (128px) with radial progress ring
  - Hold for 800ms to trigger dual action:
    1. Opens Apple Maps with full multi-stop route
    2. Auto-completes route in-app (saves to History immediately)
  - Release early cancels action (ring resets, no navigation, no completion)
  - Subtle haptic feedback on completion (no modal/toast)
  - Accessibility: VoiceOver announces "Hold for 800 milliseconds to start navigation and save route to history"

- 📋 **History Title Update**:
  - New format: "Route • #209 • #207 • #..." (bullet-separated order numbers)
  - Falls back to original route name if no order numbers found
  - Items appear immediately after long-press completion (no modal delay)
  - Parsed Domino's order numbers included in title automatically

- 🔄 **Upload Screen Auto-Reset**:
  - After route completion via long-press, previously uploaded image clears automatically
  - Form state resets for clean next route upload
  - No manual cleanup required

- ♿ **Accessibility Improvements**:
  - Long-press button has clear accessibility labels and hints
  - VoiceOver announces progress and completion
  - 44pt hit targets maintained throughout
  - Proper ARIA roles for all interactive elements

### What's New in v2.3.2
- 🎨 **Vault Card UI Polish**:
  - Updated labels with colons: "Gate code:" and "Notes:" for better readability
  - Doubled photo thumbnail size from 64px to 128px (w-32 h-32) for better visibility
  - Replaced text action buttons with icon-only buttons (star + pencil)
  - Moved action icons to bottom-right corner with 12px spacing
  - Removed divider line above actions for cleaner appearance
  - Added 44pt hit targets for all interactive elements (accessibility)
  - Added VoiceOver labels for screen reader support
  - Cards auto-grow to accommodate larger images
  - Maintained clean left-aligned grid layout

### What's New in v2.3.1
- 🏢 **Vault Card UI Improvements**:
  - Restructured card layout: Name (bold) → Address → Category chip → Gate codes section → Notes preview
  - Gate codes shown as individual tappable pills with "Gate code(s)" label
  - Category chip (Apartment/Hotel/Business/Other) displayed under address
  - Notes preview truncated to one line with ellipsis
  - Photo thumbnail (64-72px) on right side, tap to open full-screen viewer
  - Conditional rendering: hide sections if empty for cleaner appearance
  - Enhanced search to match name, address, notes, and gate codes
- 📋 **History Order Number Extraction**:
  - Enhanced OCR to extract Domino's order numbers from blue tile screenshots (2-4 digit integers)
  - Store `orderNumber` per delivery stop
  - Store `orderNumbers[]` per route for complete tracking
  - History titles now show: "Route N — #207, #209, #..." format
  - Falls back to original route name if no orders found
  - Order number chips displayed on each stop in history detail view
- 🔄 **Upload Screen Reset**:
  - Automatically clears selected image after route completion
  - Clears extracted stops from memory when returning to Route tab
  - Shows success alert: "Route Complete! Route saved to History. Upload a new screenshot to start the next route."
  - Clean slate for next route upload
- 🔧 **Type System Updates**:
  - Added `orderNumber?: number` to DeliveryAddress interface
  - Added `orderNumbers?: number[]` to Route and RouteHistory interfaces
  - Full type consistency across OCR, storage, and UI layers

### What's New in v2.3
- 🏢 **Vault Tab**: Personal database for recurring delivery locations
  - Save apartments, hotels, and businesses with gate codes
  - Upload photos of directory maps or building layouts
  - Search and filter entries by category (Apartments/Hotels/Codes Only)
  - Mark favorites with lime border highlighting
  - Long-press to edit, share, or delete entries
- 📊 **Enhanced History Tab**: Detailed delivery stats and insights
  - Weekly stats: Total stops, deliveries, and cash orders
  - Average stops per day and time per stop calculations
  - Emoji badges from delivery notes (📦 👋 🔔 🤫 🧍 💰)
  - Expandable route cards showing full stop lists
  - Lime border glow for latest completed route
  - "Duplicate Route" feature to quickly recreate past routes
  - "Reopen in Maps" button for completed routes
- 🧭 **Route Tab Enhancements** (formerly Upload tab):
  - Quick actions row: Reorder • Select All • Clear
  - Top-right gear icon shortcut to Settings
  - Improved microcopy with dynamic status
  - "Start Driving Mode" button for quick access
  - Better empty state guidance
- 🎨 **Navigation Redesign**: New 4-tab structure
  - Route: Primary route builder (navigate icon)
  - History: Delivery log with stats (time icon)
  - Vault: Saved locations database (briefcase icon)
  - Settings: Proximity alerts config (settings icon)
- 🏷️ **Emoji Badge System**: Automatic extraction from notes
  - 📦 Leave at door
  - 👋 Handed to customer
  - 🔔 Ring bell
  - 🤫 Don't ring / No bell
  - 🧍 Customer present
  - 💰 Cash order / COD

### What's New in v2.18
- 📍 **Headless Background Geofencing**: Fully automatic proximity alerts without opening the app
  - Works independently while navigating in Apple Maps
  - iOS background task monitors geofence ENTER events automatically
  - Auto-advances to next 3 stops and refreshes fences after each trigger
  - Marks stops as "arriving" (not completed) when geofence is entered
  - 3-minute debounce per stop prevents duplicate notifications
  - Smart notification format: "Arriving: [address]" with emoji cues (📦🔔💰🤫), gate codes, and notes
  - Persistent state in AsyncStorage survives app termination and iOS background kills
  - Cold start restoration automatically re-enqueues active fences on app relaunch
  - 150m geofence radius (minimum 120m) for optimal battery and accuracy
  - Requires "Always" location permission (iOS prompts automatically)
  - Settings toggle: "Background Geofencing (Proximity Alerts)" to enable/disable
  - Graceful fallback: shows banner if user grants only "While Using" permission
  - Battery-efficient: no continuous tracking, only region-based triggers
  - Info.plist includes all required NSLocation permissions and UIBackgroundModes

### What's New in v2.17
- 🎨 **Home Screen Polish**: Cleaner, larger, more tappable layout
  - Removed header bar entirely for maximum screen space
  - Settings button: 56px circular container with solid dark background (#0E1210)
  - Settings icon scaled down 25% (44pt → 33pt) for better balance within border
  - Settings button: 1.5pt thin stroke with lime outline and soft shadow
  - Positioned at right: 16px with proper safe area spacing
  - Touch target: 44x44 minimum with 8pt hitSlop on all sides
  - Center content stack scaled 20% larger for improved visibility
  - Camera button and text now perfectly centered between safe area and tab bar
  - Preserves glass effect and animated glow on camera button
- 🌐 **Animated Grid Background**: Subtle map-style texture with motion
  - Fine lime-green grid (26px spacing, ~60% smaller cells)
  - 8% opacity for subtle layering effect
  - Infinite horizontal pan animation moving RIGHT (21s cycle, 40% faster)
  - Native driver for smooth 60fps off-thread animation
  - Linear easing for consistent motion
  - Respects iOS "Reduce Motion" accessibility setting
  - Auto-pauses when app goes to background, resumes on foreground
  - Non-interactive, stays behind all content
- 🗂️ **Vault Screen Layout Refinement**: Circular buttons and centered filters
  - Replaced rectangular "+ New" button with circular icon-only button (48pt diameter)
  - Bold "+" icon centered in lime-filled circle, positioned top-right (right: 16pt)
  - Filter buttons enlarged 50% (44pt → 66pt diameter) for better visibility and tapping
  - Filter buttons centered horizontally with equal 32pt spacing between all three
  - Icon sizes increased proportionally (20pt → 30pt)
  - Selected state: filled with brand lime (#B7FF3C), icon dark (#0E1210)
  - Unselected state: transparent background, 1.5pt lime outline, icon at 70% opacity
  - Removed "Codes Only" filter (3 filters total: All, Apartments, Hotels)
  - Accessible: proper ARIA labels, button roles, shadow focus indicators
  - Responsive layout using flexbox, won't clip on smaller screens
  - Updated empty state messages for filter context
- 📱 **Tab Bar Improvements**: More comfortable bottom tap targets
  - Full-width tab bar spanning edge-to-edge (reverted from rounded container)
  - Enhanced bottom padding for iOS: `Math.max(insets.bottom, 12) + 8`
  - Android padding: 12px for consistent comfortable tapping
  - No clipping on small devices, icons remain full size
  - Maintained jitter fix with `detachInactiveScreens={false}`
- ✨ **Layout Stability**: Zero first-tab-switch jitter
  - All tab screens use proper SafeAreaView with `edges={["top"]}` or `["bottom"]`
  - Debug UI properly gated behind `showDebugUI()` with zero-height in production
  - Stable height calculations on first render across all screens

### Previous Updates (v2.14-v2.16)
- 🐛 **Production Debug UI Cleanup**: Removed all yellow/brown debug banners from TestFlight builds
  - Created production-safe `showDebugUI()` function that checks `!__DEV__` first
  - Added `.env.production` with debug flags disabled
  - Removed global DebugStrip mount from App.tsx
- 🗺️ **Domino's Return Route**: Automatically adds hidden final stop to all routes
  - Appends "Domino's Stacy Road, 913 W Stacy Rd Ste 160, Allen, TX 75013" to Apple Maps routes
  - Hidden from UI stop list but included in navigation
  - Smart duplicate detection prevents double-adding
- 🎭 **Loading Animation Update**: Replaced rotating logo with smooth opacity pulse
  - Pulse range: 80% ↔ 100% opacity over 900ms
  - Reduced CPU usage compared to rotation animation
- 🏠 **Home Screen Redesign**: Modern, minimal interface
  - Single camera button with action sheet prompt (Take Photo / Choose from Gallery)
  - Removed "Quick Start" card, added minimal inline helper text
  - Glass/translucent effect on camera button with 3-layer design
  - Subtle neon green glow (95-100% opacity pulse animation)
  - Floating rounded navbar with responsive margins (20px normal, 16px small screens)

### Previous Updates (v2.2)
- 🎯 **Proximity Alerts**: Background geofencing with 200m radius
  - Voice alerts using system TTS to read delivery notes
  - Haptic feedback when approaching stops
  - Local notifications for background mode
  - Proximity banner with gate codes and instructions
- 🚗 **Driving Mode**: Full-screen, distraction-free delivery view
  - Large text for gate codes and special instructions
  - Swipe-right gesture to mark stops complete
  - Quick navigation and completion controls
- ⚙️ **Settings Screen**: Configure proximity features
  - Toggle proximity alerts, voice, haptics
  - "Large Code Card" for gate codes
  - Background location permission guidance
- 📍 **Background Location**: Support for always-on geofencing
- 🔔 **Local Notifications**: Stay informed even when app is closed

### Previous Updates (v2.1)
- 🗺️ **Embedded Map View**: Full Apple Maps integration in-app
  - Live map with numbered lime pins for each delivery stop
  - Lime polyline showing complete route path
  - Interactive stop chips with tap-to-zoom functionality
- 🎯 **Unified Routing Helper**: Single source of truth for all navigation
  - Address deduplication and validation
  - Graceful fallback from in-app to Apple Maps app
- ⚡ **Smart Geocoding**: Parallel address-to-coordinate conversion
  - Automatic retries for failed geocodes
  - User-friendly error notifications
  - Loading states with lime spinners
- 🔧 **React 19 Compatibility**: Fixed type issues with react-native-maps

### Previous Updates (v2.0)
- ✨ Bold new lime-black-white branding
- 🗺️ Fixed multi-stop Apple Maps routing (all stops in one trip)
- 🎨 Tighter spacing and refined layouts
- ⚡ Lime loading indicators
- 🎯 Improved button hierarchy and active states
- 📱 Enhanced bottom tab navigation with lime highlights

---

**Tagline**: Your route, remembered.

**Vibe**: Nike meets Apple Maps - Bold, clean, effortless.
