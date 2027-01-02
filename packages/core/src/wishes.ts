import { Condition } from "@mtg/protocol";
import type {
  CardPrinting,
  CopyAttributes,
  DeckId,
  OracleId,
  PriceMarket,
  PrintingId,
  WishPriority,
  WishTarget,
} from "@mtg/protocol";
import type { CopyState, DeckState, WishState } from "./collection.ts";
import type { PullLine } from "./pull-list.ts";
import { shownPrice } from "./prices.ts";

/*
 * What a wish wants (tracer W1, decisions mtg-i1y.42, .45, .88). A rule is
 * worked out when it is asked, from the card list at hand, never stored: the
 * cheapest printing today need not be tomorrow's.
 */

/** The card list's printings of one card, as `CardCatalog` gives them. */
export interface CardPrintings {
  /** Newest first. */
  readonly all: readonly CardPrinting[];
  /** The one it shows by default: the most recognisable (mtg-i1y.45). */
  readonly usual: CardPrinting | undefined;
}

/**
 * The printing a wish is for, to show it and its price. Undefined when the
 * card list cannot say: an unknown printing, or "cheapest" with no prices. For
 * "any" it is the usual one, only as a picture of the card.
 */
export function wishedPrinting(
  target: WishTarget,
  printings: CardPrintings,
  source: PriceMarket,
): CardPrinting | undefined {
  if (target.kind === "printing") return printings.all.find(({ id }) => id === target.printingId);
  switch (target.rule) {
    case "any":
    case "recognisable":
      return printings.usual;
    case "original":
      return printings.all.at(-1);
    case "cheapest":
      return cheapest(printings.all, source);
  }
}

/** The printing with the lowest price from `source`; the newer one of two that cost the same. */
function cheapest(
  printings: readonly CardPrinting[],
  source: PriceMarket,
): CardPrinting | undefined {
  let best: { printing: CardPrinting; amount: number } | undefined;
  for (const printing of printings) {
    const amount = shownPrice(printing, source)?.amount;
    if (amount !== undefined && (best === undefined || amount < best.amount))
      best = { printing, amount };
  }
  return best?.printing;
}

/** Whether a copy in this condition will do: `minimum` or better, by the scale NM to DMG. */
export const isGoodEnough = (
  condition: CopyAttributes["condition"],
  minimum: CopyAttributes["condition"] | null,
): boolean =>
  minimum === null || Condition.options.indexOf(condition) <= Condition.options.indexOf(minimum);

/**
 * The wishes a card just come in fills (mtg-i1y.42), in the order given: its
 * card, in a condition that will do, and the printing wished for. A wish by a
 * rule is filled by the printing the rule gives today; "any" by every one.
 */
export function wishesFilledBy(
  wishes: readonly WishState[],
  card: { readonly printing: CardPrinting; readonly condition: CopyAttributes["condition"] },
  printings: CardPrintings,
  source: PriceMarket,
): WishState[] {
  const { printing, condition } = card;
  return wishes.filter(
    ({ oracleId, target, minCondition }) =>
      oracleId === printing.oracleId &&
      isGoodEnough(condition, minCondition) &&
      ((target.kind === "rule" && target.rule === "any") ||
        wishedPrinting(target, printings, source)?.id === printing.id),
  );
}

const PRIORITY_ORDER: Readonly<Record<WishPriority, number>> = { high: 0, normal: 1, low: 2 };

/** The most wanted first; within a priority, in the order they were wished for. */
export const byPriority = (a: WishState, b: WishState) =>
  PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];

/** A deck's cards the user owns no usable copy of, and how many: what its wishlist button wishes for. */
export function notOwned(pulls: readonly PullLine[]): { oracleId: OracleId; count: number }[] {
  const counts = new Map<OracleId, number>();
  for (const { line, picks, options } of pulls) {
    // A copy in another deck counts as owned: the user can still move it.
    const count = line.missing - picks.length - options.length;
    if (count > 0) counts.set(line.oracleId, (counts.get(line.oracleId) ?? 0) + count);
  }
  return [...counts].map(([oracleId, count]) => ({ oracleId, count }));
}

/**
 * A deck's cards to buy, and how many (decision mtg-i1y.118): those it misses
 * that no loose copy can fill. A copy in another deck does not count: that
 * deck needs it too.
 */
export function toBuy(pulls: readonly PullLine[]): { oracleId: OracleId; count: number }[] {
  const counts = new Map<OracleId, number>();
  for (const { line, picks } of pulls) {
    const count = line.missing - picks.length;
    if (count > 0) counts.set(line.oracleId, (counts.get(line.oracleId) ?? 0) + count);
  }
  return [...counts].map(([oracleId, count]) => ({ oracleId, count }));
}

/**
 * For each card, how many of the user's decks use it (list it or hold a copy
 * of it) and how many copies the user owns: to warn that one copy is wanted
 * in three decks. `oracleOf` gives a printing's card.
 */
export function cardDemand(
  decks: readonly Pick<DeckState, "id" | "lines" | "deleted">[],
  copies: readonly CopyState[],
  oracleOf: (printingId: PrintingId) => OracleId | undefined,
): Map<OracleId, { decks: number; owned: number }> {
  const using = new Map<OracleId, Set<DeckId>>();
  const owned = new Map<OracleId, number>();
  const use = (oracleId: OracleId, deckId: DeckId) =>
    using.set(oracleId, (using.get(oracleId) ?? new Set<DeckId>()).add(deckId));
  const live = new Set(decks.filter((deck) => !deck.deleted).map((deck) => deck.id));
  for (const deck of decks)
    if (live.has(deck.id)) for (const line of deck.lines) use(line.oracleId, deck.id);
  for (const copy of copies) {
    const oracleId = copy.gone ? undefined : oracleOf(copy.printingId);
    if (oracleId === undefined) continue;
    owned.set(oracleId, (owned.get(oracleId) ?? 0) + 1);
    if (copy.location.kind === "deck" && live.has(copy.location.deckId))
      use(oracleId, copy.location.deckId);
  }
  return new Map(
    [...using].map(([oracleId, in_]) => [
      oracleId,
      { decks: in_.size, owned: owned.get(oracleId) ?? 0 },
    ]),
  );
}

/** Whether a card is on the wishlist for a deck. */
export const isWishedFor = (
  wishes: readonly WishState[],
  oracleId: OracleId,
  deckId: DeckId,
): boolean => wishes.some((wish) => wish.oracleId === oracleId && wish.decks.includes(deckId));
