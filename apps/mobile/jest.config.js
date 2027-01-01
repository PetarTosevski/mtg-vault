/** @type {import('jest').Config} */
module.exports = {
  preset: "jest-expo",
  // Generous: the usual 5 s says more about how busy the machine is than about the app.
  testTimeout: 30_000,
  // The camera and its text reader are native: tests get a stand-in that reads what they say.
  moduleNameMapper: {
    "^react-native-vision-camera(-ocr-plus)?$": "<rootDir>/src/testing/camera-stub.tsx",
  },
  testMatch: ["<rootDir>/src/**/*.test.{ts,tsx}", "<rootDir>/app/**/*.test.{ts,tsx}"],
};
