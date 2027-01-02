// Expo config plugin: two settings of the Android build, written as Gradle properties (the ones
// expo-build-properties writes; Expo's and React Native's Gradle plugins read them).
//
// minSdkVersion: the oldest Android the app installs on. The text reader's native code
// (react-native-vision-camera-ocr-plus) uses AHardwareBuffer calls that exist from Android 8
// (API 26), so a build for Expo's default of 24 does not compile.
//
// architectures: the processors the install file carries native code for. The default is four,
// two of them (x86, x86_64) only emulators have; leaving those out makes the file a third the size.
const { withGradleProperties } = require("expo/config-plugins");

module.exports = function withAndroidBuild(config, { minSdkVersion, architectures }) {
  const wanted = {
    "android.minSdkVersion": String(minSdkVersion),
    reactNativeArchitectures: architectures.join(","),
  };
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter(
      (item) => !(item.type === "property" && Object.hasOwn(wanted, item.key)),
    );
    for (const [key, value] of Object.entries(wanted))
      cfg.modResults.push({ type: "property", key, value });
    return cfg;
  });
};
