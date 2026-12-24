import type { DeckState } from "@mtg/core";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../../theme.ts";
import { SIDE_NAMES, sideOf } from "./formats.ts";

/** The cards kept beside a deck (tracer 8e): its sideboard or extras, outside its count and checks. */
export function SideCards(props: { deck: DeckState; count: number; children: ReactNode }) {
  if (props.count === 0) return null;
  return (
    <View style={styles.side}>
      <Text role="heading" style={styles.title}>
        {`${SIDE_NAMES[sideOf(props.deck.format)]} ${props.count}`}
      </Text>
      {props.children}
    </View>
  );
}

const styles = StyleSheet.create({
  side: { gap: 6 },
  title: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.text, marginTop: 6 },
});
