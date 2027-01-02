import type { GoldfishGame } from "@mtg/core";
import type { GoldfishZone, PrintingId } from "@mtg/protocol";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CardBack, CardImage } from "../../card-image.tsx";
import { colors, fonts } from "../../theme.ts";
import { Draggable, DropZone } from "./drag.tsx";
import { CARD, GAP } from "./layout.ts";

type Pile = Extract<GoldfishZone, "library" | "graveyard" | "exile">;
export const PILE_NAMES: Readonly<Record<Pile, string>> = {
  library: "Library",
  graveyard: "Graveyard",
  exile: "Exile",
};

/** The piles on the right: the library, the graveyard above it, and above that exile, on its side. */
export function Piles(props: {
  game: GoldfishGame;
  width: number;
  open: string | null;
  onOpen: (pile: Pile) => void;
}) {
  const { game, width, open, onOpen } = props;
  const height = Math.round(width * CARD);
  const pile = (zone: Pile) => {
    const cards = game.zones[zone];
    const top = cards.at(-1);
    const shown = zone !== "library" && top ? game.cards.get(top) : undefined;
    const aside = zone === "exile";
    const face: ReactNode =
      zone === "library" && cards.length > 0 ? (
        <CardBack width={width} />
      ) : shown ? (
        <CardImage id={shown.printingId} width={width} />
      ) : (
        <View style={[styles.empty, { width, height }]} />
      );
    return (
      <DropZone
        zone={zone}
        style={{ width: aside ? height : width, height: aside ? width : height }}
      >
        <Carried card={zone === "library" ? undefined : top} printingId={shown?.printingId}>
          <Pressable
            role="button"
            accessibilityLabel={`${PILE_NAMES[zone]}: ${cards.length} ${cards.length === 1 ? "card" : "cards"}`}
            aria-expanded={open === zone}
            onPress={() => onOpen(zone)}
            style={[styles.pile, { width: aside ? height : width, height: aside ? width : height }]}
          >
            <View style={[aside && styles.aside, zone === "library" && styles.stack]}>{face}</View>
            <View style={styles.tag}>
              <Text
                numberOfLines={1}
                style={styles.tagText}
              >{`${PILE_NAMES[zone]} ${cards.length}`}</Text>
            </View>
          </Pressable>
        </Carried>
      </DropZone>
    );
  };
  return (
    <View style={styles.piles}>
      {pile("exile")}
      {pile("graveyard")}
      {pile("library")}
    </View>
  );
}

/** The top card of a pile can be carried off it. */
function Carried(props: {
  card: string | undefined;
  printingId: PrintingId | undefined;
  children: ReactNode;
}) {
  const { card, printingId, children } = props;
  return card && printingId ? (
    <Draggable card={card} printingId={printingId}>
      {children}
    </Draggable>
  ) : (
    children
  );
}

const styles = StyleSheet.create({
  piles: { flex: 1, justifyContent: "flex-end", alignItems: "center", gap: GAP },
  pile: { alignItems: "center", justifyContent: "center" },
  aside: { transform: [{ rotate: "90deg" }] },
  // The edge of the cards below the top one.
  stack: { boxShadow: "2px 2px 0 #3A2A1C, 4px 4px 0 #241A12", borderRadius: 4 },
  empty: {
    borderRadius: 5,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: "dashed",
  },
  tag: {
    position: "absolute",
    bottom: 2,
    // A narrow pile's name may stand out of it.
    minWidth: 84,
    alignItems: "center",
    paddingHorizontal: 2,
    paddingVertical: 1,
    borderRadius: 8,
    backgroundColor: colors.ground,
  },
  tagText: { color: colors.text, fontFamily: fonts.bodyMedium, fontSize: 11 },
});
