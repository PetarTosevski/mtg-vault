// How a copy's marks are shown (tracer C2): lent, for sale, for trade.
import type { CopyState } from "@mtg/core";
import { StyleSheet, Text } from "react-native";
import { formatMoney } from "../../money.ts";
import { colors, fonts } from "../../theme.ts";

/** "Lent to Marko", "For sale for €12.50, Cardmarket", "For trade". */
export function describeMarks({ marks: { lent, forSale, forTrade } }: CopyState): string[] {
  const said: string[] = [];
  if (lent) said.push(lent.to ? `Lent to ${lent.to}` : "Lent");
  if (forSale) {
    const price = forSale.price ? ` for ${formatMoney(forSale.price)}` : "";
    said.push(`For sale${price}${forSale.where ? `, ${forSale.where}` : ""}`);
  }
  if (forTrade) said.push("For trade");
  return said;
}

/** What a card's button or link says after its name for someone who cannot see its badges. */
export const marksAfterName = (copy: CopyState) =>
  describeMarks(copy)
    .map((mark) => `, ${mark.charAt(0).toLowerCase()}${mark.slice(1)}`)
    .join("");

/** A copy's marks as a badge line under its name; nothing without any. */
export function Marks({ copy }: { copy: CopyState }) {
  const said = describeMarks(copy);
  return said.length === 0 ? null : <Text style={styles.marks}>{said.join(" · ")}</Text>;
}

const styles = StyleSheet.create({
  marks: { fontFamily: fonts.bodySemibold, fontSize: 12, color: colors.accent },
});
