import type { CopyState, DeckSign, DeckState, PullLine, Vault } from "@mtg/core";
import type { CardPrinting } from "@mtg/protocol";
import { StyleSheet, Text, View } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { stacksOf } from "../../stacks.ts";
import { colors, fonts } from "../../theme.ts";
import { Button, Muted } from "../places/ui.tsx";
import { CopyMenu, describeCopy, useWhere } from "./CopyMenu.tsx";
import { slotName } from "./formats.ts";
import { CheapestNote } from "./NotOwnedCost.tsx";
import { Signs } from "./signs.tsx";

/**
 * A card the deck lists but has no real copy of: the copy to fetch for it and
 * where that is (tracer 8d), one tap to bring it in, and a way to take the
 * card off the list. Copies that are all in other decks are listed instead:
 * none is picked, but any can be brought in.
 */
export function MissingCard(props: {
  deck: DeckState;
  pull: PullLine;
  printing: CardPrinting | undefined;
  printingOf: (copy: CopyState) => CardPrinting | undefined;
  signs: readonly DeckSign[];
  /** On the wishlist for this deck (tracer W1). */
  wished: boolean;
  /** How many of it are to buy: no loose copy fills them (decision mtg-i1y.118). */
  toBuy: number;
  /** How many decks use the card and how many copies the user owns; undefined while unknown. */
  demand: { readonly decks: number; readonly owned: number } | undefined;
  onChoose: (copy: CopyState, instead: CopyState) => void;
  attempt: (work: (v: Vault) => Promise<void>) => Promise<void>;
}) {
  const { deck, printing, attempt } = props;
  const { line, picks, options } = props.pull;
  const where = useWhere();
  const name = printing?.name ?? "…";
  const to = { kind: "deck", deckId: deck.id, part: line.part } as const;
  const { part } = line;
  const what =
    part === "main" || part === "side" ? "Missing" : `Missing ${slotName(deck.format, part)}`;
  const picked = picks.length > 0;
  return (
    <View style={styles.missing}>
      <View style={styles.row}>
        {printing ? <CardImage id={printing.id} /> : null}
        <View style={styles.text}>
          <Text style={styles.name}>{line.missing > 1 ? `${name} ×${line.missing}` : name}</Text>
          <Text style={styles.missingText}>{`○ ${what}`}</Text>
          {props.wished ? <Text style={styles.wished}>★ Wishlisted</Text> : null}
          <Signs signs={props.signs} format={deck.format} />
          {!picked && options.length === 0 ? <Muted>You have no other copy of it.</Muted> : null}
          {props.toBuy > 0 && props.demand && props.demand.owned > 0 ? (
            <Text style={styles.short}>
              {`⚠ You have ${props.demand.owned} ${props.demand.owned === 1 ? "copy" : "copies"}, and ${props.demand.decks} ${props.demand.decks === 1 ? "deck uses" : "decks use"} it: ${props.toBuy} to buy.`}
            </Text>
          ) : null}
          {props.toBuy > 0 ? <CheapestNote oracleId={line.oracleId} /> : null}
        </View>
      </View>
      {stacksOf(picked ? picks : options).map(({ key, first, count }) => (
        <CopyMenu
          key={key}
          what={`${name} from ${where(first)} for ${deck.name}`}
          options={picked ? options : []}
          printingOf={props.printingOf}
          onChoose={(copy) => props.onChoose(copy, first)}
        >
          {(change) => (
            <View style={styles.copy}>
              <View style={styles.place}>
                <Muted>{`${count > 1 ? `${count} in` : "In"} ${where(first)}`}</Muted>
                <Muted>{describeCopy(first, props.printingOf(first))}</Muted>
              </View>
              {change}
              <Button
                label="Bring here"
                kind="primary"
                name={`Bring ${name} from ${where(first)} into ${deck.name}`}
                onPress={() => void attempt((v) => v.moveCopy(first.id, to))}
              />
            </View>
          )}
        </CopyMenu>
      ))}
      {/* Its own line: beside the card's text it is squeezed on a phone-wide screen. */}
      <View style={styles.copy}>
        <Button
          label="Use a proxy"
          name={`Use a proxy of ${name} in ${deck.name}`}
          onPress={() => void attempt((v) => v.addProxy(deck.id, line.oracleId, line.part))}
        />
        <Button
          label="Take off the list"
          name={`Take ${name} off the list of ${deck.name}`}
          onPress={() => void attempt((v) => v.unlistCard(deck.id, line.oracleId, line.part))}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  missing: { gap: 6 },
  row: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10 },
  text: { flex: 1, gap: 2 },
  copy: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, paddingLeft: 12 },
  // Wide enough for "page 3, row 1, column 2": on a phone the buttons go below it instead.
  place: { flexGrow: 1, flexShrink: 1, flexBasis: 200, gap: 2 },
  name: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.text },
  short: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.accent },
  wished: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.accent },
  missingText: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.muted },
});
