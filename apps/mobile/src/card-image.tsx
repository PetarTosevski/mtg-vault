import type { PrintingId } from "@mtg/protocol";
import { Image, StyleSheet, View } from "react-native";
import { imageHeaders } from "./image-headers";
import { colors } from "./theme.ts";

/** Scryfall's image sizes we show: small (146×204) in lists, normal (488×680) for a closer look. */
type Size = "small" | "normal";

/**
 * A printing's card image on Scryfall's image server. Built from the printing
 * id (C6: derive display, store canonical values). Always the whole card,
 * never cropped, so the artist and copyright lines stay visible (S3); fetched
 * at runtime, never committed (S4).
 */
function cardImageUrl(id: PrintingId, size: Size = "small"): string {
  return `https://cards.scryfall.io/${size}/front/${id[0]}/${id[1]}/${id}.jpg`;
}

/** What an `Image` loads a printing's card image from: its address, and who is asking. */
export function cardImageSource(id: PrintingId, size: Size = "small") {
  return { uri: cardImageUrl(id, size), ...imageHeaders };
}

/** A card image beside its name: decorative for screen readers, which read the name. */
export function CardImage({ id, width = 46 }: { id: PrintingId; width?: number }) {
  return (
    <View style={[styles.frame, { width, height: Math.round(width * 1.395) }]}>
      <Image
        source={cardImageSource(id, width > 146 ? "normal" : "small")}
        alt=""
        accessibilityIgnoresInvertColors
        style={styles.image}
        resizeMode="cover"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Card corners are rounded at about 4.75% of the width.
  frame: { borderRadius: 3, overflow: "hidden", backgroundColor: colors.border },
  image: { width: "100%", height: "100%" },
});
