import { Fraunces_600SemiBold } from "@expo-google-fonts/fraunces/600SemiBold";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { useFonts } from "expo-font";
import { useEffect } from "react";
import { fonts } from "./theme.ts";

/**
 * Loads the Night Vault fonts (only the weights in use). Returns true once the
 * app can render: when they loaded, or when loading failed, in which case the
 * system font stands in rather than keeping the vault from opening.
 */
export function useNightVaultFonts(): boolean {
  const [loaded, error] = useFonts({
    [fonts.display]: Fraunces_600SemiBold,
    [fonts.body]: Inter_400Regular,
    [fonts.bodyMedium]: Inter_500Medium,
    [fonts.bodySemibold]: Inter_600SemiBold,
  });
  useEffect(() => {
    if (error) console.error(error);
  }, [error]);
  return loaded || error !== null;
}
