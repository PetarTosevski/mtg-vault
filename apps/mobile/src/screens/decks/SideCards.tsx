import type { DeckState } from "@mtg/core";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../../theme.ts";
import { sideCounter } from "./formats.ts";

/**
 * The cards kept beside a deck (tracer 8e): its sideboard, or the cards
 * the user may add (tracer 8f). A sideboard over its limit turns red.
 */
export function SideCards(props: {
  deck: DeckState;
  count: number;
  tooLarge: boolean;
  children: ReactNode;
}) {
  if (props.count === 0) return null;
  return (
    <View style={styles.side}>
      <Text role="heading" aria-level={3} style={[styles.title, props.tooLarge && styles.tooLarge]}>
        {`${sideCounter(props.deck.format, props.count)}${props.tooLarge ? " · ● Illegal: too many cards" : ""}`}
      </Text>
      {props.children}
    </View>
  );
}

const styles = StyleSheet.create({
  side: { gap: 6 },
  title: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.text, marginTop: 6 },
  tooLarge: { color: colors.danger },
});
