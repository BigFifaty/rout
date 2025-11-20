# Route Live Activity Extension Setup

This extension provides Live Activity and Dynamic Island support for the Route app.

## Xcode Setup (Manual Steps Required)

After creating the files, you need to complete the following steps in Xcode:

### 1. Add Widget Extension Target

1. Open `ios/Rout.xcworkspace` in Xcode
2. File → New → Target
3. Select "Widget Extension"
4. Name: `RouteLiveActivityExtension`
5. Bundle Identifier: `com.fifty.rout.RouteLiveActivityExtension`
6. Language: Swift
7. Uncheck "Include Configuration Intent"
8. Click Finish and Activate the scheme when prompted

### 2. Add Files to Extension Target

1. Select `RouteActivityAttributes.swift` in the main app target
2. In File Inspector (right panel), under "Target Membership", check both:
   - `Rout` (main app)
   - `RouteLiveActivityExtension`
3. Add `RouteLiveActivityWidget.swift` and `Info.plist` to the extension target

### 3. Configure Extension Capabilities

1. Select the `RouteLiveActivityExtension` target
2. Go to "Signing & Capabilities"
3. Ensure the bundle identifier matches: `com.fifty.rout.RouteLiveActivityExtension`
4. Add "App Groups" capability if needed (for shared data)
5. The extension will inherit ActivityKit capability from the main app

### 4. Set Minimum iOS Version

1. Select the `RouteLiveActivityExtension` target
2. Go to "Build Settings"
3. Set "iOS Deployment Target" to 16.1 or higher (ActivityKit requirement)

### 5. Update Info.plist

The `Info.plist` should already be configured, but verify:
- `NSExtensionPointIdentifier` is set to `com.apple.widgetkit-extension`

## Testing

1. Build and run on a physical device (Live Activities don't work in simulator)
2. Device must be iPhone 14 Pro or later (Dynamic Island) or any iPhone with iOS 16.1+
3. Access the test UI via Diagnostics screen (dev mode only)
4. Start a Live Activity and verify it appears in Dynamic Island/Lock Screen

