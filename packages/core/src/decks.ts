import type { DeckFormat } from "@mtg/protocol";

/** What a format asks of a deck's size (decisions mtg-i1y.29, .32, .33, .35). */
export interface DeckSize {
  /** Cards the counter counts to, without the cards in `besides`; null when there is no target. */
  readonly cards: number | null;
  /** The cards the format keeps in their own slots, next to the counted ones. */
  readonly besides: "commander" | "oathbreaker" | null;
  /** What the cards kept beside the deck are (mtg-i1y.84): a sideboard where the format has one. */
  readonly side: "sideboard" | "extra";
}

const sixty: DeckSize = { cards: 60, besides: null, side: "sideboard" };

/** The one place a format's size is written down (rule A7). */
export const DECK_SIZES: Readonly<Record<DeckFormat, DeckSize>> = {
  commander: { cards: 99, besides: "commander", side: "extra" },
  standard: sixty,
  modern: sixty,
  pauper: sixty,
  vintage: sixty,
  // 60 in all: the planeswalker, its signature spell and 58 more.
  oathbreaker: { cards: 58, besides: "oathbreaker", side: "extra" },
  limited: { cards: 40, besides: null, side: "sideboard" },
  casual: { cards: null, besides: null, side: "extra" },
};
