// expo-sqlite on the web runs SQLite as WebAssembly in a worker over OPFS, so
// Metro has to bundle .wasm files. The app only uses expo-sqlite's async API;
// its sync API would also need cross-origin isolation (COOP/COEP headers).
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

if (!config.resolver.assetExts.includes("wasm")) config.resolver.assetExts.push("wasm");

module.exports = config;
