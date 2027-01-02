import {
  NO_CHOICES,
  checkDeck,
  deckTarget,
  choosePull,
  isVaultError,
  isWishedFor,
  cardDemand,
  notOwned,
  toBuy,
  pullList,
  slotsOf,
  proxiesPlayed,
} from "@mtg/core";
import type { CopyState, DeckCard, FilledLine, PullLine, Vault } from "@mtg/core";
import type { DeckEntry } from "@mtg/export-deck";
import type { CardPrinting, CopyId, DeckPart, PrintingId } from "@mtg/protocol";
import { Fragment, useState } from "react";
import type { ReactNode } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { stacksOf } from "../../stacks.ts";
import type { Stack } from "../../stacks.ts";
import { WIDE, colors, fonts } from "../../theme.ts";
import { useCardRules } from "../../use-card-rules.ts";
import { useVault } from "../../vault-context.tsx";
import { CardSearch } from "../CardSearch.tsx";
import { describeLocation } from "../places/describe.ts";
import { Marks } from "../places/marks.tsx";
import { Button, ErrorText, Muted, Row } from "../places/ui.tsx";
import { Book, deckColours } from "./Book.tsx";
import { CardRow } from "./CardRow.tsx";
import { ChangeFormat } from "./ChangeFormat.tsx";
import { CopyMenu, describeCopy } from "./CopyMenu.tsx";
import { DeckFrame } from "./DeckFrame.tsx";
import { DeckFace } from "./DeckFace.tsx";
import { Inspector } from "./Inspector.tsx";
import type { Strip } from "./Strips.tsx";
import { DeckExport } from "./DeckExport.tsx";
import { DeckTokens, LinkToken } from "./DeckTokens.tsx";
import type { DeckBodyProps } from "./DeckView.tsx";
import { FORMAT_NAMES, deckCounter, hasSlots, sideOf, slotName } from "./formats.ts";
import { DeckCards, LayoutPicker } from "./layouts.tsx";
import { MissingCard } from "./MissingCard.tsx";
import { ProxyCard, ProxyWarning, proxyKey } from "./Proxies.tsx";
import { NotOwnedCost } from "./NotOwnedCost.tsx";
import { PullList } from "./PullList.tsx";
import { SideCards } from "./SideCards.tsx";
import { Signs } from "./signs.tsx";
import { EndDeck } from "./TakeApart.tsx";
import { partOf, useListDeck } from "./use-list-deck.ts";

/** A missing card's key among the deck's signs (a real copy's is its id). */
const missingKey = (line: FilledLine, n: number) => `missing:${line.part}:${line.oracleId}:${n}`;

/**
 * One list deck (tracer 8c, decisions mtg-i1y.28, .44): cards listed from
 * the whole card list, each filled by a real copy in the deck or missing,
 * with where the user's other copies are. The commander slot, counter and
 * signs work as in a built deck, counting missing cards as cards of the deck.
 * Its views and export (tracer 8g) show and list the missing cards too. The
 * pull list (tracer 8d) says which copies to fetch for them; any card's copy
 * can be changed on the card itself.
 */
export function ListDeckView(props: DeckBodyProps) {
  const { deck, nameOf } = props;
  const { vault, run } = useVault();
  const list = useListDeck(deck);
  const wishes = vault.wishes();
  const { lines, unlisted } = list.filled;
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState(NO_CHOICES);
  const wide = useWindowDimensions().width >= WIDE;
  const [pulling, setPulling] = useState(false);
  const [ticked, setTicked] = useState<ReadonlySet<CopyId>>(new Set());
  const pulls = pullList(deck, list.filled, vault.copies(), list.oracleOf, choices);
  const toFetch = pulls.reduce((sum, pull) => sum + pull.picks.length, 0);

  const real = [...lines.flatMap((line) => line.copies), ...unlisted];
  const missingPulls = pulls.filter((pull) => pull.line.missing > 0);
  const missingLines = missingPulls.map((pull) => pull.line);
  const proxied = lines.filter((line) => line.proxied > 0);
  const proxies = proxiesPlayed(list.filled);
  const rules = useCardRules([
    ...real.map((copy) => copy.printingId),
    ...[...missingLines, ...proxied].flatMap((line) => list.cardOf(line.oracleId)?.id ?? []),
  ]);
  const cardsIn = (part: DeckPart): DeckCard[] => [
    ...real
      .filter((copy) => partOf(copy) === part)
      .map((copy) => ({ id: copy.id, rules: rules?.get(copy.printingId) })),
    ...lines
      .filter((line) => line.part === part)
      .flatMap((line) => {
        const printing = list.cardOf(line.oracleId);
        const known = printing ? rules?.get(printing.id) : undefined;
        const cards = (count: number, keyOf: typeof missingKey) =>
          Array.from({ length: count }, (_, n) => ({ id: keyOf(line, n), rules: known }));
        return [...cards(line.proxied, proxyKey), ...cards(line.missing, missingKey)];
      }),
  ];
  const commanders = cardsIn("commander");
  const signature = cardsIn("signature");
  const slots = { commander: commanders, signature };
  const cards = cardsIn("main");
  const sideCards = cardsIn("side");
  const check = checkDeck(deck.format, commanders, cards, sideCards, signature);
  const identity = deckColours(commanders);
  const signsOf = (key: string) => check.signs.get(key) ?? [];
  /** The line each listed copy in the deck fills, with the copies that could take its place. */
  const pullOf = new Map(
    pulls.flatMap((pull) => pull.line.copies.map((copy) => [copy.id, pull] as const)),
  );
  const listed = (copy: CopyState) => pullOf.has(copy.id);
  const stacks = stacksOf(
    real.filter((copy) => partOf(copy) === "main"),
    (copy) => `${signsOf(copy.id).join()}|${listed(copy)}`,
  ).sort((a, b) => nameOf(a.first.printingId).localeCompare(nameOf(b.first.printingId)));
  const unchecked = rules !== null && list.ready && check.unchecked;
  const missing = missingLines
    .filter((line) => line.part !== "side")
    .reduce((sum, line) => sum + line.missing, 0);
  const side = stacksOf(
    real.filter((copy) => partOf(copy) === "side"),
    (copy) => `${signsOf(copy.id).join()}|${listed(copy)}`,
  );
  const missingSide = missingPulls.filter((pull) => pull.line.part === "side");
  const beside = sideOf(deck.format).place;
  const counter = deckCounter(deck.format, cards.length, commanders.length, signature.length);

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
    ...proxied.filter((line) => line.part === "main").map((proxy) => ({ proxy })),
    ...missingPulls.filter((pull) => pull.line.part === "main").map((pull) => ({ pull })),
  ];
  const listIn = (printingId: PrintingId, part: DeckPart) =>
    void attempt((v) => v.listCard(deck.id, printingId, part));
  // The deck's cards for the builder: a copy taken out goes back where it came from and leaves its line to fill.
  const strips: Strip[] = items.map((item): Strip => {
    if ("stack" in item) {
      const { key, first, count } = item.stack;
      const name = nameOf(first.printingId);
      return {
        key,
        printingId: first.printingId,
        name,
        rules: rules?.get(first.printingId),
        count,
        signs: signsOf(first.id),
        remove: {
          name: `Take ${name} out of ${deck.name}, to ${describeLocation(vault, vault.homeOf(first.id))}`,
          work: async (v) => void (await v.takeOut(first.id)),
        },
      };
    }
    const line = "proxy" in item ? item.proxy : item.pull.line;
    const printing = list.cardOf(line.oracleId);
    const name = printing?.name ?? "…";
    const proxy = "proxy" in item;
    return {
      key: (proxy ? proxyKey : missingKey)(line, 0),
      printingId: printing?.id,
      name,
      rules: printing ? rules?.get(printing.id) : undefined,
      count: proxy ? line.proxied : line.missing,
      note: proxy ? "Proxy" : "Missing",
      signs: signsOf((proxy ? proxyKey : missingKey)(line, 0)),
      remove: proxy
        ? {
            name: `Remove a proxy of ${name} from ${deck.name}`,
            work: (v) => v.removeProxy(deck.id, line.oracleId, line.part),
          }
        : {
            name: `Take ${name} off the list of ${deck.name}`,
            work: (v) => v.unlistCard(deck.id, line.oracleId, line.part),
          },
    };
  });
  const leaders = [
    ...real.filter((copy) => partOf(copy) === "commander").map((copy) => nameOf(copy.printingId)),
    ...lines
      .filter((line) => line.part === "commander" && line.missing + line.proxied > 0)
      .map((line) => list.cardOf(line.oracleId)?.name ?? "…"),
  ];
  const target = deckTarget(deck.format, commanders.length, signature.length);
  const printingOf = (item: Item) =>
    "stack" in item
      ? item.stack.first.printingId
      : list.cardOf(("proxy" in item ? item.proxy : item.pull.line).oracleId)?.id;
  const entries: DeckEntry[] = [
    ...real.map((copy) => ({ part: partOf(copy), printingId: copy.printingId })),
    ...[...missingLines, ...proxied.filter((line) => line.missing === 0)].map(
      ({ part, oracleId, missing, proxied: standIns }) => ({
        part,
        oracleId,
        count: missing + standIns,
      }),
    ),
  ];

  const choose = (pull: PullLine, copy: CopyState, instead: CopyState) => {
    setChoices(choosePull(choices, pull.line.part, copy.id, instead.id));
    // The copy passed over is no longer fetched, whatever its tick said.
    setTicked(new Set([...ticked].filter((id) => id !== instead.id)));
  };

  const proxyCard = (line: FilledLine) => (
    <ProxyCard
      key={`proxy:${line.part}:${line.oracleId}`}
      deck={deck}
      line={line}
      printing={list.cardOf(line.oracleId)}
      signs={signsOf(proxyKey(line, 0))}
      attempt={attempt}
    />
  );
  const demand = cardDemand(vault.decks(), vault.copies(), list.oracleOf);
  const missingCard = (pull: PullLine) => (
    <MissingCard
      key={`${pull.line.part}:${pull.line.oracleId}`}
      deck={deck}
      pull={pull}
      printing={list.cardOf(pull.line.oracleId)}
      printingOf={list.printingOf}
      signs={signsOf(missingKey(pull.line, 0))}
      wished={isWishedFor(wishes, pull.line.oracleId, deck.id)}
      toBuy={pull.line.missing - pull.picks.length}
      demand={demand.get(pull.line.oracleId)}
      onChoose={(copy, instead) => choose(pull, copy, instead)}
      attempt={attempt}
    />
  );

  /** A copy in the deck, whose place another of the user's copies can take. */
  const changeable = (copy: CopyState, children: (button: ReactNode) => ReactNode) => (
    <CopyMenu
      key={copy.id}
      what={`${nameOf(copy.printingId)} in ${deck.name}`}
      options={pullOf.get(copy.id)?.options ?? []}
      printingOf={list.printingOf}
      onChoose={(by) => void attempt((v) => v.replaceInDeck(copy.id, by.id))}
    >
      {children}
    </CopyMenu>
  );

  const realCard = ({ first, count }: Stack) =>
    changeable(first, (change) => (
      <CardRow
        id={first.printingId}
        name={nameOf(first.printingId)}
        count={count}
        {...(listed(first) ? {} : { detail: "In this deck, not on the list" })}
      >
        <Muted>{describeCopy(first, list.printingOf(first))}</Muted>
        <Signs signs={signsOf(first.id)} format={deck.format} />
        <Marks copy={first} />
        <View style={styles.actions}>
          {change}
          <Button
            label="Open"
            name={`Open ${nameOf(first.printingId)} in ${deck.name}`}
            onPress={() => props.onOpen(first)}
          />
        </View>
      </CardRow>
    ));

  // Cards not owned that are not on the wishlist for this deck in that number yet.
  const toWish = notOwned(pulls).filter(
    ({ oracleId, count }) =>
      !wishes.some(
        (wish) => wish.oracleId === oracleId && wish.decks.includes(deck.id) && wish.count >= count,
      ),
  );
  const listing = commanders.length + signature.length + cards.length;
  const pullsShown = pulling || !wide;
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
                    {slots[part].length === 0 ? (
                      <Muted>{`No ${slot} yet: search all cards to list one.`}</Muted>
                    ) : null}
                    {real
                      .filter((copy) => partOf(copy) === part)
                      .map((copy) =>
                        changeable(copy, (change) => (
                          <View style={styles.commander}>
                            <CardImage id={copy.printingId} width={120} />
                            <Text style={styles.name}>{nameOf(copy.printingId)}</Text>
                            <Signs signs={signsOf(copy.id)} format={deck.format} />
                            <Marks copy={copy} />
                            <View style={styles.actions}>
                              <Button
                                label="Open"
                                name={`Open ${nameOf(copy.printingId)}, ${slot} of ${deck.name}`}
                                onPress={() => props.onOpen(copy)}
                              />
                              {change}
                            </View>
                          </View>
                        )),
                      )}
                    {proxied.filter((line) => line.part === part).map(proxyCard)}
                    {missingPulls.filter((pull) => pull.line.part === part).map(missingCard)}
                  </Fragment>
                );
              })}
            </View>
          ) : null}
          <DeckFace deck={deck} />
        </>
      }
      counter={`${FORMAT_NAMES[deck.format]} · ${counter}${missing > 0 ? ` · ${missing} missing` : ""}${check.tooLarge ? " · ● Illegal: too many cards" : ""}`}
      tooLarge={check.tooLarge}
      figures={[
        { label: "in the list", value: listing },
        { label: "owned", value: listing - missing - proxies },
        { label: "to get", value: missing, wanted: missing > 0 },
      ]}
      played={[...commanders, ...signature, ...cards].map((card) => card.rules)}
      leaders={commanders.map((card) => card.rules)}
      notices={
        <>
          <ErrorText>{error}</ErrorText>
          <ProxyWarning count={proxies} />
          {unchecked ? (
            <Muted>
              Some cards aren't checked yet: their details come with the next card list.
            </Muted>
          ) : null}
        </>
      }
      cards={
        <>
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
            countOf={(item) =>
              "stack" in item
                ? item.stack.count
                : "proxy" in item
                  ? item.proxy.proxied
                  : item.pull.line.missing
            }
            render={(item) =>
              "pull" in item
                ? missingCard(item.pull)
                : "proxy" in item
                  ? proxyCard(item.proxy)
                  : realCard(item.stack)
            }
          />
          <SideCards deck={deck} count={sideCards.length} tooLarge={check.sideTooLarge}>
            {side.map(realCard)}
            {proxied.filter((line) => line.part === "side").map(proxyCard)}
            {missingSide.map(missingCard)}
          </SideCards>
          <DeckTokens deck={deck} attempt={attempt} />
        </>
      }
      get={{
        count: missing,
        content: (
          <>
            {/* A phone has a tab for it; beside the deck it opens on demand. */}
            {wide && (toFetch > 0 || pulling) ? (
              <Row>
                <Button
                  label={pulling ? "Close the pull list" : `Build this deck · ${toFetch} to fetch`}
                  kind={pulling ? "plain" : "primary"}
                  expanded={pulling}
                  onPress={() => setPulling(!pulling)}
                />
              </Row>
            ) : null}
            <NotOwnedCost cards={toBuy(pulls)} />
            {toWish.length > 0 ? (
              <Row>
                <Button
                  label={`Add ${toWish.reduce((sum, { count }) => sum + count, 0)} not owned to the wishlist`}
                  onPress={() => void attempt((v) => v.wishForDeck(deck.id, toWish))}
                />
              </Row>
            ) : null}
            {pullsShown ? (
              <PullList
                deck={deck}
                pulls={pulls}
                ticked={ticked}
                onTick={setTicked}
                nameOf={nameOf}
                printingOf={list.printingOf}
                onChoose={choose}
                onMove={(moves) =>
                  void attempt(async (v) => {
                    await v.pullInto(deck.id, moves);
                    setTicked(new Set());
                  })
                }
              />
            ) : null}
          </>
        ),
      }}
      book={(inspect) => (
        <Book deck={deck} identity={identity} nameOf={nameOf} list={listIn} inspect={inspect} />
      )}
      inspector={(inspected) => (
        <Inspector deck={deck} inspected={inspected} strips={strips} list={listIn} />
      )}
      strips={strips}
      leader={leaders.length > 0 ? leaders.join(" & ") : null}
      full={target !== null && cards.length >= target}
      building={props.building}
      onBuilding={props.onBuilding}
      attempt={attempt}
      add={
        <>
          <CardSearch
            label={`Search all cards to list in ${deck.name}`}
            into={{ name: deck.name, pick: (printing) => listCard(printing, "main") }}
          />
          {slotsOf(deck.format).map((part) => {
            const slot = slotName(deck.format, part);
            return (
              <CardSearch
                key={part}
                label={`Search all cards for the ${slot} of ${deck.name}`}
                into={{
                  name: `the ${slot} slot of ${deck.name}`,
                  pick: (printing) => listCard(printing, part),
                }}
              />
            );
          })}
          <CardSearch
            label={`Search all cards for the ${beside} of ${deck.name}`}
            into={{
              name: `the ${beside} of ${deck.name}`,
              pick: (printing) => listCard(printing, "side"),
            }}
          />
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

/** A row of the deck: alike real copies, proxies of a card, or one the list names that the deck misses. */
type Item =
  { readonly stack: Stack } | { readonly proxy: FilledLine } | { readonly pull: PullLine };

const styles = StyleSheet.create({
  face: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  commander: { gap: 6, alignItems: "flex-start", maxWidth: 160 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.text },
});
