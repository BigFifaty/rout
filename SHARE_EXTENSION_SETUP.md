# Share Extension Setup Guide

This document describes the Share Extension implementation for the Rout iOS app that allows users to share images from the iOS share sheet directly to the app for OCR processing.

## Files Created

### iOS Share Extension
- `ios/RouteShareExtension/ShareViewController.swift` - Main share extension view controller
- `ios/RouteShareExtension/Info.plist` - Extension configuration
- `ios/RouteShareExtension/RouteShareExtension.entitlements` - Extension entitlements with App Group

### Native Module
- `ios/Rout/SharedImageManager.swift` - Swift native module to access App Group shared container
- `ios/Rout/SharedImageManager.m` - Objective-C bridge for the native module

### TypeScript/React Native
- `src/utils/shared-image-manager.ts` - TypeScript wrapper for SharedImageManager native module
- Updated `src/utils/deep-link-handler.ts` - Added support for `import-shared-image` route
- Updated `src/screens/HomeScreen.tsx` - Added handling for shared images

### Configuration
- Updated `ios/Rout/Rout.entitlements` - Added App Group identifier

## Manual Xcode Setup Required

### 1. Create Share Extension Target

1. Open `ios/Rout.xcworkspace` in Xcode
2. File → New → Target
3. Select "Share Extension" under iOS
4. Product Name: `RouteShareExtension`
5. Bundle Identifier: `com.fifty.rout.RouteShareExtension`
6. Language: Swift
7. Click Finish

### 2. Replace Generated Files

1. Delete the auto-generated `ShareViewController.swift` in the RouteShareExtension folder
2. Add the provided `ShareViewController.swift` from `ios/RouteShareExtension/ShareViewController.swift` to the RouteShareExtension target
3. Replace the `Info.plist` in RouteShareExtension with the provided one
4. Add the `RouteShareExtension.entitlements` file to the RouteShareExtension target

### 3. Configure App Group

1. Select the **Rout** target → Signing & Capabilities
2. Click "+ Capability" → Add "App Groups"
3. Add group: `group.com.fifty.rout`
4. Select the **RouteShareExtension** target → Signing & Capabilities
5. Click "+ Capability" → Add "App Groups"
6. Add the same group: `group.com.fifty.rout`

**Important**: Both the main app and extension must have the same App Group identifier.

### 4. Add Native Module Files to Main App Target

1. Select `ios/Rout/SharedImageManager.swift` in Project Navigator
2. In File Inspector, ensure "Rout" target is checked (NOT RouteShareExtension)
3. Do the same for `ios/Rout/SharedImageManager.m`

### 5. Verify URL Scheme

The URL scheme `route://` is already registered in `ios/Rout/Info.plist`. Verify it exists:
- `CFBundleURLSchemes` should include `rout`

### 6. Build Settings

1. Select RouteShareExtension target
2. Build Settings → Deployment Target should match main app (15.1)
3. Ensure Swift version matches main app (5.0)

## How It Works

1. **User shares an image** from Photos or any app using the iOS share sheet
2. **Share Extension activates** and receives the image
3. **Image is saved** to App Group shared container with a unique ID
4. **Main app is opened** via URL scheme: `route://import-shared-image?imageId=<uuid>`
5. **React Native receives the deep link** and navigates to HomeScreen
6. **HomeScreen loads the image** from shared container using SharedImageManager
7. **Image is processed** through the existing OCR pipeline
8. **Shared image is deleted** after processing

## Testing

1. Build and run the app on a device
2. Open Photos app and select an image
3. Tap Share button
4. Scroll to find "Rout" in the share sheet
5. Tap "Rout" to share the image
6. The app should open and automatically process the image through OCR

## Troubleshooting

### Share Extension doesn't appear in share sheet
- Verify the extension target is included in the build
- Check that Info.plist has correct NSExtension configuration
- Ensure the extension is signed with the same team as the main app

### "Failed to access App Group container" error
- Verify both app and extension have the same App Group identifier
- Check that App Groups capability is enabled for both targets
- Ensure the group identifier matches exactly: `group.com.fifty.rout`

### Image not loading in main app
- Check Xcode console for SharedImageManager errors
- Verify the imageId is being passed correctly in the URL
- Check that the file exists in the shared container path

### URL scheme not opening app
- Verify `route://` is registered in Info.plist
- Check that the URL format is correct: `route://import-shared-image?imageId=<uuid>`
- Ensure the app is installed and not just running in simulator

## Notes

- The Share Extension only accepts single images (configured in Info.plist)
- Images are stored temporarily in the shared container and deleted after processing
- The extension uses the same App Group as any future Live Activity extensions
- The URL scheme `route://` is already used for other deep links (scan, photo, share)
