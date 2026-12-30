import {
  isVaultError,
  legalityInFormat,
  readCardQuery,
  readQuery,
  searchedPlaces,
  SEARCH_LIMIT,
} from "@mtg/core";
import type { CopyState, DeckCard, DeckState, Vault } from "@mtg/core";
import type { CardPrinting, CardRules, DeckPart, OracleId, PrintingId } from "@mtg/protocol";
import { useEffect, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { cardImageUrl } from "../../card-image.tsx";
import { stacksOf } from "../../stacks.ts";
import { colors, fonts } from "../../theme.ts";
import { useCardRules } from "../../use-card-rules.ts";
import { useCardTexts, usePrintings } from "../../use-printings.ts";
import { useVault } from "../../vault-context.tsx";
import { describeLocation } from "../places/describe.ts";
import { Button, ErrorText, Field, Muted, Row } from "../places/ui.tsx";
import { FORMAT_NAMES, sideOf } from "./formats.ts";
import type { Inspect } from "./Strips.tsx";

/*
 * The book (tracer G1, decision mtg-i1y.107; canvas "Deck builder v2
 * (Grimoire)"): the cards to build a deck from, as card faces on a page. The
 * user's own cards or, by choice, every card, where the ones not owned are
 * greyed out. Colour tabs, mana value gems and a typed search narrow the page;
 * a deck with a commander shows only cards in its colours. A tap on an owned
 * card moves that copy into the deck; beside an inspector (tracer G2) a tap
 * shows the card there instead, where it is added from. A card banned or not
 * legal in the deck's format says so, and can still be added.
 */

/** Cards to a page: one page of the book where it is narrow, a spread of two where it has the room. */
const PAGE = 8;
/** The book's own width from which it shows a spread. */
const SPREAD = 640;

const TABS = [
  { key: "all", label: "All", name: "All colours", asks: "", bg: "#2A2D37", fg: "#EDEAE3" },
  { key: "W", label: "W", name: "White", asks: "c=w", bg: "#F2E9C9", fg: "#1A1206" },
  { key: "U", label: "U", name: "Blue", asks: "c=u", bg: "#2F5E96", fg: "#FFFFFF" },
  { key: "B", label: "B", name: "Black", asks: "c=b", bg: "#4A4150", fg: "#EDEAE3" },
  { key: "R", label: "R", name: "Red", asks: "c=r", bg: "#A8321C", fg: "#FFFFFF" },
  { key: "G", label: "G", name: "Green", asks: "c=g", bg: "#2E6B3F", fg: "#FFFFFF" },
  { key: "M", label: "M", name: "Multicolour", asks: "c:m", bg: "#C9A646", fg: "#1A1206" },
  { key: "C", label: "C", name: "Colourless", asks: "c=c", bg: "#8D8C93", fg: "#111014" },
] as const;
type Tab = (typeof TABS)[number]["key"];

/** The mana value gems: any, 1 to 6, and 7 or more. */
const GEMS = [0, 1, 2, 3, 4, 5, 6, 7] as const;
const gemAsks = (gem: number) => (gem === 0 ? "" : gem === 7 ? "mv>=7" : `mv=${gem}`);
const gemName = (gem: number) =>
  gem === 0 ? "Any mana value" : gem === 7 ? "Mana value 7 or more" : `Mana value ${gem}`;

/** One card face on the page. */
interface Cell {
  key: string;
  printingId: PrintingId;
  name: string;
  /** Undefined while the device's card list has no facts for the card. */
  manaValue: number | undefined;
  /** The copy a tap moves into a built deck; none for a card the user has no free copy of. */
  copy: CopyState | undefined;
  /** The card, where the card list told it: what a proxy stands in for. */
  oracleId: OracleId | undefined;
  /** Greyed out: not a card the user owns. */
  greyed: boolean;
  /** Under the card: how many, and where. */
  foot: string;
  /** Its standing in the deck's format, when that is not simply legal. */
  standing: "Banned" | "Not legal" | null;
}

/**
 * The colours a commander deck is built in: those of its commanders, as the
 * card list writes them ("UBR"). Null without a commander, or while the card
 * list has not told about one.
 */
export function deckColours(commanders: readonly DeckCard[]): string | null {
  const leaders = commanders.flatMap((card) => card.rules ?? []);
  if (leaders.length === 0 || leaders.length < commanders.length) return null;
  return [..."WUBRG"].filter((c) => leaders.some((rules) => rules.identity.includes(c))).join("");
}

export function Book(props: {
  deck: DeckState;
  /** The colours of the deck's commanders, as the card list writes them ("UBR"); null without one. */
  identity: string | null;
  nameOf: (id: PrintingId) => string;
  /**
   * For a list deck: lists the card a tap chose, owned or not. Without it the
   * deck is a built one, where a tap moves an owned copy in.
   */
  list?: (printingId: PrintingId, part: DeckPart) => void;
  /** Beside an inspector: a tap shows the card there, and it is added from there. */
  inspect?: Inspect | undefined;
}) {
  const { deck, identity, nameOf, list, inspect } = props;
  const { vault, catalog, run } = useVault();
  const [width, setWidth] = useState(0);
  const wide = width >= SPREAD;
  const perPage = wide ? PAGE * 2 : PAGE;
  const [everything, setEverything] = useState(false);
  const [text, setText] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  const [gem, setGem] = useState(0);
  const [page, setPage] = useState(0);
  const [part, setPart] = useState<"main" | "side">("main");
  const [error, setError] = useState<string | null>(null);
  /** A card tapped that there is no copy of to move in: what to do about it is asked. */
  const [lacking, setLacking] = useState<Cell | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const into = part === "main" ? deck.name : `the ${sideOf(deck.format).place} of ${deck.name}`;

  // The tabs a deck's colours leave: a mono-blue deck has no use for a red one.
  const tabs = TABS.filter(
    (one) => identity === null || !"WUBRG".includes(one.key) || identity.includes(one.key),
  );
  const chosenTab = tabs.find((one) => one.key === tab) ?? TABS[0];
  const fits = identity === null ? "" : `id<=${identity === "" ? "c" : identity}`;
  const narrowed = [chosenTab.asks, gemAsks(gem), fits].filter(Boolean).join(" ");
  const asked = `${text} ${narrowed}`.trim();
  const typed = useMemo(() => readQuery(text), [text]);

  const inDeck = (copy: CopyState) =>
    copy.location.kind === "deck" && copy.location.deckId === deck.id;
  const owned = vault.copies();
  // A list deck lists cards wherever their copies are; a built one takes copies from outside it.
  const free = list ? owned : owned.filter((copy) => !inDeck(copy));
  const ownedIds = owned.map((copy) => copy.printingId);
  const printings = usePrintings(ownedIds);
  const ownedRules = useCardRules(ownedIds);
  const texts = useCardTexts(ownedIds);

  // Every card: what the card list finds, read again when what is asked changes.
  const [found, setFound] = useState<{ asked: string; cards: CardPrinting[] } | null>(null);
  useEffect(() => {
    if (!everything || asked === "") return;
    let live = true;
    void catalog.search(readCardQuery(asked)).then((cards) => {
      if (live) setFound({ asked, cards });
    });
    return () => {
      live = false;
    };
  }, [catalog, everything, asked]);
  const listed = everything && found?.asked === asked ? found.cards : [];
  const listedRules = useCardRules(listed.map((card) => card.id));

  const standingOf = (rules: CardRules | undefined): Cell["standing"] => {
    const standing = rules ? legalityInFormat(deck.format, rules) : undefined;
    return standing === "banned" ? "Banned" : standing === "not_legal" ? "Not legal" : null;
  };
  let cells: Cell[];
  if (everything) {
    const freeOf = new Map<string, CopyState[]>();
    for (const copy of free) {
      const oracleId = printings?.get(copy.printingId)?.oracleId;
      if (!oracleId) continue;
      const alike = freeOf.get(oracleId);
      if (alike) alike.push(copy);
      else freeOf.set(oracleId, [copy]);
    }
    const here = new Set(
      (list ? [] : owned.filter(inDeck)).map((copy) => printings?.get(copy.printingId)?.oracleId),
    );
    cells = listed.map((card) => {
      const mine = freeOf.get(card.oracleId) ?? [];
      return {
        key: card.id,
        printingId: mine[0]?.printingId ?? card.id,
        name: card.name,
        manaValue: listedRules?.get(card.id)?.manaValue,
        copy: mine[0],
        oracleId: card.oracleId,
        greyed: mine.length === 0 && !here.has(card.oracleId),
        foot:
          mine.length > 0
            ? `×${mine.length} owned`
            : here.has(card.oracleId)
              ? "In deck"
              : "Not owned",
        standing: standingOf(listedRules?.get(card.id)),
      };
    });
  } else {
    const query = readQuery(asked);
    const placeOf = searchedPlaces({
      binders: vault.binders(),
      boxes: vault.boxes(),
      decks: vault.decks(),
    });
    const matching = free.filter(
      (copy) =>
        query.empty ||
        query.matches({
          name: nameOf(copy.printingId),
          printing: printings?.get(copy.printingId),
          rules: ownedRules?.get(copy.printingId),
          text: texts?.get(copy.printingId),
          attributes: copy.attributes,
          place: placeOf(copy.location),
        }),
    );
    const valueOf = (id: PrintingId) => ownedRules?.get(id)?.manaValue;
    const oracleOf = (id: PrintingId) => printings?.get(id)?.oracleId;
    // A built deck takes a copy from a place, so each place shows; a list deck lists the card.
    const byCard = new Map<string, CopyState[]>();
    for (const copy of list ? matching : []) {
      const key = oracleOf(copy.printingId) ?? copy.printingId;
      const alike = byCard.get(key);
      if (alike) alike.push(copy);
      else byCard.set(key, [copy]);
    }
    const faces = list
      ? [...byCard].flatMap(([key, copies]) => {
          const [first] = copies;
          return first ? [{ key, first, foot: `×${copies.length} owned` }] : [];
        })
      : stacksOf(matching).map(({ key, first, count }) => ({
          key,
          first,
          foot: `×${count} · ${describeLocation(vault, first.location)}`,
        }));
    cells = faces
      .map(({ key, first, foot }) => ({
        key,
        printingId: first.printingId,
        name: nameOf(first.printingId),
        manaValue: valueOf(first.printingId),
        copy: first,
        oracleId: oracleOf(first.printingId),
        greyed: false,
        foot,
        standing: standingOf(ownedRules?.get(first.printingId)),
      }))
      .sort((a, b) => (a.manaValue ?? 0) - (b.manaValue ?? 0) || a.name.localeCompare(b.name));
  }
  const pages = Math.max(1, Math.ceil(cells.length / perPage));
  const at = Math.min(page, pages - 1);
  const shown = cells.slice(at * perPage, (at + 1) * perPage);
  const turn =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(0);
    };

  async function attempt(work: (v: Vault) => Promise<unknown>, said: string | null = null) {
    setError(null);
    setDone(null);
    try {
      await run(work);
      setLacking(null);
      setDone(said);
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }
  /** What a tap on a card does, and how its button says so. */
  function tapOf(cell: Cell): { name: string; press: () => void } {
    const { copy } = cell;
    if (inspect) {
      return {
        name: `Inspect ${cell.name}`,
        press: () => inspect.pick({ printingId: cell.printingId, name: cell.name }),
      };
    }
    if (list) {
      return {
        name: `List ${cell.name} in ${into}`,
        press: () => {
          setDone(null);
          list(cell.printingId, part);
        },
      };
    }
    if (copy) {
      const to = { kind: "deck", deckId: deck.id, part } as const;
      return {
        name: `Add ${cell.name} from ${describeLocation(vault, copy.location)} to ${into}`,
        press: () => void attempt((v) => v.moveCopy(copy.id, to)),
      };
    }
    return {
      name: `${cell.name}, ${cell.foot.toLowerCase()}`,
      press: () => {
        setDone(null);
        setLacking(cell);
      },
    };
  }

  return (
    <View style={styles.book} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <Row>
        <Button
          label="Owned"
          name="Show cards you own"
          selected={!everything}
          onPress={() => turn(setEverything)(false)}
        />
        <Button
          label="All cards"
          name="Show all cards"
          selected={everything}
          onPress={() => turn(setEverything)(true)}
        />
      </Row>
      <Field
        label={everything ? "Search all cards" : "Search cards you own"}
        value={text}
        onChange={turn(setText)}
      />
      {typed.unread.length > 0 ? (
        <Text role="status" style={styles.unread}>
          {`Not understood, so left out: ${typed.unread.join(" ")}`}
        </Text>
      ) : null}
      <View role="group" aria-label="Colour" style={styles.tabs}>
        {tabs.map((one) => {
          const on = one.key === chosenTab.key;
          return (
            <Pressable
              key={one.key}
              role="button"
              accessibilityLabel={`Colour: ${one.name}`}
              aria-pressed={on}
              accessibilityState={{ selected: on }}
              onPress={() => turn(setTab)(one.key)}
              style={[styles.tab, { backgroundColor: one.bg }, on && styles.tabOn]}
            >
              <Text style={[styles.tabText, { color: one.fg }]}>{one.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {inspect ? null : (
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
      {identity === null ? null : <Muted>Showing cards in this deck's colours.</Muted>}
      <View role="group" aria-label="Cards to add" style={styles.page}>
        {shown.length === 0 ? (
          <Text style={styles.empty}>
            {everything && asked === ""
              ? "Type a name, or pick a colour or a mana value."
              : everything
                ? "No card matches."
                : text.trim() !== ""
                  ? list
                    ? `You own no cards matching “${text.trim()}”.`
                    : `You own no other cards matching “${text.trim()}”.`
                  : free.length === 0
                    ? list
                      ? "You own no cards yet."
                      : "You own no cards outside this deck."
                    : "You own no other cards like this."}
          </Text>
        ) : null}
        {shown.map((cell) => {
          const tap = tapOf(cell);
          const picked = inspect?.picked === cell.printingId;
          return (
            <View key={cell.key} style={[styles.cell, wide && styles.cellWide]}>
              <Pressable
                role="button"
                accessibilityLabel={tap.name}
                {...(inspect
                  ? { "aria-pressed": picked, accessibilityState: { selected: picked } }
                  : {})}
                onPress={tap.press}
                style={[styles.face, picked && styles.facePicked]}
              >
                <Image
                  source={{ uri: cardImageUrl(cell.printingId) }}
                  alt=""
                  accessibilityIgnoresInvertColors
                  style={[styles.image, cell.greyed && styles.greyed]}
                  resizeMode="cover"
                />
              </Pressable>
              {cell.manaValue === undefined ? null : (
                <View aria-hidden style={styles.gemOnCard}>
                  <Text style={styles.gemOnCardText}>{cell.manaValue}</Text>
                </View>
              )}
              <Text style={styles.name} numberOfLines={1}>
                {cell.name}
              </Text>
              <Text style={styles.foot} numberOfLines={1}>
                {cell.foot}
              </Text>
              {cell.standing ? (
                <Text style={styles.standing} numberOfLines={2}>
                  {`▲ ${cell.standing} in ${FORMAT_NAMES[deck.format]}`}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
      {lacking ? (
        <View role="group" aria-label={`No copy of ${lacking.name} to add`} style={styles.lacking}>
          <Muted>{`${lacking.name}: ${lacking.greyed ? "you don't own it" : "your copies are in this deck"}.`}</Muted>
          <Row>
            {lacking.oracleId ? (
              <Button
                label="Add a proxy"
                name={`Add a proxy of ${lacking.name} to ${into}`}
                onPress={() => {
                  const { oracleId, name } = lacking;
                  if (!oracleId) return;
                  void attempt(
                    (v) => v.addProxy(deck.id, oracleId, part),
                    `A proxy of ${name} is in ${into}.`,
                  );
                }}
              />
            ) : null}
            <Button
              label="Add to wishlist"
              name={`Add ${lacking.name} to the wishlist, for ${deck.name}`}
              onPress={() => {
                const { printingId, name } = lacking;
                void attempt(
                  (v) => v.addWish({ printingId, decks: [deck.id] }),
                  `${name} is on the wishlist, for ${deck.name}.`,
                );
              }}
            />
            <Button label="Neither" name="Close the choice" onPress={() => setLacking(null)} />
          </Row>
        </View>
      ) : null}
      {done ? (
        <Text role="status" style={styles.done}>
          {done}
        </Text>
      ) : null}
      {everything && listed.length >= SEARCH_LIMIT ? (
        <Muted>{`Showing the first ${SEARCH_LIMIT}. Type more to narrow it down.`}</Muted>
      ) : null}
      {pages > 1 ? (
        <Row>
          <Button
            label="‹"
            name="Previous page of cards"
            disabled={at === 0}
            onPress={() => setPage(at - 1)}
          />
          <Muted>{`Page ${at + 1} of ${pages}`}</Muted>
          <Button
            label="›"
            name="Next page of cards"
            disabled={at >= pages - 1}
            onPress={() => setPage(at + 1)}
          />
        </Row>
      ) : null}
      <View role="group" aria-label="Mana value" style={styles.gems}>
        {GEMS.map((one) => {
          const on = one === gem;
          return (
            <Pressable
              key={one}
              role="button"
              accessibilityLabel={gemName(one)}
              aria-pressed={on}
              accessibilityState={{ selected: on }}
              onPress={() => turn(setGem)(one)}
              style={styles.gemButton}
            >
              <View style={[styles.gem, on && styles.gemOn]}>
                <Text style={[styles.gemText, on && styles.gemTextOn]}>
                  {one === 0 ? "All" : one === 7 ? "7+" : String(one)}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const GOLD = "#E8B04B";
const INK = "#1A1206";

const styles = StyleSheet.create({
  book: { gap: 8 },
  lacking: { gap: 6 },
  done: { fontFamily: fonts.body, fontSize: 13, color: colors.text },
  unread: { fontFamily: fonts.body, fontSize: 12, color: colors.accent },
  tabs: { flexDirection: "row", gap: 4 },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
    borderBottomWidth: 3,
    borderBottomColor: "transparent",
  },
  tabOn: { borderBottomColor: GOLD },
  tabText: { fontFamily: fonts.bodySemibold, fontSize: 13 },
  page: {
    flexDirection: "row",
    flexWrap: "wrap",
    padding: 10,
    borderRadius: 14,
    backgroundColor: "#ECE6D9",
    minHeight: 120,
  },
  empty: { flex: 1, fontFamily: fonts.body, fontSize: 13, color: "#3A3029", padding: 6 },
  cell: { width: "25%", padding: 5, gap: 2 },
  cellWide: { width: "12.5%" },
  face: { width: "100%", aspectRatio: 63 / 88, borderRadius: 7, overflow: "hidden" },
  image: { width: "100%", height: "100%", backgroundColor: "#0A0A0C" },
  facePicked: { borderWidth: 3, borderColor: GOLD },
  greyed: { opacity: 0.35 },
  standing: { fontFamily: fonts.bodySemibold, fontSize: 10, color: "#7A2413", textAlign: "center" },
  gemOnCard: {
    position: "absolute",
    left: 0,
    top: 0,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 3,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: GOLD,
    alignItems: "center",
    justifyContent: "center",
  },
  gemOnCardText: { fontFamily: fonts.bodySemibold, fontSize: 10, color: INK },
  name: { fontFamily: fonts.bodySemibold, fontSize: 10, color: "#3A3029", textAlign: "center" },
  foot: { fontFamily: fonts.body, fontSize: 10, color: "#3A3029", textAlign: "center" },
  gems: { flexDirection: "row" },
  gemButton: { flex: 1, height: 44, alignItems: "center", justifyContent: "center" },
  gem: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#3A3D48",
    backgroundColor: "#181A21",
    alignItems: "center",
    justifyContent: "center",
    transform: [{ rotate: "45deg" }],
  },
  gemOn: { backgroundColor: GOLD, borderColor: "#F3C873" },
  gemText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 11,
    color: "#EDEAE3",
    transform: [{ rotate: "-45deg" }],
  },
  gemTextOn: { color: INK },
});
