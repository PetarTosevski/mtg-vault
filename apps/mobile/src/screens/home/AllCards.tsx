import type { CopyState } from "@mtg/core";
import type { PrintingId } from "@mtg/protocol";
import { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { cardImageUrl } from "../../card-image.tsx";
import { useSession } from "../../shell/session.tsx";
import { colors, fonts } from "../../theme.ts";
import { usePrintings } from "../../use-printings.ts";
import { useVault } from "../../vault-context.tsx";
import { describeLocation } from "../places/describe.ts";
import { Button, Heading, Muted, Row } from "../places/ui.tsx";

/** Printings drawn at a time: a vault can hold thousands. */
const STEP = 60;

/**
 * Every printing in the vault as a grid of cards (tracer D4, canvas "Desktop ·
 * Collection"), by name; pressing one opens it beside the grid. Filters and
 * search come with S1.
 */
export function AllCards() {
  const { vault } = useVault();
  const { nameOf, opened, setOpened } = useSession();
  const [shown, setShown] = useState(STEP);
  const byPrinting = new Map<PrintingId, CopyState[]>();
  for (const copy of vault.copies()) {
    const alike = byPrinting.get(copy.printingId);
    if (alike) alike.push(copy);
    else byPrinting.set(copy.printingId, [copy]);
  }
  const cards = [...byPrinting].sort(([a], [b]) => nameOf(a).localeCompare(nameOf(b)));
  const drawn = cards.slice(0, shown);
  const printings = usePrintings(drawn.map(([id]) => id));
  const more = Math.min(STEP, cards.length - shown);

  return (
    <View role="group" aria-label="All cards" style={styles.all}>
      <Heading>All cards</Heading>
      {cards.length === 0 ? <Muted>No cards yet: add some, or import a list.</Muted> : null}
      <View style={styles.grid}>
        {drawn.map(([id, copies]) => {
          const [first] = copies;
          if (!first) return null;
          const set = printings?.get(id)?.set.toUpperCase();
          const places = new Set(copies.map((copy) => describeLocation(vault, copy.location)));
          const where =
            places.size === 1 ? describeLocation(vault, first.location) : `${places.size} places`;
          const chosen = opened?.printingId === id;
          return (
            <Pressable
              key={id}
              role="button"
              aria-label={`${nameOf(id)}, ${copies.length === 1 ? "1 copy" : `${copies.length} copies`}, ${where}`}
              aria-pressed={chosen}
              onPress={() => setOpened(first)}
              style={styles.card}
            >
              <View style={[styles.frame, chosen && styles.chosen]}>
                <Image
                  source={{ uri: cardImageUrl(id, "normal") }}
                  alt=""
                  accessibilityIgnoresInvertColors
                  style={styles.image}
                />
              </View>
              <Text numberOfLines={1} style={styles.name}>
                {nameOf(id)}
              </Text>
              <Text numberOfLines={1} style={styles.meta}>
                {[set, `×${copies.length}`, where].filter(Boolean).join(" · ")}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {more > 0 ? (
        <Row>
          <Muted>{`${shown} of ${cards.length} shown`}</Muted>
          <Button
            label={`Show ${more} more`}
            name={`Show ${more} more of all cards`}
            onPress={() => setShown(shown + STEP)}
          />
        </Row>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  card: { width: 150, gap: 6 },
  frame: {
    width: "100%",
    aspectRatio: 63 / 88,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  chosen: { borderWidth: 3, borderColor: colors.accent },
  image: { width: "100%", height: "100%" },
  name: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.text },
  meta: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
});
