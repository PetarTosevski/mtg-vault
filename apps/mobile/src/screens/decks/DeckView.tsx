import { checkDeck, isVaultError } from "@mtg/core";
import type { CopyState, DeckCard, DeckState } from "@mtg/core";
import type { PrintingId } from "@mtg/protocol";
import { Children, useState } from "react";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { stacksOf } from "../../stacks.ts";
import { useCardRules } from "../../use-card-rules.ts";
import { colors, fonts } from "../../theme.ts";
import { useVault } from "../../vault-context.tsx";
import { describeLocation } from "../places/describe.ts";
import { Button, ErrorText, Field, Heading, Muted, Panel, Row } from "../places/ui.tsx";
import { FORMAT_NAMES, deckCounter, hasCommander } from "./formats.ts";
import { Signs } from "./signs.tsx";

/** Rows shown for one search; typing more of the name narrows it down. */
const MAX_ROWS = 30;

/**
 * One built deck: its face (the commander, mtg-i1y.33), its counter, its
 * cards with their signs (tracer 8b), and a search that brings in cards you own.
 */
export function DeckView(props: {
  deck: DeckState;
  nameOf: (id: PrintingId) => string;
  onOpen: (copy: CopyState) => void;
  onClose: () => void;
}) {
  const { deck, nameOf } = props;
  const { vault } = useVault();
  const commanders = vault.copiesAt({ kind: "deck", deckId: deck.id, part: "commander" });
  const cards = vault.copiesAt({ kind: "deck", deckId: deck.id, part: "main" });
  const rules = useCardRules([...commanders, ...cards].map((copy) => copy.printingId));
  const asChecked = (copy: CopyState): DeckCard => ({
    id: copy.id,
    rules: rules?.get(copy.printingId),
  });
  const check = checkDeck(deck.format, commanders.map(asChecked), cards.map(asChecked));
  const signsOf = (copy: CopyState) => check.signs.get(copy.id) ?? [];
  // Alike copies share a row only when they also share their signs.
  const stacks = stacksOf(cards, (copy) => signsOf(copy).join()).sort((a, b) =>
    nameOf(a.first.printingId).localeCompare(nameOf(b.first.printingId)),
  );
  const unchecked =
    rules !== null && [...commanders, ...cards].some((c) => !rules.has(c.printingId));
  const counter = deckCounter(deck.format, cards.length, commanders.length);
  return (
    <Panel>
      <Heading>{deck.name}</Heading>
      {hasCommander(deck.format) ? (
        <View style={styles.face}>
          {commanders.length === 0 ? (
            <Muted>No commander yet: open a card in this deck to make it the commander.</Muted>
          ) : (
            commanders.map((copy) => (
              <View key={copy.id} style={styles.commander}>
                <CardImage id={copy.printingId} width={120} />
                <Text style={styles.name}>{nameOf(copy.printingId)}</Text>
                <Signs signs={signsOf(copy)} />
                <Button
                  label="Open"
                  name={`Open ${nameOf(copy.printingId)}, commander of ${deck.name}`}
                  onPress={() => props.onOpen(copy)}
                />
              </View>
            ))
          )}
        </View>
      ) : null}
      <Text style={[styles.counter, check.tooLarge && styles.tooLarge]}>
        {`${FORMAT_NAMES[deck.format]} · ${counter}${check.tooLarge ? " · ● Illegal: too many cards" : ""}`}
      </Text>
      {unchecked ? (
        <Muted>Some cards aren't checked yet: their details come with the next card list.</Muted>
      ) : null}
      {stacks.length === 0 ? <Muted>No cards in this deck yet.</Muted> : null}
      {stacks.map(({ key, first, count }) => (
        <CardRow key={key} id={first.printingId} name={nameOf(first.printingId)} count={count}>
          <Signs signs={signsOf(first)} />
          <Button
            label="Open"
            name={`Open ${nameOf(first.printingId)} in ${deck.name}`}
            onPress={() => props.onOpen(first)}
          />
        </CardRow>
      ))}
      <OwnedSearch deck={deck} nameOf={nameOf} />
      <Row>
        <Button label="Close" name={`Close deck ${deck.name}`} onPress={props.onClose} />
      </Row>
    </Panel>
  );
}

/** Finds cards you own outside this deck and where each one is; one tap moves it in (mtg-i1y.81). */
function OwnedSearch({ deck, nameOf }: { deck: DeckState; nameOf: (id: PrintingId) => string }) {
  const { vault, run } = useVault();
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const wanted = query.trim().toLowerCase();
  const found =
    wanted === ""
      ? []
      : stacksOf(
          vault
            .copies()
            .filter(
              (copy) =>
                !(copy.location.kind === "deck" && copy.location.deckId === deck.id) &&
                nameOf(copy.printingId).toLowerCase().includes(wanted),
            ),
        );

  async function bringIn(copy: CopyState) {
    setError(null);
    try {
      await run((v) => v.moveCopy(copy.id, { kind: "deck", deckId: deck.id, part: "main" }));
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

  return (
    <>
      <Field label="Search cards you own" value={query} onChange={setQuery} />
      <ErrorText>{error}</ErrorText>
      {wanted !== "" && found.length === 0 ? (
        <Muted>{`You own no other cards matching “${query.trim()}”.`}</Muted>
      ) : null}
      {found.slice(0, MAX_ROWS).map(({ key, first, count }) => {
        const name = nameOf(first.printingId);
        const place = describeLocation(vault, first.location);
        return (
          <CardRow key={key} id={first.printingId} name={name} count={count} detail={place}>
            <Button
              label="Add"
              kind="primary"
              name={`Add ${name} from ${place} to ${deck.name}`}
              onPress={() => void bringIn(first)}
            />
          </CardRow>
        );
      })}
      {found.length > MAX_ROWS ? (
        <Muted>{`${found.length - MAX_ROWS} more. Type more of the name.`}</Muted>
      ) : null}
    </>
  );
}

/** A card's row: image, name (×count), what to know about it, and its button (the last child). */
function CardRow(props: {
  id: PrintingId;
  name: string;
  count: number;
  detail?: string;
  children: ReactNode;
}) {
  const children = Children.toArray(props.children);
  const action = children.pop();
  return (
    <View style={styles.row}>
      <CardImage id={props.id} />
      <View style={styles.text}>
        <Text style={styles.name}>
          {props.count > 1 ? `${props.name} ×${props.count}` : props.name}
        </Text>
        {props.detail ? <Muted>{props.detail}</Muted> : null}
        {children}
      </View>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  face: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  commander: { gap: 6, alignItems: "flex-start", maxWidth: 160 },
  counter: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  tooLarge: { color: colors.danger, fontFamily: fonts.bodyMedium },
  row: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10 },
  text: { flex: 1, gap: 2 },
  name: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.text },
});
