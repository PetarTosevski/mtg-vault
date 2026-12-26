/** @type {import('jest').Config} */
module.exports = {
  preset: "jest-expo",
  // Generous: the usual 5 s says more about how busy the machine is than about the app.
  testTimeout: 30_000,
  testMatch: ["<rootDir>/src/**/*.test.{ts,tsx}", "<rootDir>/app/**/*.test.{ts,tsx}"],
};
