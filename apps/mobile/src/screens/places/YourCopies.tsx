import type { CopyState } from "@mtg/core";
import { StyleSheet, Text, View } from "react-native";
import { stacksOf } from "../../stacks.ts";
import { colors, fonts } from "../../theme.ts";
import { usePrintings } from "../../use-printings.ts";
import { useVault } from "../../vault-context.tsx";
import { describeAttributes } from "./copy-details.tsx";
import { describeLocation } from "./describe.ts";
import { Marks } from "./marks.tsx";
import { Button } from "./ui.tsx";

/**
 * Every copy the user has of the open card, any printing, and where each is
 * (tracer D4, canvas "Your copies"); one tap opens another of them. Nothing
 * for a card with a single copy.
 */
export function YourCopies(props: { copy: CopyState; onOpen: (copy: CopyState) => void }) {
  const { vault } = useVault();
  const owned = vault.copies();
  const printings = usePrintings(owned.map((copy) => copy.printingId));
  const card = printings?.get(props.copy.printingId)?.oracleId;
  const copies = owned.filter((copy) => printings?.get(copy.printingId)?.oracleId === card);
  if (card === undefined || copies.length < 2) return null;
  return (
    <View role="group" aria-label="Your copies" style={styles.list}>
      <Text role="heading" aria-level={3} style={styles.title}>
        {`Your copies · ${copies.length}`}
      </Text>
      {stacksOf(copies).map(({ key, first, count, copies: alike }) => {
        const here = alike.some((copy) => copy.id === props.copy.id);
        const set = printings?.get(first.printingId)?.set.toUpperCase() ?? "";
        const where = describeLocation(vault, first.location);
        const what = `${set} · ${describeAttributes(first.attributes)}`;
        return (
          <View key={key} style={styles.row}>
            <View style={styles.text}>
              <Text style={styles.what}>{count > 1 ? `${what} ×${count}` : what}</Text>
              <Text style={styles.where}>{where}</Text>
              <Marks copy={first} />
            </View>
            <Button
              label={here ? "Shown" : "Show"}
              name={`Show the copy in ${where}, ${what}`}
              selected={here}
              disabled={here}
              onPress={() => props.onOpen(first)}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 4, padding: 14, borderRadius: 16, backgroundColor: colors.surface },
  title: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.text },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  text: { flex: 1, gap: 2 },
  what: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.text },
  where: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
});
