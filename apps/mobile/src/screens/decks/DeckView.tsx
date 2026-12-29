import { checkDeck, deckTarget, isVaultError, proxiesPlayed, slotsOf } from "@mtg/core";
import type { CopyState, DeckCard, DeckLayout, DeckState, FilledLine, Vault } from "@mtg/core";
import type { DeckPart, PrintingId } from "@mtg/protocol";
import { Fragment, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { stacksOf } from "../../stacks.ts";
import type { Stack } from "../../stacks.ts";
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
import { DeckTokens, LinkToken } from "./DeckTokens.tsx";
import { DeckFrame } from "./DeckFrame.tsx";
import { DeckFace } from "./DeckFace.tsx";
import { DeckCards, LayoutPicker } from "./layouts.tsx";
import { ListDeckView } from "./ListDeckView.tsx";
import { AddProxy, ProxyCard, ProxyWarning, proxyKey } from "./Proxies.tsx";
import { SideCards } from "./SideCards.tsx";
import { Signs } from "./signs.tsx";
import { EndDeck } from "./TakeApart.tsx";
import { useListDeck } from "./use-list-deck.ts";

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
  const { vault, run } = useVault();
  const list = useListDeck(deck);
  /** Of a built deck these are its proxies (tracer C3). */
  const proxied = list.filled.lines;
  const [error, setError] = useState<string | null>(null);
  const commanders = vault.copiesAt({ kind: "deck", deckId: deck.id, part: "commander" });
  const cards = vault.copiesAt({ kind: "deck", deckId: deck.id, part: "main" });
  const side = vault.copiesAt({ kind: "deck", deckId: deck.id, part: "side" });
  const signature = vault.copiesAt({ kind: "deck", deckId: deck.id, part: "signature" });
  const slots = { commander: commanders, signature };
  const rules = useCardRules(
    [...commanders, ...signature, ...cards, ...side]
      .map((copy) => copy.printingId)
      .concat(proxied.flatMap((line) => list.cardOf(line.oracleId)?.id ?? [])),
  );
  const asChecked = (copy: CopyState): DeckCard => ({
    id: copy.id,
    rules: rules?.get(copy.printingId),
  });
  const rulesOfProxy = (line: FilledLine) => {
    const printing = list.cardOf(line.oracleId);
    return printing && rules?.get(printing.id);
  };
  const proxiesIn = (part: DeckPart) => proxied.filter((line) => line.part === part);
  const checkedIn = (part: DeckPart, copies: readonly CopyState[]): DeckCard[] => [
    ...copies.map(asChecked),
    ...proxiesIn(part).flatMap((line) =>
      Array.from({ length: line.proxied }, (_, n) => ({
        id: proxyKey(line, n),
        rules: rulesOfProxy(line),
      })),
    ),
  ];
  // Every card of each part, proxies included.
  const all = {
    commander: checkedIn("commander", commanders),
    signature: checkedIn("signature", signature),
    main: checkedIn("main", cards),
    side: checkedIn("side", side),
  };
  const check = checkDeck(deck.format, all.commander, all.main, all.side, all.signature);
  const signsOf = (copy: CopyState) => check.signs.get(copy.id) ?? [];
  // Alike copies share a row only when they also share their signs.
  const stacks = stacksOf(cards, (copy) => signsOf(copy).join()).sort((a, b) =>
    nameOf(a.first.printingId).localeCompare(nameOf(b.first.printingId)),
  );
  const unchecked = rules !== null && list.ready && check.unchecked;
  const counter = deckCounter(
    deck.format,
    all.main.length,
    all.commander.length,
    all.signature.length,
  );
  const entries = [
    ...commanders.map((copy) => ({ part: "commander" as const, printingId: copy.printingId })),
    ...signature.map((copy) => ({ part: "signature" as const, printingId: copy.printingId })),
    ...cards.map((copy) => ({ part: "main" as const, printingId: copy.printingId })),
    ...side.map((copy) => ({ part: "side" as const, printingId: copy.printingId })),
    ...proxied.map(({ part, oracleId, proxied: count }) => ({ part, oracleId, count })),
  ];
  const target = deckTarget(deck.format, all.commander.length, all.signature.length);
  const played = [...all.commander, ...all.signature, ...all.main];

  async function attempt(work: (v: Vault) => Promise<void>) {
    setError(null);
    try {
      await run(work);
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }
  const items = [...stacks, ...proxiesIn("main")];
  const realCard = ({ key, first, count }: Stack) => (
    <CardRow key={key} id={first.printingId} name={nameOf(first.printingId)} count={count}>
      <Signs signs={signsOf(first)} format={deck.format} />
      <Marks copy={first} />
      <Button
        label="Open"
        name={`Open ${nameOf(first.printingId)} in ${deck.name}`}
        onPress={() => props.onOpen(first)}
      />
    </CardRow>
  );
  const proxyCard = (line: FilledLine) => (
    <ProxyCard
      key={`${line.part}:${line.oracleId}`}
      deck={deck}
      line={line}
      printing={list.cardOf(line.oracleId)}
      signs={check.signs.get(proxyKey(line, 0)) ?? []}
      attempt={attempt}
    />
  );
  return (
    <DeckFrame
      deck={deck}
      face={
        <>
          {hasSlots(deck.format) ? (
            <View style={styles.face}>
              {slotsOf(deck.format).map((part) => {
                const slot = slotName(deck.format, part);
                return (
                  <Fragment key={part}>
                    {all[part].length === 0 ? (
                      <Muted>{`No ${slot} yet: open a card in this deck to make it the ${slot}.`}</Muted>
                    ) : null}
                    {proxiesIn(part).map(proxyCard)}
                    {slots[part].map((copy) => (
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
                    ))}
                  </Fragment>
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
        { label: "in the deck", value: played.length },
        ...(target === null
          ? []
          : [
              {
                label: "to go",
                value: Math.max(0, target - all.main.length),
                wanted: all.main.length < target,
              },
            ]),
        { label: sideOf(deck.format).place, value: all.side.length },
      ]}
      played={played.map((card) => card.rules)}
      notices={
        <>
          <ErrorText>{error}</ErrorText>
          <ProxyWarning count={proxiesPlayed(list.filled)} />
          {unchecked ? (
            <Muted>
              Some cards aren't checked yet: their details come with the next card list.
            </Muted>
          ) : null}
        </>
      }
      cards={
        <>
          {items.length === 0 ? (
            <Muted>No cards in this deck yet.</Muted>
          ) : (
            <LayoutPicker layout={props.layout} onPick={props.onLayout} />
          )}
          <DeckCards
            layout={props.layout}
            items={items}
            rulesOf={(item) =>
              "proxied" in item ? rulesOfProxy(item) : rules?.get(item.first.printingId)
            }
            countOf={(item) => ("proxied" in item ? item.proxied : item.count)}
            render={(item) => ("proxied" in item ? proxyCard(item) : realCard(item))}
          />
          <SideCards deck={deck} count={all.side.length} tooLarge={check.sideTooLarge}>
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
            {proxiesIn("side").map(proxyCard)}
          </SideCards>
          <DeckTokens deck={deck} attempt={attempt} />
        </>
      }
      add={
        <>
          <OwnedSearch deck={deck} nameOf={nameOf} />
          <AddProxy deck={deck} attempt={attempt} />
          <LinkToken deck={deck} attempt={attempt} />
        </>
      }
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
