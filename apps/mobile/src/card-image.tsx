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

/**
 * A card image beside its name: decorative for screen readers, which read the
 * name. The small scan (146 wide) blurs on a phone's dense screen well before
 * it is shown at its full width, so wider than 100 takes the normal one.
 */
export function CardImage(props: {
  id: PrintingId;
  width?: number;
  /** The large scan at any width, for a card that is blown up in place. */
  sharp?: boolean;
}) {
  const { id, width = 46, sharp = false } = props;
  return (
    <Framed width={width} source={cardImageSource(id, sharp || width > 100 ? "normal" : "small")} />
  );
}

/** The back every Magic card has, from Scryfall like the faces (S4). */
const CARD_BACK = "https://backs.scryfall.io/normal/0/a/0aeebaf5-8c7d-4636-9e82-8c27447861f7.jpg";

export function CardBack({ width }: { width: number }) {
  return <Framed width={width} source={{ uri: CARD_BACK, ...imageHeaders }} />;
}

function Framed({ width, source }: { width: number; source: ReturnType<typeof cardImageSource> }) {
  return (
    <View
      style={[
        styles.frame,
        // Card corners are rounded at about 4.75% of the width; the scans are white outside them.
        { width, height: Math.round(width * 1.395), borderRadius: Math.max(3, width * 0.0475) },
      ]}
    >
      <Image
        source={source}
        alt=""
        accessibilityIgnoresInvertColors
        style={styles.image}
        resizeMode="cover"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: "hidden", backgroundColor: colors.border },
  image: { width: "100%", height: "100%" },
});
