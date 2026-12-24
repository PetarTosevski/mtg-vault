import { DECK_SIGNS } from "@mtg/core";
import type { DeckSign } from "@mtg/core";
import type { DeckFormat } from "@mtg/protocol";
import { StyleSheet, Text } from "react-native";
import { colors, fonts } from "../../theme.ts";
import { FORMAT_NAMES, slotName } from "./formats.ts";

/** What each sign says (decision mtg-i1y.31), chosen by its code (E3). The format follows some. */
const SAYS: Readonly<Record<DeckSign, string>> = {
  TOO_MANY_COPIES: "more copies than the format allows",
  OUTSIDE_IDENTITY: "outside the colours of the",
  BANNED: "banned in",
  NOT_LEGAL: "not legal in",
  NOT_A_COMMANDER: "can't be a commander",
  NOT_AN_OATHBREAKER: "only a planeswalker can be the Oathbreaker",
  NOT_A_SIGNATURE_SPELL: "a signature spell is an instant or sorcery",
  COMMANDERS_DO_NOT_PAIR: "these commanders can't be used together",
};

/**
 * A card's signs: a red circle for illegal, a yellow triangle for a warning.
 * The words say which, so the colour is never the only cue (U2).
 */
/** What a sign's words end with, for those that name the format or its leader. */
function about(sign: DeckSign, format: DeckFormat): string {
  if (sign === "BANNED" || sign === "NOT_LEGAL") return ` ${FORMAT_NAMES[format]}`;
  return sign === "OUTSIDE_IDENTITY" ? ` ${slotName(format, "commander")}` : "";
}

export function Signs({ signs, format }: { signs: readonly DeckSign[]; format: DeckFormat }) {
  return signs.map((sign) => {
    const illegal = DECK_SIGNS[sign] === "illegal";
    return (
      <Text key={sign} style={[styles.sign, { color: illegal ? colors.danger : colors.accent }]}>
        {`${illegal ? "● Illegal" : "▲ Warning"}: ${SAYS[sign]}${about(sign, format)}`}
      </Text>
    );
  });
}

const styles = StyleSheet.create({ sign: { fontFamily: fonts.bodyMedium, fontSize: 12 } });
