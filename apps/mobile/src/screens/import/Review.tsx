import type { LineProblem, UnmatchedRow, UnreadLine } from "@mtg/import-cards";
import type { CardPrinting } from "@mtg/protocol";
import { StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../../theme.ts";
import { Button, Muted, Row } from "../places/ui.tsx";

const WHY: Readonly<Record<UnmatchedRow["why"] | LineProblem, string>> = {
  "card-unknown": "No card has this name.",
  "printing-unknown": "The card exists, but not this printing.",
  unreadable: "This line can't be read.",
  "bad-count": "The number of copies isn't one that can be imported.",
  "bad-value": "Its finish, condition or language isn't known.",
  proxy: "A proxy isn't a card you own.",
};

const describe = (card: CardPrinting) =>
  `${card.name} (${card.set.toUpperCase()} #${card.collectorNumber})`;

/** Lines that need a look (decision mtg-i1y.48): left out unless the user picks their card. */
export function Review(props: {
  unmatched: readonly UnmatchedRow[];
  unread: readonly UnreadLine[];
  fixed: ReadonlyMap<number, CardPrinting>;
  onFix: (line: number, printing: CardPrinting | null) => void;
}) {
  const { unmatched, unread, fixed, onFix } = props;
  const count = unmatched.length + unread.length;
  if (count === 0) return null;
  return (
    <View role="group" aria-label="Lines to look at" style={styles.list}>
      <Text
        style={styles.title}
      >{`${count} ${count === 1 ? "line needs" : "lines need"} a look`}</Text>
      <Muted>They are left out unless you pick the card.</Muted>
      {unmatched.map(({ row, why, guesses }) => {
        const chosen = fixed.get(row.line);
        return (
          <View key={row.line} style={styles.line}>
            <Text style={styles.text}>{`Line ${row.line}: ${row.text}`}</Text>
            <Muted>{WHY[why]}</Muted>
            <Row>
              {guesses.map((card) => (
                <Button
                  key={card.id}
                  label={describe(card)}
                  name={`Line ${row.line} is ${describe(card)}`}
                  selected={chosen?.id === card.id}
                  onPress={() => onFix(row.line, chosen?.id === card.id ? null : card)}
                />
              ))}
            </Row>
          </View>
        );
      })}
      {unread.map(({ line, text, problem }) => (
        <View key={line} style={styles.line}>
          <Text style={styles.text}>{`Line ${line}: ${text}`}</Text>
          <Muted>{WHY[problem]}</Muted>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.accent },
  line: { gap: 4 },
  title: { fontFamily: fonts.bodySemibold, fontSize: 14, color: colors.text },
  text: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.text },
});
