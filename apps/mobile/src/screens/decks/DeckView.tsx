import { checkDeck, deckTarget, isVaultError, slotsOf } from "@mtg/core";
import type { CopyState, DeckCard, DeckLayout, DeckState } from "@mtg/core";
import type { PrintingId } from "@mtg/protocol";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { stacksOf } from "../../stacks.ts";
import { useCardRules } from "../../use-card-rules.ts";
import { colors, fonts } from "../../theme.ts";
import { useVault } from "../../vault-context.tsx";
import { describeLocation } from "../places/describe.ts";
import { Marks } from "../places/marks.tsx";
import { Button, ErrorText, Field, Muted, Row } from "../places/ui.tsx";
import { FORMAT_NAMES, deckCounter, hasSlots, sideOf, slotName } from "./formats.ts";
import { CardRow } from "./CardRow.tsx";
import { ChangeFormat } from "./ChangeFormat.tsx";
import { DeckExport } from "./DeckExport.tsx";
import { DeckFrame } from "./DeckFrame.tsx";
import { DeckFace } from "./DeckFace.tsx";
import { DeckCards, LayoutPicker } from "./layouts.tsx";
import { ListDeckView } from "./ListDeckView.tsx";
import { SideCards } from "./SideCards.tsx";
import { Signs } from "./signs.tsx";
import { EndDeck } from "./TakeApart.tsx";

/** Rows shown for one search; typing more of the name narrows it down. */
const MAX_ROWS = 30;

/** One deck, built or list (decision mtg-i1y.28). */
export function DeckView(props: DeckViewProps) {
  return props.deck.deckKind === "list" ? (
    <ListDeckView {...props} />
  ) : (
    <BuiltDeckView {...props} />
  );
}

export interface DeckViewProps {
  deck: DeckState;
  nameOf: (id: PrintingId) => string;
  onOpen: (copy: CopyState) => void;
  onDeleted: () => void;
  /** The view the deck is shown in (tracer 8g): kept by the screen while the app is open. */
  layout: DeckLayout;
  onLayout: (layout: DeckLayout) => void;
}

/**
 * One built deck: its face (the commander, mtg-i1y.33), its counter, its
 * cards with their signs (tracer 8b) in the chosen view and as text to
 * export (tracer 8g), and a search that brings in cards you own.
 */
function BuiltDeckView(props: DeckViewProps) {
  const { deck, nameOf } = props;
  const { vault } = useVault();
  const commanders = vault.copiesAt({ kind: "deck", deckId: deck.id, part: "commander" });
  const cards = vault.copiesAt({ kind: "deck", deckId: deck.id, part: "main" });
  const side = vault.copiesAt({ kind: "deck", deckId: deck.id, part: "side" });
  const signature = vault.copiesAt({ kind: "deck", deckId: deck.id, part: "signature" });
  const slots = { commander: commanders, signature };
  const rules = useCardRules(
    [...commanders, ...signature, ...cards, ...side].map((copy) => copy.printingId),
  );
  const asChecked = (copy: CopyState): DeckCard => ({
    id: copy.id,
    rules: rules?.get(copy.printingId),
  });
  const check = checkDeck(
    deck.format,
    commanders.map(asChecked),
    cards.map(asChecked),
    side.map(asChecked),
    signature.map(asChecked),
  );
  const signsOf = (copy: CopyState) => check.signs.get(copy.id) ?? [];
  // Alike copies share a row only when they also share their signs.
  const stacks = stacksOf(cards, (copy) => signsOf(copy).join()).sort((a, b) =>
    nameOf(a.first.printingId).localeCompare(nameOf(b.first.printingId)),
  );
  const unchecked = rules !== null && check.unchecked;
  const counter = deckCounter(deck.format, cards.length, commanders.length, signature.length);
  const entries = [
    ...commanders.map((copy) => ({ part: "commander" as const, printingId: copy.printingId })),
    ...signature.map((copy) => ({ part: "signature" as const, printingId: copy.printingId })),
    ...cards.map((copy) => ({ part: "main" as const, printingId: copy.printingId })),
    ...side.map((copy) => ({ part: "side" as const, printingId: copy.printingId })),
  ];
  const target = deckTarget(deck.format, commanders.length, signature.length);
  return (
    <DeckFrame
      deck={deck}
      face={
        <>
          {hasSlots(deck.format) ? (
            <View style={styles.face}>
              {slotsOf(deck.format).map((part) => {
                const slot = slotName(deck.format, part);
                return slots[part].length === 0 ? (
                  <Muted
                    key={part}
                  >{`No ${slot} yet: open a card in this deck to make it the ${slot}.`}</Muted>
                ) : (
                  slots[part].map((copy) => (
                    <View key={copy.id} style={styles.commander}>
                      <CardImage id={copy.printingId} width={120} />
                      <Text style={styles.name}>{nameOf(copy.printingId)}</Text>
                      <Signs signs={signsOf(copy)} format={deck.format} />
                      <Marks copy={copy} />
                      <Button
                        label="Open"
                        name={`Open ${nameOf(copy.printingId)}, ${slot} of ${deck.name}`}
                        onPress={() => props.onOpen(copy)}
                      />
                    </View>
                  ))
                );
              })}
            </View>
          ) : null}
          <DeckFace deck={deck} />
        </>
      }
      counter={`${FORMAT_NAMES[deck.format]} · ${counter}${check.tooLarge ? " · ● Illegal: too many cards" : ""}`}
      tooLarge={check.tooLarge}
      figures={[
        { label: "in the deck", value: cards.length + commanders.length + signature.length },
        ...(target === null
          ? []
          : [
              {
                label: "to go",
                value: Math.max(0, target - cards.length),
                wanted: cards.length < target,
              },
            ]),
        { label: sideOf(deck.format).place, value: side.length },
      ]}
      played={[...commanders, ...signature, ...cards].map((copy) => rules?.get(copy.printingId))}
      notices={
        unchecked ? (
          <Muted>Some cards aren't checked yet: their details come with the next card list.</Muted>
        ) : null
      }
      cards={
        <>
          {stacks.length === 0 ? (
            <Muted>No cards in this deck yet.</Muted>
          ) : (
            <LayoutPicker layout={props.layout} onPick={props.onLayout} />
          )}
          <DeckCards
            layout={props.layout}
            items={stacks}
            rulesOf={(stack) => rules?.get(stack.first.printingId)}
            countOf={(stack) => stack.count}
            render={({ key, first, count }) => (
              <CardRow
                key={key}
                id={first.printingId}
                name={nameOf(first.printingId)}
                count={count}
              >
                <Signs signs={signsOf(first)} format={deck.format} />
                <Marks copy={first} />
                <Button
                  label="Open"
                  name={`Open ${nameOf(first.printingId)} in ${deck.name}`}
                  onPress={() => props.onOpen(first)}
                />
              </CardRow>
            )}
          />
          <SideCards deck={deck} count={side.length} tooLarge={check.sideTooLarge}>
            {stacksOf(side, (copy) => signsOf(copy).join()).map(({ key, first, count }) => (
              <CardRow
                key={key}
                id={first.printingId}
                name={nameOf(first.printingId)}
                count={count}
              >
                <Signs signs={signsOf(first)} format={deck.format} />
                <Marks copy={first} />
                <Button
                  label="Open"
                  name={`Open ${nameOf(first.printingId)} beside ${deck.name}`}
                  onPress={() => props.onOpen(first)}
                />
              </CardRow>
            ))}
          </SideCards>
        </>
      }
      add={<OwnedSearch deck={deck} nameOf={nameOf} />}
      more={
        <>
          <DeckExport deck={deck} entries={entries} />
          <ChangeFormat deck={deck} />
          <EndDeck deck={deck} nameOf={nameOf} onDeleted={props.onDeleted} />
        </>
      }
    />
  );
}

/** Finds cards you own outside this deck and where each one is; one tap moves it in (mtg-i1y.81). */
function OwnedSearch({ deck, nameOf }: { deck: DeckState; nameOf: (id: PrintingId) => string }) {
  const { vault, run } = useVault();
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [part, setPart] = useState<"main" | "side">("main");
  const into = part === "main" ? deck.name : `the ${sideOf(deck.format).place} of ${deck.name}`;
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
      await run((v) => v.moveCopy(copy.id, { kind: "deck", deckId: deck.id, part }));
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

  return (
    <>
      <Field label="Search cards you own" value={query} onChange={setQuery} />
      {wanted === "" ? null : (
        <Row>
          <Muted>Add to</Muted>
          <Button
            label="Deck"
            name="Add to the deck"
            selected={part === "main"}
            onPress={() => setPart("main")}
          />
          <Button
            label={sideOf(deck.format).title}
            name={`Add to the ${sideOf(deck.format).place}`}
            selected={part === "side"}
            onPress={() => setPart("side")}
          />
        </Row>
      )}
      <ErrorText>{error}</ErrorText>
      {wanted !== "" && found.length === 0 ? (
        <Muted>{`You own no other cards matching “${query.trim()}”.`}</Muted>
      ) : null}
      {found.slice(0, MAX_ROWS).map(({ key, first, count }) => {
        const name = nameOf(first.printingId);
        const place = describeLocation(vault, first.location);
        return (
          <CardRow key={key} id={first.printingId} name={name} count={count} detail={place}>
            <Marks copy={first} />
            <Button
              label="Add"
              kind="primary"
              name={`Add ${name} from ${place} to ${into}`}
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

const styles = StyleSheet.create({
  face: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  commander: { gap: 6, alignItems: "flex-start", maxWidth: 160 },
  name: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.text },
});
