import { checkDeck, isVaultError } from "@mtg/core";
import type { CopyState, DeckCard, DeckSign, DeckState, FilledLine, Vault } from "@mtg/core";
import type { DeckEntry } from "@mtg/export-deck";
import type { CardPrinting, DeckPart } from "@mtg/protocol";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { stacksOf } from "../../stacks.ts";
import type { Stack } from "../../stacks.ts";
import { colors, fonts } from "../../theme.ts";
import { useCardRules } from "../../use-card-rules.ts";
import { useVault } from "../../vault-context.tsx";
import { CardSearch } from "../CardSearch.tsx";
import { describeLocation } from "../places/describe.ts";
import { Button, ErrorText, Heading, Muted, Panel, Row } from "../places/ui.tsx";
import { CardRow } from "./CardRow.tsx";
import { DeckExport } from "./DeckExport.tsx";
import type { DeckViewProps } from "./DeckView.tsx";
import { FORMAT_NAMES, deckCounter, hasCommander } from "./formats.ts";
import { DeckCards, LayoutPicker } from "./layouts.tsx";
import { Signs } from "./signs.tsx";
import { partOf, useListDeck } from "./use-list-deck.ts";

/** A missing card's key among the deck's signs (a real copy's is its id). */
const missingKey = (line: FilledLine, n: number) => `missing:${line.part}:${line.oracleId}:${n}`;

/**
 * One list deck (tracer 8c, decisions mtg-i1y.28, .44): cards listed from
 * the whole card list, each filled by a real copy in the deck or missing,
 * with where the user's other copies are. The commander slot, counter and
 * signs work as in a built deck, counting missing cards as cards of the deck.
 * Its views and export (tracer 8g) show and list the missing cards too.
 */
export function ListDeckView(props: DeckViewProps) {
  const { deck, nameOf } = props;
  const { vault, run } = useVault();
  const list = useListDeck(deck);
  const { lines, unlisted } = list.filled;
  const [error, setError] = useState<string | null>(null);

  const real = [...lines.flatMap((line) => line.copies), ...unlisted];
  const missingLines = lines.filter((line) => line.missing > 0);
  const rules = useCardRules([
    ...real.map((copy) => copy.printingId),
    ...missingLines.flatMap((line) => list.cardOf(line.oracleId)?.id ?? []),
  ]);
  const cardsIn = (part: DeckPart): DeckCard[] => [
    ...real
      .filter((copy) => partOf(copy) === part)
      .map((copy) => ({ id: copy.id, rules: rules?.get(copy.printingId) })),
    ...missingLines
      .filter((line) => line.part === part)
      .flatMap((line) => {
        const printing = list.cardOf(line.oracleId);
        const known = printing ? rules?.get(printing.id) : undefined;
        return Array.from({ length: line.missing }, (_, n) => ({
          id: missingKey(line, n),
          rules: known,
        }));
      }),
  ];
  const commanders = cardsIn("commander");
  const cards = cardsIn("main");
  const check = checkDeck(deck.format, commanders, cards);
  const signsOf = (key: string) => check.signs.get(key) ?? [];
  const listed = new Set(lines.flatMap((line) => line.copies.map((copy) => copy.id)));
  const stacks = stacksOf(
    real.filter((copy) => partOf(copy) === "main"),
    (copy) => `${signsOf(copy.id).join()}|${listed.has(copy.id)}`,
  ).sort((a, b) => nameOf(a.first.printingId).localeCompare(nameOf(b.first.printingId)));
  const unchecked =
    rules !== null && list.ready && [...commanders, ...cards].some((card) => !card.rules);
  const missing = missingLines.reduce((sum, line) => sum + line.missing, 0);
  const counter = deckCounter(deck.format, cards.length, commanders.length);

  async function attempt(work: (v: Vault) => Promise<void>) {
    setError(null);
    try {
      await run(work);
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }
  const listCard = (printing: CardPrinting, part: DeckPart) =>
    void attempt((v) => v.listCard(deck.id, printing.id, part));

  // The deck's cards in every view: real copies, then the cards it misses.
  const items: Item[] = [
    ...stacks.map((stack) => ({ stack })),
    ...missingLines.filter((line) => line.part === "main").map((line) => ({ line })),
  ];
  const printingOf = (item: Item) =>
    "stack" in item ? item.stack.first.printingId : list.cardOf(item.line.oracleId)?.id;
  const entries: DeckEntry[] = [
    ...real.map((copy) => ({ part: partOf(copy), printingId: copy.printingId })),
    ...missingLines.map(({ part, oracleId, missing }) => ({ part, oracleId, count: missing })),
  ];

  const missingCard = (line: FilledLine) => (
    <MissingCard
      key={`${line.part}:${line.oracleId}`}
      deck={deck}
      line={line}
      printing={list.cardOf(line.oracleId)}
      signs={signsOf(missingKey(line, 0))}
      others={vault
        .copies()
        .filter(
          (copy) =>
            list.oracleOf(copy.printingId) === line.oracleId &&
            !listed.has(copy.id) &&
            !(inDeck(copy, deck) && partOf(copy) === line.part),
        )}
      attempt={attempt}
    />
  );

  const realCard = ({ key, first, count }: Stack) => (
    <CardRow
      key={key}
      id={first.printingId}
      name={nameOf(first.printingId)}
      count={count}
      {...(listed.has(first.id) ? {} : { detail: "In this deck, not on the list" })}
    >
      <Signs signs={signsOf(first.id)} />
      <Button
        label="Open"
        name={`Open ${nameOf(first.printingId)} in ${deck.name}`}
        onPress={() => props.onOpen(first)}
      />
    </CardRow>
  );

  return (
    <Panel>
      <Heading>{deck.name}</Heading>
      <Muted>List deck: cards you don't have in it show as missing.</Muted>
      <DeckExport deck={deck} entries={entries} />
      {hasCommander(deck.format) ? (
        <View style={styles.face}>
          {commanders.length === 0 ? (
            <Muted>No commander yet: search all cards below to list one.</Muted>
          ) : null}
          {real
            .filter((copy) => partOf(copy) === "commander")
            .map((copy) => (
              <View key={copy.id} style={styles.commander}>
                <CardImage id={copy.printingId} width={120} />
                <Text style={styles.name}>{nameOf(copy.printingId)}</Text>
                <Signs signs={signsOf(copy.id)} />
                <Button
                  label="Open"
                  name={`Open ${nameOf(copy.printingId)}, commander of ${deck.name}`}
                  onPress={() => props.onOpen(copy)}
                />
              </View>
            ))}
          {missingLines.filter((line) => line.part === "commander").map(missingCard)}
        </View>
      ) : null}
      <Text style={[styles.counter, check.tooLarge && styles.tooLarge]}>
        {`${FORMAT_NAMES[deck.format]} · ${counter}${missing > 0 ? ` · ${missing} missing` : ""}${check.tooLarge ? " · ● Illegal: too many cards" : ""}`}
      </Text>
      {unchecked ? (
        <Muted>Some cards aren't checked yet: their details come with the next card list.</Muted>
      ) : null}
      {cards.length === 0 ? (
        <Muted>No cards on this list yet.</Muted>
      ) : (
        <LayoutPicker layout={props.layout} onPick={props.onLayout} />
      )}
      <DeckCards
        layout={props.layout}
        items={items}
        rulesOf={(item) => {
          const printing = printingOf(item);
          return printing ? rules?.get(printing) : undefined;
        }}
        countOf={(item) => ("stack" in item ? item.stack.count : item.line.missing)}
        render={(item) => ("line" in item ? missingCard(item.line) : realCard(item.stack))}
      />
      <ErrorText>{error}</ErrorText>
      <CardSearch
        label={`Search all cards to list in ${deck.name}`}
        into={{ name: deck.name, pick: (printing) => listCard(printing, "main") }}
      />
      {hasCommander(deck.format) ? (
        <CardSearch
          label={`Search all cards for the commander of ${deck.name}`}
          into={{
            name: `the commander slot of ${deck.name}`,
            pick: (printing) => listCard(printing, "commander"),
          }}
        />
      ) : null}
      <Row>
        <Button label="Close" name={`Close deck ${deck.name}`} onPress={props.onClose} />
      </Row>
    </Panel>
  );
}

/** A row of the deck: alike real copies, or a card the list names that the deck misses. */
type Item = { readonly stack: Stack } | { readonly line: FilledLine };

const inDeck = (copy: CopyState, deck: DeckState) =>
  copy.location.kind === "deck" && copy.location.deckId === deck.id;

/**
 * A card the deck lists but has no real copy of: where the user's other
 * copies are, one tap to bring one in, and a way to take it off the list.
 */
function MissingCard(props: {
  deck: DeckState;
  line: FilledLine;
  printing: CardPrinting | undefined;
  signs: readonly DeckSign[];
  others: readonly CopyState[];
  attempt: (work: (v: Vault) => Promise<void>) => Promise<void>;
}) {
  const { deck, line, printing, others, attempt } = props;
  const { vault } = useVault();
  const name = printing?.name ?? "…";
  const to = { kind: "deck", deckId: deck.id, part: line.part } as const;
  const where = (copy: CopyState) => {
    const place = describeLocation(vault, copy.location);
    return copy.location.kind === "deck" ? `deck ${place}` : place;
  };
  const what = line.part === "commander" ? "Missing commander" : "Missing";
  return (
    <View style={styles.missing}>
      <View style={styles.row}>
        {printing ? <CardImage id={printing.id} /> : null}
        <View style={styles.text}>
          <Text style={styles.name}>{line.missing > 1 ? `${name} ×${line.missing}` : name}</Text>
          <Text style={styles.missingText}>{`○ ${what}`}</Text>
          <Signs signs={props.signs} />
          {others.length === 0 ? <Muted>You have no other copy of it.</Muted> : null}
        </View>
      </View>
      {stacksOf(others).map(({ key, first, count }) => (
        <View key={key} style={styles.other}>
          <Muted>{`${count > 1 ? `${count} in` : "In"} ${where(first)}`}</Muted>
          <Button
            label="Bring here"
            kind="primary"
            name={`Bring ${name} from ${where(first)} into ${deck.name}`}
            onPress={() => void attempt((v) => v.moveCopy(first.id, to))}
          />
        </View>
      ))}
      {/* Its own line: beside the card's text it is squeezed on a phone-wide screen. */}
      <View style={styles.other}>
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
  face: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  commander: { gap: 6, alignItems: "flex-start", maxWidth: 160 },
  counter: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  tooLarge: { color: colors.danger, fontFamily: fonts.bodyMedium },
  missing: { gap: 6 },
  row: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10 },
  text: { flex: 1, gap: 2 },
  other: { flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 12 },
  name: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.text },
  missingText: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.muted },
});
