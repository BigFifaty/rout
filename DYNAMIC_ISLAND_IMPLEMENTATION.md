# Dynamic Island Live Activity Implementation Summary

## Overview

This document summarizes the implementation of iOS Live Activity and Dynamic Island support for the Route app. The implementation allows delivery information (apartment label, gate code, phone number) to be displayed in the Dynamic Island and Lock Screen, with a Call button in the expanded view.

## Files Created

### iOS Native Files

1. **`ios/Rout/RouteActivityAttributes.swift`**
   - Defines the data structure for Live Activities
   - Contains `ContentState` with `apartmentLabel`, `gateCode`, `phoneNumber`
   - Public struct accessible from both app and extension targets

2. **`ios/Rout/LiveActivityManager.swift`**
   - React Native native module bridge
   - Exposes `startLiveActivity`, `updateLiveActivity`, `endLiveActivity` methods
   - Handles ActivityKit operations with error handling

3. **`ios/Rout/LiveActivityManager.m`**
   - Objective-C bridge for React Native module registration
   - Exports methods to JavaScript

4. **`ios/RouteLiveActivityExtension/RouteLiveActivityWidget.swift`**
   - SwiftUI widget providing Live Activity and Dynamic Island UI
   - Collapsed view: Shows apartment label only
   - Expanded view: Shows apartment label, gate code, and Call button
   - Lock screen UI: Full delivery information with Call button

5. **`ios/RouteLiveActivityExtension/Info.plist`**
   - Extension configuration
   - Sets `NSExtensionPointIdentifier` to `com.apple.widgetkit-extension`

6. **`ios/RouteLiveActivityExtension/README.md`**
   - Setup instructions for Xcode configuration

### JavaScript/TypeScript Files

7. **`src/utils/liveActivity.ts`**
   - Platform-safe wrapper functions
   - Exports: `startRouteLiveActivity`, `updateRouteLiveActivity`, `endRouteLiveActivity`
   - Guards for iOS-only and missing module scenarios

8. **`src/components/LiveActivityTest.tsx`**
   - Test UI component with form inputs
   - Buttons for Start/Update/End Live Activity
   - Only visible in dev mode

### Modified Files

9. **`ios/Rout/Rout.entitlements`**
   - Added `com.apple.developer.ActivityKit` capability

10. **`src/screens/DiagnosticsScreen.tsx`**
    - Added `LiveActivityTest` component (dev mode only)

## Manual Xcode Steps Required

⚠️ **IMPORTANT**: The following steps must be completed in Xcode before the Live Activities will work:

### 1. Add Widget Extension Target

1. Open `ios/Rout.xcworkspace` in Xcode
2. File → New → Target
3. Select "Widget Extension"
4. Name: `RouteLiveActivityExtension`
5. Bundle Identifier: `com.fifty.rout.RouteLiveActivityExtension`
6. Language: Swift
7. Uncheck "Include Configuration Intent"
8. Click Finish

### 2. Configure File Targets

1. Select `RouteActivityAttributes.swift` in the main app target
2. In File Inspector (right panel), under "Target Membership", check both:
   - `Rout` (main app)
   - `RouteLiveActivityExtension`

3. Add `RouteLiveActivityWidget.swift` and `Info.plist` to the extension target:
   - Right-click on `RouteLiveActivityExtension` folder in Xcode
   - Add Files to "RouteLiveActivityExtension"
   - Select the files from `ios/RouteLiveActivityExtension/`

### 3. Set Minimum iOS Version

1. Select the `RouteLiveActivityExtension` target
2. Go to "Build Settings"
3. Set "iOS Deployment Target" to 16.1 or higher

### 4. Configure Extension Capabilities

1. Select the `RouteLiveActivityExtension` target
2. Go to "Signing & Capabilities"
3. Ensure proper signing is configured
4. The extension will inherit ActivityKit capability from the main app

## Testing

### Access Test UI

1. Run the app in dev mode (`__DEV__ === true`)
2. Navigate to Settings → Diagnostics (or use the Diagnostics screen)
3. Scroll to "Live Activity Test" section

### Test Steps

1. **Start Live Activity:**
   - Enter apartment label (e.g., "APT 713")
   - Optionally enter gate code (e.g., "1480")
   - Optionally enter phone number (10-digit US number)
   - Tap "Start Live Activity"
   - Verify it appears in Dynamic Island (iPhone 14 Pro+) or Lock Screen

2. **Update Live Activity:**
   - Change any field values
   - Tap "Update Live Activity"
   - Verify changes reflect immediately in Dynamic Island

3. **Test Call Button:**
   - Expand Dynamic Island (long press or tap)
   - Tap "Call" button
   - Verify phone dialer opens with the number

4. **End Live Activity:**
   - Tap "End Live Activity"
   - Verify it dismisses from Dynamic Island/Lock Screen

### Device Requirements

- **Physical device required** (Live Activities don't work in simulator)
- **iPhone 14 Pro or later** for Dynamic Island (or any iPhone with iOS 16.1+ for Lock Screen)
- **iOS 16.1 or later** (ActivityKit minimum requirement)

## Usage in Production Code

```typescript
import {
  startRouteLiveActivity,
  updateRouteLiveActivity,
  endRouteLiveActivity,
} from "../utils/liveActivity";

// Start a Live Activity
await startRouteLiveActivity({
  stopId: "stop-123",
  apartmentLabel: "APT 713",
  gateCode: "1480",
  phoneNumber: "1234567890",
});

// Update the Live Activity
await updateRouteLiveActivity({
  apartmentLabel: "APT 714",
  gateCode: "1481",
});

// End the Live Activity
await endRouteLiveActivity();
```

## Architecture Notes

- All ActivityKit code is iOS-only (guarded in JavaScript/TypeScript)
- Native module uses Expo autolinking (no manual registration needed)
- Errors are handled gracefully - promises resolve even on errors (errors are logged)
- Test UI is only visible in dev mode (`__DEV__`)
- Phone numbers are formatted as `tel://XXXXXXXXXX` for 10-digit US numbers

## Troubleshooting

### Live Activity doesn't appear

- Verify device is iOS 16.1+
- Check that Live Activities are enabled in Settings → Face ID & Passcode (or Touch ID & Passcode)
- Ensure extension target is properly configured in Xcode
- Verify `RouteActivityAttributes.swift` is added to both targets

### Module not found error

- Ensure `LiveActivityManager.m` is included in the main app target
- Verify Expo autolinking is working (run `npx expo prebuild --clean` if needed)

### Extension build errors

- Verify minimum iOS version is set to 16.1+ for extension target
- Check that all Swift files are added to the correct targets
- Ensure ActivityKit framework is available (should be automatic with iOS 16.1+)

## Summary

✅ All code files have been created
✅ Entitlements updated with ActivityKit capability
✅ Test UI integrated into Diagnostics screen
⚠️ **Manual Xcode configuration required** (see steps above)

Once the Xcode steps are completed, the Live Activity feature will be fully functional on supported devices.

