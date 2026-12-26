import type { CopyState } from "@mtg/core";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { useSession } from "../../shell/session.tsx";
import { colors, fonts } from "../../theme.ts";
import { useVault } from "../../vault-context.tsx";
import { Marks } from "../places/marks.tsx";
import { Button, Muted, Row } from "../places/ui.tsx";

/** Unfiled cards drawn at a time: an import can leave thousands there (mtg-e3t.37). */
const STEP = 50;

/** The Unfiled pile and its cards, folded or not (mtg-e3t.18). */
export function Unfiled() {
  const { vault } = useVault();
  const { unfiledOpen, setUnfiledOpen } = useSession();
  const [shown, setShown] = useState(STEP);
  const cards = vault.copiesAt({ kind: "unfiled" });
  const more = Math.min(STEP, cards.length - shown);
  return (
    <View style={styles.pile}>
      <Pressable
        style={styles.tile}
        role="button"
        accessibilityLabel={`Unfiled: ${cards.length} ${cards.length === 1 ? "card" : "cards"}`}
        aria-expanded={unfiledOpen}
        onPress={() => setUnfiledOpen(!unfiledOpen)}
      >
        <View>
          <Text style={styles.stat}>{cards.length}</Text>
          <Muted>Unfiled</Muted>
        </View>
        <Muted>{unfiledOpen ? "Hide" : "Show"}</Muted>
      </Pressable>
      {unfiledOpen ? <CopyRows copies={cards.slice(0, shown)} place="Unfiled" /> : null}
      {unfiledOpen && more > 0 ? (
        <Row>
          <Muted>{`${shown} of ${cards.length} shown`}</Muted>
          <Button
            label={`Show ${more} more`}
            name={`Show ${more} more unfiled cards`}
            onPress={() => setShown(shown + STEP)}
          />
        </Row>
      ) : null}
    </View>
  );
}

/** Cards received in trades, until they are filed (decision mtg-i1y.36). */
export function FromTrade() {
  const { vault } = useVault();
  const cards = vault.copiesAt({ kind: "from-trade" });
  if (cards.length === 0) return null;
  return (
    <View style={styles.pile}>
      <Text
        role="heading"
        aria-level={2}
        style={styles.title}
      >{`From Trade · ${cards.length}`}</Text>
      <CopyRows copies={cards} place="From Trade" />
    </View>
  );
}

function CopyRows({ copies, place }: { copies: readonly CopyState[]; place: string }) {
  const { nameOf, setOpened } = useSession();
  return copies.map((copy) => (
    <View key={copy.id} style={styles.row}>
      <CardImage id={copy.printingId} />
      <View style={styles.text}>
        <Text style={styles.name}>{nameOf(copy.printingId)}</Text>
        <Marks copy={copy} />
      </View>
      <Button
        label="Open"
        name={`Open ${nameOf(copy.printingId)} in ${place}`}
        onPress={() => setOpened(copy)}
      />
    </View>
  ));
}

const styles = StyleSheet.create({
  pile: { gap: 6 },
  tile: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  stat: { fontFamily: fonts.display, fontSize: 24, color: colors.text },
  title: { fontFamily: fonts.display, fontSize: 20, color: colors.text },
  row: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  text: { flex: 1, gap: 2 },
  name: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.text },
});
