import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { ConvexReactClient } from "convex/react";
import { ActivityIndicator, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AccountGate } from "../src/account-gate.tsx";
import { tokenStorage } from "../src/auth/token-storage";
import { config } from "../src/config.ts";
import { colors, fonts } from "../src/theme.ts";
import { useNightVaultFonts } from "../src/use-night-vault-fonts.ts";

const centered = {
  flex: 1,
  backgroundColor: colors.ground,
  justifyContent: "center",
  padding: 24,
} as const;

const convex = new ConvexReactClient(config.convexUrl);

export default function RootLayout() {
  const fontsReady = useNightVaultFonts();
  const loading = (
    <View style={centered}>
      <ActivityIndicator accessibilityLabel="Loading your vault" color={colors.accent} />
    </View>
  );
  if (!fontsReady) return loading;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <ConvexAuthProvider
        client={convex}
        // Sign-in is by typed code: never look for one in the URL.
        shouldHandleCode={false}
        {...(tokenStorage ? { storage: tokenStorage } : {})}
      >
        <AccountGate
          convex={convex}
          loading={loading}
          failed={
            <View style={centered}>
              <Text
                accessibilityRole="alert"
                style={{ color: colors.text, fontFamily: fonts.body, textAlign: "center" }}
              >
                Your vault could not be opened on this device.
              </Text>
            </View>
          }
        >
          <Stack
            screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.ground } }}
          />
        </AccountGate>
      </ConvexAuthProvider>
    </SafeAreaProvider>
  );
}
