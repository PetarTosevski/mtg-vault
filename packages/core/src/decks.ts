import type { DeckFormat, DeckPart, PoolFormat } from "@mtg/protocol";

/** What a format asks of a deck (decisions mtg-i1y.29, .32, .33, .35, .85). */
export interface DeckRules {
  /** Cards the counter counts to, without the cards in `besides`; null when there is no target. */
  readonly cards: number | null;
  /** Whether `cards` is also the most a deck may have (else it is a minimum, or only a guide). */
  readonly maximum: boolean;
  /** The cards the format keeps in their own slots, next to the counted ones. */
  readonly besides: "commander" | "oathbreaker" | null;
  /** The cards kept beside the deck: a sideboard played with it, or cards the user may add. */
  readonly side: "sideboard" | "maybe";
  /** The most cards the sideboard may have; null for no limit. */
  readonly sideCards: number | null;
  /** Copies of one card, over deck and sideboard, unless the card says otherwise; null for any number. */
  readonly copies: number | null;
  /** Whose list of legal cards applies; null when any card may be played. */
  readonly pool: PoolFormat | "commander" | null;
}

const constructed = (pool: PoolFormat): DeckRules => ({
  cards: 60,
  maximum: false,
  besides: null,
  side: "sideboard",
  sideCards: 15,
  copies: 4,
  pool,
});
const unlimited = { maximum: false, besides: null, sideCards: null, copies: null, pool: null };

/** The one place a format's rules are written down (rule A7). */
export const DECK_RULES: Readonly<Record<DeckFormat, DeckRules>> = {
  commander: {
    cards: 99,
    maximum: true,
    besides: "commander",
    side: "maybe",
    sideCards: null,
    copies: 1,
    pool: "commander",
  },
  standard: constructed("standard"),
  pioneer: constructed("pioneer"),
  modern: constructed("modern"),
  legacy: constructed("legacy"),
  vintage: constructed("vintage"),
  pauper: constructed("pauper"),
  // 60 in all: the planeswalker, its signature spell and 58 more.
  oathbreaker: {
    cards: 58,
    maximum: true,
    besides: "oathbreaker",
    side: "maybe",
    sideCards: null,
    copies: 1,
    pool: "oathbreaker",
  },
  limited: { ...unlimited, cards: 40, side: "sideboard" },
  casual: { ...unlimited, cards: null, side: "maybe" },
};

/** The slots of a format, in the order they are shown (mtg-i1y.29, .33). */
const SLOTS = {
  commander: ["commander"],
  oathbreaker: ["commander", "signature"],
} as const satisfies Record<string, readonly DeckPart[]>;
export type DeckSlotPart = (typeof SLOTS)[keyof typeof SLOTS][number];

export function slotsOf(format: DeckFormat): readonly DeckSlotPart[] {
  const { besides } = DECK_RULES[format];
  return besides === null ? [] : SLOTS[besides];
}

/** Whether decks of the format have the part: every deck has cards and something beside it. */
export const hasPart = (format: DeckFormat, part: DeckPart): boolean =>
  part === "main" || part === "side" || slotsOf(format).includes(part);
