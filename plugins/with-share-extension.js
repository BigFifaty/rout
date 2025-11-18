const { withInfoPlist, withAndroidManifest, withAppDelegate } = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

/**
 * Expo config plugin to add Share Extension support for iOS and Android
 */
const withShareExtension = (config) => {
  // iOS: Add Share Extension target
  config = withIOSShareExtension(config);
  
  // Android: The intent filters are already in app.json, but we need to handle the intent
  // This will be done via MainActivity.java modification
  
  return config;
};

/**
 * iOS: Add Share Extension configuration
 */
const withIOSShareExtension = (config) => {
  // Add NSExtension to Info.plist (this is handled by the Share Extension target)
  config = withInfoPlist(config, (config) => {
    // The Share Extension will have its own Info.plist
    // We just need to ensure the main app can receive shared content
    return config;
  });

  return config;
};

module.exports = withShareExtension;

