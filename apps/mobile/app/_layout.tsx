import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { createVaultDeps } from "../src/composition.ts";
import { colors } from "../src/theme.ts";
import { VaultProvider } from "../src/vault-context.tsx";

const centered = {
  flex: 1,
  backgroundColor: colors.ground,
  justifyContent: "center",
  padding: 24,
} as const;

export default function RootLayout() {
  const [deps] = useState(createVaultDeps);
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <VaultProvider
        deps={deps}
        loading={
          <View style={centered}>
            <ActivityIndicator accessibilityLabel="Loading your vault" color={colors.accent} />
          </View>
        }
        failed={
          <View style={centered}>
            <Text accessibilityRole="alert" style={{ color: colors.text, textAlign: "center" }}>
              Your vault could not be opened on this device.
            </Text>
          </View>
        }
      >
        <Stack
          screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.ground } }}
        />
      </VaultProvider>
    </SafeAreaProvider>
  );
}
