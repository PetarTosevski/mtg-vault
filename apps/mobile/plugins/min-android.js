// Expo config plugin: the oldest Android the app installs on. The text reader's native code
// (react-native-vision-camera-ocr-plus) uses AHardwareBuffer calls that exist from Android 8
// (API 26), so a build for Expo's default of 24 does not compile. Expo's Gradle plugin reads
// this property (the same one expo-build-properties writes).
const { withGradleProperties } = require("expo/config-plugins");

const KEY = "android.minSdkVersion";

module.exports = function withMinAndroid(config, { minSdkVersion }) {
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter(
      (item) => !(item.type === "property" && item.key === KEY),
    );
    cfg.modResults.push({ type: "property", key: KEY, value: String(minSdkVersion) });
    return cfg;
  });
};
