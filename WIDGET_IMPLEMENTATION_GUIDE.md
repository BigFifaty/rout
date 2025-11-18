# iOS Lock Screen Widget Implementation Guide

This guide provides step-by-step instructions for adding Lock Screen circular widgets to the Rout app.

## ✅ Completed (React Native Side)

The React Native side has been fully implemented:

1. **Deep Link Handler** (`src/utils/deep-link-handler.ts`)
   - Handles `rout://scan` and `rout://photo` deep links
   - Permission management for camera and photo library
   - Pending action queue for cold starts

2. **App.tsx** - Deep link event listeners
   - Listens for deep links on cold start
   - Listens for deep links when app resumes
   - Routes to appropriate flows

3. **HomeScreen.tsx** - Deep link execution
   - Executes pending actions when screen mounts
   - Requests permissions before launching camera/picker
   - Seamless flow matching the big camera button behavior

4. **app.json** - URL Scheme
   - `"scheme": "rout"` already configured
   - Camera and Photo Library usage descriptions present

## 🔧 Native iOS Implementation Required

You need to add a Widget Extension to your iOS project. Follow these steps:

### Step 1: Create Widget Extension in Xcode

1. Open your iOS project in Xcode (`ios/YourApp.xcworkspace`)
2. File → New → Target
3. Select "Widget Extension"
4. Name it: `RoutWidgets`
5. Language: Swift
6. Uncheck "Include Configuration Intent"
7. Click Finish and Activate the scheme when prompted

### Step 2: Widget Bundle (RoutWidgets.swift)

Replace the contents of `RoutWidgets.swift` with:

```swift
import WidgetKit
import SwiftUI

@main
struct RoutWidgetsBundle: WidgetBundle {
    var body: some Widget {
        RoutScanCircular()
        RoutPhotosCircular()
    }
}
```

### Step 3: Scan Widget (RoutScanWidget.swift)

Create a new file `RoutScanWidget.swift`:

```swift
import WidgetKit
import SwiftUI

struct RoutScanProvider: TimelineProvider {
    func placeholder(in context: Context) -> RoutScanEntry {
        RoutScanEntry(date: Date())
    }

    func getSnapshot(in context: Context, completion: @escaping (RoutScanEntry) -> ()) {
        let entry = RoutScanEntry(date: Date())
        completion(entry)
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<RoutScanEntry>) -> ()) {
        let entry = RoutScanEntry(date: Date())
        let timeline = Timeline(entries: [entry], policy: .never)
        completion(timeline)
    }
}

struct RoutScanEntry: TimelineEntry {
    let date: Date
}

struct RoutScanWidgetView: View {
    var entry: RoutScanProvider.Entry
    @Environment(\.widgetFamily) var family

    var body: some View {
        ZStack {
            // Background
            Color(red: 0.06, green: 0.07, blue: 0.07) // #0F1112

            // Lime circle with camera icon
            Image(systemName: "camera.fill")
                .font(.system(size: 18, weight: .bold))
                .foregroundColor(Color(red: 0.06, green: 0.07, blue: 0.07))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(
                    Circle()
                        .fill(Color(red: 0.81, green: 1.0, blue: 0.37)) // #CFFF5E lime
                )
        }
        .widgetURL(URL(string: "rout://scan"))
    }
}

struct RoutScanCircular: Widget {
    let kind: String = "RoutScanCircular"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: RoutScanProvider()) { entry in
            RoutScanWidgetView(entry: entry)
        }
        .configurationDisplayName("Scan")
        .description("Quick access to scan delivery lists")
        .supportedFamilies([.accessoryCircular])
    }
}
```

### Step 4: Photos Widget (RoutPhotosWidget.swift)

Create a new file `RoutPhotosWidget.swift`:

```swift
import WidgetKit
import SwiftUI

struct RoutPhotosProvider: TimelineProvider {
    func placeholder(in context: Context) -> RoutPhotosEntry {
        RoutPhotosEntry(date: Date())
    }

    func getSnapshot(in context: Context, completion: @escaping (RoutPhotosEntry) -> ()) {
        let entry = RoutPhotosEntry(date: Date())
        completion(entry)
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<RoutPhotosEntry>) -> ()) {
        let entry = RoutPhotosEntry(date: Date())
        let timeline = Timeline(entries: [entry], policy: .never)
        completion(timeline)
    }
}

struct RoutPhotosEntry: TimelineEntry {
    let date: Date
}

struct RoutPhotosWidgetView: View {
    var entry: RoutPhotosProvider.Entry
    @Environment(\.widgetFamily) var family

    var body: some View {
        ZStack {
            // Background
            Color(red: 0.06, green: 0.07, blue: 0.07) // #0F1112

            // Lime circle with photos icon
            Image(systemName: "photo.on.rectangle.angled")
                .font(.system(size: 18, weight: .bold))
                .foregroundColor(Color(red: 0.06, green: 0.07, blue: 0.07))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(
                    Circle()
                        .fill(Color(red: 0.81, green: 1.0, blue: 0.37)) // #CFFF5E lime
                )
        }
        .widgetURL(URL(string: "rout://photo"))
    }
}

struct RoutPhotosCircular: Widget {
    let kind: String = "RoutPhotosCircular"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: RoutPhotosProvider()) { entry in
            RoutPhotosWidgetView(entry: entry)
        }
        .configurationDisplayName("Photos")
        .description("Quick access to upload delivery photos")
        .supportedFamilies([.accessoryCircular])
    }
}
```

### Step 5: Configure Info.plist for Widget Extension

In your Widget Extension's `Info.plist`, ensure these keys exist:

```xml
<key>NSExtension</key>
<dict>
    <key>NSExtensionPointIdentifier</key>
    <string>com.apple.widgetkit-extension</string>
</dict>
```

### Step 6: Add Widget to App's Info.plist

In your main app's `Info.plist` (ios/YourApp/Info.plist), add:

```xml
<key>NSUserActivityTypes</key>
<array>
    <string>RoutScanIntent</string>
    <string>RoutPhotosIntent</string>
</array>
```

### Step 7: Configure App Groups (Optional but Recommended)

For sharing data between app and widgets:

1. In Xcode, select your main app target
2. Go to "Signing & Capabilities"
3. Click "+ Capability" → "App Groups"
4. Add: `group.com.0xfifty.rout`
5. Repeat for Widget Extension target

### Step 8: Build and Test

1. Build the widget extension scheme
2. Run the app on a physical device (widgets don't work in simulator for Lock Screen)
3. Lock your device
4. Long-press on Lock Screen → Customize
5. Tap on widget areas
6. Search for "Rout" and add both widgets
7. Test tapping each widget

## 🎨 Color Reference

- **Lime/Accent**: `#CFFF5E` or RGB(0.81, 1.0, 0.37)
- **Dark Background**: `#0F1112` or RGB(0.06, 0.07, 0.07)
- **Dark Icon Color**: `#0F1112` (matches app background)

## 🏠 Optional: Home Screen Quick Actions

Add to your main app's `Info.plist`:

```xml
<key>UIApplicationShortcutItems</key>
<array>
    <dict>
        <key>UIApplicationShortcutItemType</key>
        <string>com.0xfifty.rout.scan</string>
        <key>UIApplicationShortcutItemTitle</key>
        <string>Scan</string>
        <key>UIApplicationShortcutItemIconType</key>
        <string>UIApplicationShortcutIconTypeCamera</string>
        <key>UIApplicationShortcutItemUserInfo</key>
        <dict>
            <key>url</key>
            <string>rout://scan</string>
        </dict>
    </dict>
    <dict>
        <key>UIApplicationShortcutItemType</key>
        <string>com.0xfifty.rout.photos</string>
        <key>UIApplicationShortcutItemTitle</key>
        <string>Photos</string>
        <key>UIApplicationShortcutItemIconType</key>
        <string>UIApplicationShortcutIconTypePhoto</string>
        <key>UIApplicationShortcutItemUserInfo</key>
        <dict>
            <key>url</key>
            <string>rout://photo</string>
        </dict>
    </dict>
</array>
```

Then handle in AppDelegate (if using):

```swift
func application(_ application: UIApplication,
                performActionFor shortcutItem: UIApplicationShortcutItem,
                completionHandler: @escaping (Bool) -> Void) {
    if let urlString = shortcutItem.userInfo?["url"] as? String,
       let url = URL(string: urlString) {
        // This will trigger your React Native deep link handler
        RCTLinkingManager.application(application, open: url, options: [:])
        completionHandler(true)
        return
    }
    completionHandler(false)
}
```

## ✅ Testing Checklist

- [ ] Lock Screen widgets appear in widget gallery
- [ ] Scan widget shows lime circle with camera icon
- [ ] Photos widget shows lime circle with image icon
- [ ] Tapping Scan widget unlocks and opens camera immediately
- [ ] Tapping Photos widget unlocks and opens photo picker immediately
- [ ] Works from cold start (app not running)
- [ ] Works from background (app already running)
- [ ] Camera permission prompts work correctly
- [ ] Photo library permission prompts work correctly
- [ ] Widgets match app's lime/dark theme
- [ ] Home screen quick actions work (if implemented)

## 🐛 Troubleshooting

**Widget not appearing:**
- Ensure widget extension target is included in your build
- Check that `NSExtension` configuration is correct in Info.plist
- Try cleaning build folder and rebuilding

**Deep links not working:**
- Verify URL scheme "rout" is in app.json and Info.plist
- Check that deep link handler is properly initialized in App.tsx
- View console logs to see if deep links are being received

**Permissions not working:**
- Ensure usage descriptions are in main app's Info.plist
- Permissions must be requested by main app, not widget extension

**Colors look wrong:**
- Double-check RGB values: Lime = (0.81, 1.0, 0.37), Dark = (0.06, 0.07, 0.07)
- Test in both light and dark mode

## 📚 Additional Resources

- [Apple WidgetKit Documentation](https://developer.apple.com/documentation/widgetkit)
- [Lock Screen Widgets WWDC22](https://developer.apple.com/videos/play/wwdc2022/10050/)
- [App Intents Documentation](https://developer.apple.com/documentation/appintents)

---

**Note**: This implementation uses the simpler `.widgetURL()` approach for deep linking. For more advanced features (like configurable widgets), you can implement AppIntents in iOS 16+.
