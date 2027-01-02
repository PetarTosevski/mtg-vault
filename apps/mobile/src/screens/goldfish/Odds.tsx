import { openingOdds } from "@mtg/core";
import type { GoldfishRecord } from "@mtg/protocol";
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../../theme.ts";
import { useCardRules } from "../../use-card-rules.ts";
import { Button, Muted, Row } from "../places/ui.tsx";

const GAMES = 1000;
const percent = (share: number) => `${Math.round(share * 100)}%`;

/**
 * What a thousand opening hands of the deck look like (decision mtg-i1y.117):
 * how many lands they hold, and how often every land drop is made.
 */
export function Odds({ cards }: { cards: GoldfishRecord["cards"] }) {
  const [deal, setDeal] = useState(1);
  const library = cards.filter((card) => !card.command);
  const rules = useCardRules(library.map((card) => card.printingId));
  const libraryKey = library.map((card) => card.printingId).join(",");
  const odds = useMemo(
    () =>
      rules
        ? openingOdds(
            library.map((card) => /\bLand\b/.test(rules.get(card.printingId)?.typeLine ?? "")),
            deal,
            GAMES,
          )
        : null,
    // The deck's cards by value: the array is new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rules, deal, libraryKey],
  );
  if (!odds) return <Muted>Dealing…</Muted>;
  const most = Math.max(1, ...odds.landsInHand);
  return (
    <View style={styles.odds}>
      <Muted>{`${GAMES} opening hands dealt, no mulligans.`}</Muted>
      <Muted>{`${odds.averageLands.toFixed(1)} lands in seven on average.`}</Muted>
      {odds.landsInHand.map((count, lands) => (
        <View key={lands} style={styles.line}>
          <Text style={styles.label}>{`${lands} ${lands === 1 ? "land" : "lands"}`}</Text>
          <View style={styles.track}>
            <View style={[styles.bar, { width: `${(count / most) * 100}%` }]} />
          </View>
          <Text style={styles.value}>{percent(count / odds.games)}</Text>
        </View>
      ))}
      <Muted>A land to play every turn, drawing a card each turn:</Muted>
      <Text style={styles.curve}>
        {odds.onCurve.map((share, turn) => `turn ${turn + 1}: ${percent(share)}`).join(" · ")}
      </Text>
      <Row>
        <Button
          label="Deal again"
          name="Deal another thousand hands"
          onPress={() => setDeal(deal + 1)}
        />
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  odds: { gap: 6 },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  label: { width: 64, color: colors.text, fontFamily: fonts.body, fontSize: 13 },
  track: { flex: 1, height: 12, borderRadius: 6, backgroundColor: colors.surface },
  bar: { height: 12, borderRadius: 6, backgroundColor: colors.accent },
  value: {
    width: 44,
    textAlign: "right",
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: 13,
  },
  curve: { color: colors.text, fontFamily: fonts.body, fontSize: 14 },
});
