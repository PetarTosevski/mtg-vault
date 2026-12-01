import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { createVaultDeps } from "../src/composition.ts";
import { colors } from "../src/theme.ts";
import { VaultProvider } from "../src/vault-context.tsx";

export default function RootLayout() {
  const [deps] = useState(createVaultDeps);
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <VaultProvider
        deps={deps}
        loading={
          <View style={{ flex: 1, backgroundColor: colors.ground, justifyContent: "center" }}>
            <ActivityIndicator accessibilityLabel="Loading your vault" color={colors.accent} />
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
