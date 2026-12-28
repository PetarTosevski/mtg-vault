import type { Vault } from "@mtg/core";
import { BINDER_COLUMNS, BINDER_ROWS } from "@mtg/protocol";
import type { BinderId, BinderPocket, PrintingId } from "@mtg/protocol";
import { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { cardImageUrl } from "../../card-image.tsx";
import { colors, fonts } from "../../theme.ts";

/** One binder page: 3×3 pockets, each showing its card's image or empty (mtg-i1y.69). */
export function PocketGrid(props: {
  vault: Vault;
  binderId: BinderId;
  page: number;
  nameOf: (id: PrintingId) => string;
  onPocket: (pocket: BinderPocket) => void;
}) {
  const rows = Array.from({ length: BINDER_ROWS }, (_, r) => r + 1);
  const columns = Array.from({ length: BINDER_COLUMNS }, (_, c) => c + 1);
  return (
    <View style={styles.grid}>
      {rows.map((row) => (
        <View key={row} style={styles.row}>
          {columns.map((column) => {
            const pocket: BinderPocket = {
              kind: "binder",
              binderId: props.binderId,
              page: props.page,
              row,
              column,
            };
            const card = props.vault.occupantOf(pocket);
            const name = card ? props.nameOf(card.printingId) : null;
            return (
              <Pressable
                key={column}
                role="button"
                accessibilityLabel={`Page ${props.page}, row ${row}, column ${column}: ${name ?? "empty"}`}
                onPress={() => props.onPocket(pocket)}
                style={[styles.pocket, card && styles.taken]}
              >
                {card && name ? (
                  <Picture id={card.printingId} name={name} />
                ) : (
                  <Text style={styles.empty}>{`${row}·${column}`}</Text>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/**
 * A pocket's card: its picture, or its name once the picture cannot load (offline).
 * Never both: a name under a picture has no contrast anyone could vouch for (mtg-e3t.54).
 */
function Picture({ id, name }: { id: PrintingId; name: string }) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <Text numberOfLines={3} style={styles.name}>
        {name}
      </Text>
    );
  return (
    <Image
      source={{ uri: cardImageUrl(id) }}
      alt=""
      testID="pocket-picture"
      accessibilityIgnoresInvertColors
      onError={() => setFailed(true)}
      style={styles.image}
    />
  );
}

/** Scryfall's small image width (card-image.tsx): wider pockets would only blur it. */
const POCKET_MAX_WIDTH = 146;
const GAP = 6;

const styles = StyleSheet.create({
  // Capped so a whole page fits on a wide screen; phones are narrower than this anyway.
  grid: {
    gap: GAP,
    width: "100%",
    maxWidth: BINDER_COLUMNS * POCKET_MAX_WIDTH + (BINDER_COLUMNS - 1) * GAP,
  },
  row: { flexDirection: "row", gap: GAP },
  pocket: {
    flex: 1,
    aspectRatio: 0.72,
    minHeight: 44,
    padding: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
    justifyContent: "center",
    alignItems: "center",
  },
  taken: {
    borderStyle: "solid",
    backgroundColor: colors.ground,
    borderColor: colors.accent,
    overflow: "hidden",
  },
  image: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  name: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.text, textAlign: "center" },
  empty: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
});
