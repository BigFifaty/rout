# Share Extension Setup Guide

This guide explains how to set up the Share Extension for both iOS and Android platforms.

## Android Setup

### 1. Register Native Module

The Android native module needs to be registered in your `MainActivity.java` or `MainActivity.kt`. 

If you're using Expo's managed workflow, you'll need to create a config plugin or add the native code after running `npx expo prebuild`.

**Location:** `android/app/src/main/java/com/fifty/rout/MainActivity.kt` (or `.java`)

Add the ShareIntentPackage to your ReactNativeHost:

```kotlin
import com.fifty.rout.ShareIntentPackage

class MainActivity : ReactActivity() {
    // ... existing code ...
    
    override fun getPackages(): List<ReactPackage> {
        return listOf(
            // ... existing packages ...
            ShareIntentPackage()
        )
    }
}
```

### 2. Intent Filters

The intent filters are already configured in `app.json`. They will be automatically added to `AndroidManifest.xml` when you build the app.

### 3. Testing

1. Build the app: `npx expo run:android`
2. Share an image from Gallery or any app
3. Select "Route" from the share menu
4. The app should open and automatically process the shared image

## iOS Setup

### 1. Add Share Extension Target

The iOS Share Extension requires adding a new target in Xcode:

1. Open your project in Xcode (after running `npx expo prebuild`)
2. File → New → Target
3. Select "Share Extension"
4. Name it "ShareExtension"
5. Bundle Identifier: `com.fifty.rout.ShareExtension`
6. Language: Swift

### 2. Configure App Groups

1. Select your main app target
2. Go to "Signing & Capabilities"
3. Click "+ Capability"
4. Add "App Groups"
5. Create a new group: `group.com.fifty.rout`
6. Repeat for the ShareExtension target

### 3. Add Share Extension Files

The Share Extension files are already created:
- `ios/ShareExtension/ShareViewController.swift`
- `ios/ShareExtension/Info.plist`

Copy these files to your Xcode project:
1. Right-click on the ShareExtension folder in Xcode
2. Add Files to "ShareExtension"
3. Select the files from `ios/ShareExtension/`

### 4. Update Info.plist

Ensure the ShareExtension's Info.plist matches the one in `ios/ShareExtension/Info.plist`. The key settings are:
- `NSExtensionPointIdentifier`: `com.apple.share-services`
- `NSExtensionPrincipalClass`: Your ShareViewController class
- `NSExtensionActivationSupportsImageWithMaxCount`: 10

### 5. Update ShareViewController

The ShareViewController should:
- Accept images (JPEG, PNG, HEIC)
- Save images to the App Group shared container
- Open the main app with `rout://share` URL scheme

### 6. Register Native Module

The iOS native module needs to be registered. Create a bridge file or add it to your AppDelegate:

**Option 1: Using Bridge (Recommended for Expo)**

Create `ios/ShareExtension/ShareIntentModule-Bridge.m`:

```objc
#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(ShareIntentModule, NSObject)

RCT_EXTERN_METHOD(getSharedImages:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(clearShareIntent)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

@end
```

**Option 2: Manual Registration**

If using a custom AppDelegate, register the module in your bridge setup.

### 7. Testing

1. Build the app: `npx expo run:ios`
2. Share an image from Photos or Safari
3. Select "Route" from the Share Sheet
4. The app should open and automatically process the shared image

## Troubleshooting

### Android: Intent not received

- Ensure the intent filters are in `AndroidManifest.xml`
- Check that `ShareIntentModule` is registered in `MainActivity`
- Verify the MIME type is `image/*`

### iOS: Share Extension not appearing

- Ensure the Share Extension target is added and configured
- Check that App Groups are set up for both targets
- Verify the Info.plist settings are correct
- Make sure the Share Extension is included in the build

### Images not processing

- Check console logs for errors
- Verify file permissions
- Ensure the shared container path is accessible
- Check that images are being copied to the cache directory

## Notes

- The Share Extension will appear as "Route" in the Share Sheet
- Only images are supported (JPEG, PNG, HEIC)
- Multiple images are supported (up to 10 on iOS)
- The app will automatically process the first shared image
- Shared images are automatically cleared after processing

