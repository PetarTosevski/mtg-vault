import { Condition } from "@mtg/protocol";
import type {
  CardPrinting,
  CopyAttributes,
  DeckId,
  OracleId,
  PriceMarket,
  WishPriority,
  WishTarget,
} from "@mtg/protocol";
import type { WishState } from "./collection.ts";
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

/** Whether a card is on the wishlist for a deck. */
export const isWishedFor = (
  wishes: readonly WishState[],
  oracleId: OracleId,
  deckId: DeckId,
): boolean => wishes.some((wish) => wish.oracleId === oracleId && wish.decks.includes(deckId));
