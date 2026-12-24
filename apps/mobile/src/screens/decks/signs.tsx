import { DECK_SIGNS } from "@mtg/core";
import type { DeckSign } from "@mtg/core";
import type { DeckFormat } from "@mtg/protocol";
import { StyleSheet, Text } from "react-native";
import { colors, fonts } from "../../theme.ts";
import { FORMAT_NAMES } from "./formats.ts";

/** What each sign says (decision mtg-i1y.31), chosen by its code (E3). The format follows some. */
const SAYS: Readonly<Record<DeckSign, string>> = {
  TOO_MANY_COPIES: "more copies than the format allows",
  OUTSIDE_IDENTITY: "outside the commander's colours",
  BANNED: "banned in",
  NOT_LEGAL: "not legal in",
  NOT_A_COMMANDER: "can't be a commander",
  COMMANDERS_DO_NOT_PAIR: "these commanders can't be used together",
};

/**
 * A card's signs: a red circle for illegal, a yellow triangle for a warning.
 * The words say which, so the colour is never the only cue (U2).
 */
const NAMES_FORMAT: ReadonlySet<DeckSign> = new Set(["BANNED", "NOT_LEGAL"]);

export function Signs({ signs, format }: { signs: readonly DeckSign[]; format: DeckFormat }) {
  return signs.map((sign) => {
    const illegal = DECK_SIGNS[sign] === "illegal";
    return (
      <Text key={sign} style={[styles.sign, { color: illegal ? colors.danger : colors.accent }]}>
        {`${illegal ? "● Illegal" : "▲ Warning"}: ${SAYS[sign]}${NAMES_FORMAT.has(sign) ? ` ${FORMAT_NAMES[format]}` : ""}`}
      </Text>
    );
  });
}

const styles = StyleSheet.create({ sign: { fontFamily: fonts.bodyMedium, fontSize: 12 } });
