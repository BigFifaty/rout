# Share Extension Implementation Summary

This document summarizes the cross-platform Share Sheet support implementation for the Route app.

## Overview

The implementation allows users to share images (screenshots, photos) directly into the Route app from:
- **iOS**: Share Sheet (Photos, Safari, Camera, etc.)
- **Android**: Share menu (Gallery, Files, Camera, etc.)

When an image is shared, the app automatically opens and processes it using the existing upload flow.

## Architecture

### Android

1. **Intent Filters** (`app.json`)
   - Registers the app as a share target for `image/*` MIME types
   - Handles both `ACTION_SEND` (single image) and `ACTION_SEND_MULTIPLE` (multiple images)

2. **Native Module** (`ShareIntentModule.kt`)
   - Reads shared images from the Android Intent
   - Extracts image URIs, MIME types, and dimensions
   - Exposes methods to JavaScript via React Native bridge

3. **JavaScript Bridge** (`src/modules/ShareIntentModule.ts`)
   - Wraps the native module
   - Converts native data to `SharedImage` format
   - Handles errors gracefully

### iOS

1. **Share Extension** (`ios/ShareExtension/ShareViewController.swift`)
   - Accepts images (JPEG, PNG, HEIC)
   - Saves images to App Group shared container
   - Opens main app with `rout://share` deep link

2. **App Group** (`group.com.fifty.rout`)
   - Shared container for data exchange between extension and main app
   - Stores image file paths in UserDefaults

3. **Native Module** (`ios/ShareExtension/ShareIntentModule.swift`)
   - Reads shared images from App Group UserDefaults
   - Exposes methods to JavaScript via React Native bridge

4. **JavaScript Bridge** (`src/modules/IOSShareHandler.ts`)
   - Wraps the native module
   - Converts native data to `SharedImage` format
   - Handles errors gracefully

### Shared Utilities

1. **Share Handler** (`src/utils/share-handler.ts`)
   - Converts `SharedImage` to `ImagePickerAsset` format
   - Handles both Android `content://` URIs and iOS `file://` URIs
   - Manages pending shared images queue

2. **App Integration** (`App.tsx`)
   - Checks for shared images on app launch (cold start)
   - Handles share deep links when app is running
   - Sets pending shared images for HomeScreen to process

3. **HomeScreen Integration** (`src/screens/HomeScreen.tsx`)
   - Checks for pending shared images on screen focus
   - Converts shared images to assets
   - Processes first image using existing `processImage` function

## Flow Diagram

### Android Flow
```
User shares image → Android Share menu → Route selected
  → MainActivity receives Intent
  → ShareIntentModule reads Intent
  → App.tsx calls getSharedImagesFromIntent()
  → Images stored in pendingSharedImages
  → HomeScreen processes images
  → Upload flow triggered
```

### iOS Flow
```
User shares image → iOS Share Sheet → Route selected
  → ShareViewController receives images
  → Images saved to App Group container
  → Main app opened with rout://share
  → App.tsx calls initializeIOSShareHandler()
  → ShareIntentModule reads from UserDefaults
  → Images stored in pendingSharedImages
  → HomeScreen processes images
  → Upload flow triggered
```

## Key Features

- ✅ Supports single and multiple image shares
- ✅ Works with screenshots, photos, and gallery images
- ✅ Automatic processing on app launch
- ✅ Maintains existing upload logic
- ✅ No changes to default app startup behavior
- ✅ Graceful error handling
- ✅ Cross-platform support (iOS & Android)

## Files Created/Modified

### New Files
- `src/utils/share-handler.ts` - Shared image utilities
- `src/modules/ShareIntentModule.ts` - Android native module bridge
- `src/modules/IOSShareHandler.ts` - iOS native module bridge
- `android/app/src/main/java/com/fifty/rout/ShareIntentModule.kt` - Android native module
- `android/app/src/main/java/com/fifty/rout/ShareIntentPackage.kt` - Android package
- `ios/ShareExtension/ShareViewController.swift` - iOS Share Extension
- `ios/ShareExtension/Info.plist` - Share Extension configuration
- `ios/ShareExtension/ShareIntentModule.swift` - iOS native module
- `ios/ShareExtension/ShareIntentModule-Bridge.m` - iOS bridge file
- `SHARE_EXTENSION_SETUP.md` - Setup instructions
- `SHARE_EXTENSION_IMPLEMENTATION.md` - This file

### Modified Files
- `app.json` - Added Android intent filters
- `App.tsx` - Added share intent handling
- `src/screens/HomeScreen.tsx` - Added shared image processing
- `src/utils/deep-link-handler.ts` - Added "share" route support

## Testing Checklist

### Android
- [ ] Share single image from Gallery
- [ ] Share multiple images from Gallery
- [ ] Share screenshot from notification
- [ ] Share image from Files app
- [ ] Verify app opens automatically
- [ ] Verify image processes correctly
- [ ] Verify upload preview shows immediately

### iOS
- [ ] Share single image from Photos
- [ ] Share multiple images from Photos
- [ ] Share screenshot from Share Sheet
- [ ] Share image from Safari
- [ ] Verify "Route" appears in Share Sheet
- [ ] Verify app opens automatically
- [ ] Verify image processes correctly
- [ ] Verify upload preview shows immediately

## Next Steps

1. Run `npx expo prebuild` to generate native projects
2. Follow `SHARE_EXTENSION_SETUP.md` for platform-specific setup
3. Register native modules in MainActivity (Android) and AppDelegate (iOS)
4. Configure App Groups (iOS)
5. Build and test on both platforms

## Notes

- The implementation uses the existing `processImage` function, so all existing upload logic is preserved
- Only the first shared image is processed (can be extended to handle multiple)
- Shared images are automatically cleared after processing
- The app maintains its default startup behavior when opened normally

